// Dependency-free browser driver: headless Edge over the DevTools protocol, using Node's own WebSocket.
//
//   const browser = await launch();
//   const page = await browser.newPage({ width: 390, height: 844, dpr: 3, touch: true, scheme: 'dark' });
//   await page.goto(url); await page.tap('button.start'); await page.screenshot('out.png');
//   await browser.close();
import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdir, mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

const EDGE = [
  process.env.BROWSER_PATH,
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  'C:/Program Files/Microsoft/Edge/Application/msedge.exe',
  '/usr/bin/microsoft-edge', '/usr/bin/google-chrome', '/usr/bin/chromium',
].filter(Boolean);

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function until(check, timeout, describe) {
  const end = Date.now() + timeout;
  for (;;) {
    const value = await check();
    if (value) return value;
    if (Date.now() > end) throw new Error(`Timed out after ${timeout} ms: ${describe()}`);
    await sleep(40);
  }
}

class Connection {
  #id = 0; #calls = new Map(); #listeners = new Map();
  static async open(url) {
    const c = new Connection();
    c.ws = new WebSocket(url);
    await new Promise((ok, no) => {
      c.ws.addEventListener('open', ok, { once: true });
      c.ws.addEventListener('error', () => no(new Error(`Cannot connect to ${url}`)), { once: true });
    });
    c.ws.addEventListener('message', (e) => c.#receive(JSON.parse(e.data)));
    c.ws.addEventListener('close', () => {
      for (const { no, method } of c.#calls.values()) no(new Error(`${method}: browser closed`));
      c.#calls.clear();
    });
    return c;
  }
  #receive(m) {
    if (m.id) {
      const call = this.#calls.get(m.id);
      this.#calls.delete(m.id);
      if (m.error) call?.no(new Error(`${call.method}: ${m.error.message}`));
      else call?.ok(m.result);
      return;
    }
    for (const fn of this.#listeners.get(`${m.sessionId ?? ''}:${m.method}`) ?? []) fn(m.params);
  }
  send(method, params = {}, sessionId) {
    if (this.ws.readyState !== 1) return Promise.reject(new Error(`${method}: browser closed`));
    const id = ++this.#id;
    return new Promise((ok, no) => {
      this.#calls.set(id, { ok, no, method });
      this.ws.send(JSON.stringify({ id, method, params, sessionId }));
    });
  }
  on(sessionId, method, fn) {
    const key = `${sessionId ?? ''}:${method}`;
    if (!this.#listeners.has(key)) this.#listeners.set(key, new Set());
    this.#listeners.get(key).add(fn);
    return () => this.#listeners.get(key).delete(fn);
  }
}

/** Starts a private browser. Options: headed, args. */
export async function launch({ headed = false, args = [] } = {}) {
  const exe = EDGE.find((p) => existsSync(p));
  if (!exe) throw new Error('Microsoft Edge not found. Set BROWSER_PATH.');
  const profile = await mkdtemp(path.join(os.tmpdir(), 'setform-e2e-'));
  const child = spawn(exe, [
    ...(headed ? [] : ['--headless=new']),
    '--remote-debugging-port=0', `--user-data-dir=${profile}`,
    '--no-first-run', '--no-default-browser-check', '--disable-sync', '--disable-extensions',
    '--disable-component-update', '--disable-background-networking', '--disable-default-apps',
    '--disable-background-timer-throttling', '--disable-renderer-backgrounding',
    '--disable-backgrounding-occluded-windows', '--disable-features=msEdgeSidebarV2,Translate,msSmartScreenProtection',
    '--hide-scrollbars', '--mute-audio', '--force-color-profile=srgb', ...args, 'about:blank',
  ], { stdio: 'ignore', windowsHide: true });
  let exited = false;
  const exit = new Promise((r) => child.once('exit', () => { exited = true; r(); }));
  child.once('error', () => { exited = true; });

  const killTree = async () => {
    if (exited) return;
    if (process.platform === 'win32') {
      // /T limits this to the tree we started, never the user's own Edge.
      await new Promise((r) => spawn('taskkill', ['/PID', String(child.pid), '/T', '/F'], { stdio: 'ignore', windowsHide: true })
        .once('exit', r).once('error', r));
    } else child.kill('SIGKILL');
    await Promise.race([exit, sleep(3000)]);
  };
  const cleanProfile = () => rm(profile, { recursive: true, force: true, maxRetries: 20, retryDelay: 150 })
    .catch((e) => console.warn(`Could not remove ${profile}: ${e.message}`));

  try {
    const portFile = path.join(profile, 'DevToolsActivePort');
    const endpoint = await until(async () => {
      if (exited) throw new Error('The browser exited during start-up');
      const [port, route] = (await readFile(portFile, 'utf8').catch(() => '')).trim().split('\n');
      return route && `ws://127.0.0.1:${port}${route.trim()}`;
    }, 20000, () => 'browser start-up');
    const browser = new Browser(await Connection.open(endpoint));
    let closing;
    browser.close = () => closing ??= (async () => {
      browser.cdp.send('Browser.close').catch(() => {});
      await Promise.race([exit, sleep(5000)]);
      await killTree();
      await cleanProfile();
      await Promise.all(browser.downloadDirs.map((d) => rm(d, { recursive: true, force: true }).catch(() => {})));
    })();
    await browser.init();
    return browser;
  } catch (error) {
    await killTree();
    await cleanProfile();
    throw error;
  }
}

class Browser {
  pages = new Set(); workers = new Map(); downloadDirs = [];
  constructor(cdp) { this.cdp = cdp; }

  async init() {
    // Service workers are paused at birth so that offline mode covers their own requests too.
    this.cdp.on(undefined, 'Target.attachedToTarget', async ({ sessionId, targetInfo, waitingForDebugger }) => {
      if (targetInfo.type !== 'service_worker') return;
      const context = targetInfo.browserContextId;
      const pages = () => [...this.pages].filter((p) => p.context === context);
      this.workers.set(sessionId, context);
      this.cdp.on(sessionId, 'Runtime.exceptionThrown', ({ exceptionDetails }) => {
        for (const p of pages()) p.errors.push({ type: 'serviceworker', text: describeException(exceptionDetails), url: targetInfo.url });
      });
      const ignore = () => {}; // the worker may already be gone
      this.cdp.send('Runtime.enable', {}, sessionId).catch(ignore);
      this.cdp.send('Network.enable', {}, sessionId).catch(ignore);
      if (pages().some((p) => p.offline)) this.cdp.send('Network.emulateNetworkConditions', network(true), sessionId).catch(ignore);
      if (waitingForDebugger) this.cdp.send('Runtime.runIfWaitingForDebugger', {}, sessionId).catch(ignore);
    });
    this.cdp.on(undefined, 'Target.detachedFromTarget', ({ sessionId }) => this.workers.delete(sessionId));
    await this.cdp.send('Target.setAutoAttach', {
      autoAttach: true, waitForDebuggerOnStart: true, flatten: true,
      filter: [{ type: 'service_worker' }, { exclude: true }],
    });
  }

  /** Each page gets its own storage unless you pass { context: otherPage.context }. Other options as page.emulate. */
  async newPage({ context, ...emulation } = {}) {
    context ??= (await this.cdp.send('Target.createBrowserContext')).browserContextId;
    const { targetId } = await this.cdp.send('Target.createTarget', { url: 'about:blank', browserContextId: context });
    const { sessionId } = await this.cdp.send('Target.attachToTarget', { targetId, flatten: true });
    const page = new Page(this, context, targetId, sessionId);
    this.pages.add(page);
    await page.init(emulation);
    return page;
  }
}

const network = (offline) => ({ offline, latency: 0, downloadThroughput: -1, uploadThroughput: -1 });

const describeException = (d) => d.exception?.description ?? (d.exception?.value !== undefined ? `${d.text} ${d.exception.value}` : d.text);

const KEYS = {
  Enter: [13, '\r'], Tab: [9], Escape: [27], Backspace: [8], Delete: [46], Space: [32, ' '], ArrowLeft: [37], ArrowUp: [38],
  ArrowRight: [39], ArrowDown: [40], Home: [36], End: [35], PageUp: [33], PageDown: [34],
};
const MODIFIERS = { Alt: 1, Control: 2, Meta: 4, Shift: 8 };

// Runs in the page. Finds one visible element, scrolls to it and reports whether its centre can really be hit.
function locate({ selector, text, nth }, scroll) {
  const all = [...document.querySelectorAll(selector)];
  const visible = all.filter((el) => {
    const r = el.getBoundingClientRect();
    return r.width > 0 && r.height > 0 && getComputedStyle(el).visibility !== 'hidden'
      && (text === undefined || (el.innerText || el.value || el.getAttribute('aria-label') || '').replace(/\s+/g, ' ').trim().includes(text));
  });
  const el = visible.at(nth);
  if (!el) return { error: all.length ? `${all.length} in the page, ${visible.length} visible and matching` : 'no such element' };
  const name = (n) => n ? `<${n.localName}${n.id ? `#${n.id}` : ''}${n.classList.length ? `.${[...n.classList].join('.')}` : ''}>` : 'nothing';
  if (el.matches(':disabled')) return { error: `${name(el)} is disabled` };
  if (scroll) {
    const r = el.getBoundingClientRect();
    const hidden = r.top < 0 || r.left < 0 || r.bottom > innerHeight || r.right > innerWidth;
    const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
    if (hidden || !el.contains(hit)) el.scrollIntoView({ block: 'center', inline: 'nearest', behavior: 'instant' });
  }
  const r = el.getBoundingClientRect();
  const x = r.left + r.width / 2, y = r.top + r.height / 2;
  if (x < 0 || y < 0 || x > innerWidth || y > innerHeight) return { error: `${name(el)} centre is outside the viewport (${Math.round(x)}, ${Math.round(y)})` };
  const hit = document.elementFromPoint(x, y);
  if (!el.contains(hit) && hit?.closest('label')?.control !== el) return { error: `${name(el)} is covered by ${name(hit)}` };
  return { x, y, width: r.width, height: r.height };
}

class Page {
  /** Console errors, uncaught exceptions and failed requests: { type, text, url }. */
  errors = []; dialogs = []; offline = false; acceptDialogs = true;
  #scripts = new Map(); #emulation = {}; #clock = null;

  constructor(browser, context, targetId, sessionId) { Object.assign(this, { browser, context, targetId, sessionId }); }
  send(method, params) { return this.browser.cdp.send(method, params, this.sessionId); }
  on(method, fn) { return this.browser.cdp.on(this.sessionId, method, fn); }

  async init(emulation) {
    this.on('Runtime.exceptionThrown', ({ exceptionDetails: d }) => this.errors.push({ type: 'exception', text: describeException(d), url: d.url }));
    this.on('Runtime.consoleAPICalled', ({ type, args, stackTrace }) => {
      if (type !== 'error' && type !== 'assert') return;
      this.errors.push({ type: 'console', text: args.map((a) => a.value ?? a.description ?? a.type).join(' '), url: stackTrace?.callFrames[0]?.url });
    });
    this.on('Log.entryAdded', ({ entry }) => {
      if (entry.level === 'error') this.errors.push({ type: entry.source, text: entry.text, url: entry.url });
    });
    this.on('Page.javascriptDialogOpening', ({ type, message }) => {
      this.dialogs.push({ type, message });
      this.send('Page.handleJavaScriptDialog', { accept: this.acceptDialogs }).catch(() => {});
    });
    await Promise.all(['Page.enable', 'Runtime.enable', 'Log.enable', 'Network.enable', 'DOM.enable'].map((m) => this.send(m)));
    await this.send('Page.setLifecycleEventsEnabled', { enabled: true });
    await this.send('Emulation.setFocusEmulationEnabled', { enabled: true });
    await this.emulate({ width: 390, height: 844, ...emulation });
  }

  /** { width, height, dpr, touch, mobile, scheme:'light'|'dark', reducedMotion, timezone, userAgent }. Merges with earlier calls. */
  async emulate(options) {
    const e = Object.assign(this.#emulation, options);
    await this.send('Emulation.setDeviceMetricsOverride', {
      width: e.width, height: e.height, deviceScaleFactor: e.dpr ?? 1, mobile: e.mobile ?? !!e.touch,
      screenWidth: e.width, screenHeight: e.height,
      screenOrientation: e.width > e.height ? { type: 'landscapePrimary', angle: 90 } : { type: 'portraitPrimary', angle: 0 },
    });
    await this.send('Emulation.setTouchEmulationEnabled', { enabled: !!e.touch, maxTouchPoints: e.touch ? 5 : 1 });
    await this.send('Emulation.setEmulatedMedia', { features: [
      { name: 'prefers-color-scheme', value: e.scheme ?? 'light' },
      { name: 'prefers-reduced-motion', value: e.reducedMotion ? 'reduce' : 'no-preference' },
    ] });
    if (options.timezone) await this.send('Emulation.setTimezoneOverride', { timezoneId: options.timezone });
    if (options.userAgent) await this.send('Emulation.setUserAgentOverride', { userAgent: options.userAgent });
  }

  async #navigate(start, timeout, label) {
    const loaded = new Set();
    const off = this.on('Page.lifecycleEvent', ({ name, loaderId }) => { if (name === 'load') loaded.add(loaderId); });
    try {
      const done = await start(loaded);
      if (done) await until(done, timeout, () => `loading ${label}`);
    } finally { off(); }
    await this.settle();
  }
  /** Navigates and waits for load. A hash-only change resolves at once. */
  goto(url, { timeout = 15000 } = {}) {
    return this.#navigate(async (loaded) => {
      const { errorText, loaderId } = await this.send('Page.navigate', { url });
      if (errorText) throw new Error(`goto ${url}: ${errorText}`);
      return loaderId && (() => loaded.has(loaderId));
    }, timeout, url);
  }
  reload({ timeout = 15000 } = {}) {
    return this.#navigate(async (loaded) => {
      const { frameTree } = await this.send('Page.getFrameTree');
      await this.send('Page.reload');
      return () => [...loaded].some((id) => id !== frameTree.frame.loaderId);
    }, timeout, 'reload');
  }
  /** Waits for fonts and two frames. */
  settle() {
    return this.evaluate(async () => {
      await document.fonts?.ready;
      await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
    });
  }

  /** Runs a function (with JSON arguments) or an expression in the page and returns its JSON value. */
  async evaluate(fn, ...args) {
    const expression = typeof fn === 'function' ? `(${fn})(...${JSON.stringify(args)})` : fn;
    const { result, exceptionDetails } = await this.send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true, userGesture: true });
    if (exceptionDetails) throw new Error(`evaluate: ${describeException(exceptionDetails)}`);
    return result.value;
  }
  /** Waits for a selector to be visible, or for a function to return something truthy. */
  waitFor(what, { timeout = 5000, args = [] } = {}) {
    const isSelector = typeof what === 'string';
    const check = isSelector ? (s) => [...document.querySelectorAll(s)].some((e) => e.checkVisibility({ visibilityProperty: true })) : what;
    return until(() => this.evaluate(check, ...(isSelector ? [what] : args)).catch((e) => {
      if (/context was destroyed|Cannot find|navigat/i.test(e.message)) return false; // mid-navigation
      throw e;
    }), timeout, () => `waiting for ${what}`);
  }

  // Waits until the element is still, uncovered and enabled, then returns its centre.
  async #target(selector, { text, nth = 0, timeout = 3000 } = {}) {
    let last, previous;
    return until(async () => {
      last = await this.evaluate(locate, { selector, text, nth }, true);
      const still = !last.error && previous && !previous.error && Math.abs(last.x - previous.x) < 0.5 && Math.abs(last.y - previous.y) < 0.5;
      previous = last;
      return still && last;
    }, timeout, () => `cannot reach "${selector}"${text === undefined ? '' : ` with text "${text}"`}: ${last?.error ?? 'it keeps moving'}`);
  }
  /** Trusted mouse click at the element's centre. Options: text, nth, timeout. Throws if it is covered. */
  async click(selector, options) {
    const { x, y } = await this.#target(selector, options);
    const at = { x, y, button: 'left', clickCount: 1 };
    await this.send('Input.dispatchMouseEvent', { ...at, type: 'mouseMoved', button: 'none' });
    await this.send('Input.dispatchMouseEvent', { ...at, type: 'mousePressed', buttons: 1 });
    await this.send('Input.dispatchMouseEvent', { ...at, type: 'mouseReleased' });
    await this.#frame();
  }
  /** Trusted touch tap. Needs { touch: true }. Same options as click. */
  async tap(selector, options) {
    if (!this.#emulation.touch) throw new Error('tap needs a page with { touch: true }');
    const { x, y } = await this.#target(selector, options);
    await this.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] });
    await this.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await this.#frame();
  }
  #frame() { return this.evaluate(() => new Promise((r) => requestAnimationFrame(() => setTimeout(r)))).catch(() => {}); }

  /** Focuses the field by tap or click, replaces its value (unless append) and types real key events. */
  async type(selector, text, { append = false, ...options } = {}) {
    await (this.#emulation.touch ? this.tap(selector, options) : this.click(selector, options));
    const focused = await this.evaluate(() => document.activeElement?.matches('input, textarea, [contenteditable]') ?? false);
    if (!focused) throw new Error(`type: "${selector}" did not take focus`);
    if (!append) {
      await this.send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'a', code: 'KeyA', windowsVirtualKeyCode: 65, modifiers: 2, commands: ['selectAll'] });
      await this.send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'a', code: 'KeyA', windowsVirtualKeyCode: 65, modifiers: 2 });
      if (text === '') await this.press('Backspace');
    }
    for (const char of String(text)) await this.press(char);
  }
  /** 'Enter', 'Shift+Tab', 'Control+k', 'a'. Goes to whatever has focus. */
  async press(combo) {
    const parts = combo.length > 1 ? combo.split('+') : [combo];
    const name = parts.pop();
    const modifiers = parts.reduce((sum, m) => sum | (MODIFIERS[m] ?? 0), 0);
    if (name.length > 1 && [...name].length > 1 && !KEYS[name]) throw new Error(`Unknown key ${name}`);
    const [code, special] = KEYS[name] ?? [/[a-z0-9]/i.test(name) ? name.toUpperCase().charCodeAt(0) : 0, name];
    const text = modifiers & 7 ? undefined : special;
    const event = { key: name === 'Space' ? ' ' : name, code: KEYS[name] ? name : /[a-z]/i.test(name) ? `Key${name.toUpperCase()}` : /\d/.test(name) ? `Digit${name}` : '', windowsVirtualKeyCode: code, modifiers };
    await this.send('Input.dispatchKeyEvent', { ...event, type: text ? 'keyDown' : 'rawKeyDown', text });
    await this.send('Input.dispatchKeyEvent', { ...event, type: 'keyUp' });
    await this.#frame();
  }
  /** Fills a file input, e.g. for importing a backup. */
  async setFiles(selector, ...files) {
    const { root } = await this.send('DOM.getDocument');
    const { nodeId } = await this.send('DOM.querySelector', { nodeId: root.nodeId, selector });
    if (!nodeId) throw new Error(`setFiles: no ${selector}`);
    await this.send('DOM.setFileInputFiles', { nodeId, files: files.map((f) => path.resolve(f)) });
  }
  /** Runs the action and returns the file it downloads: { name, text }. */
  async download(action, { timeout = 5000 } = {}) {
    const dir = await mkdtemp(path.join(os.tmpdir(), 'setform-download-'));
    this.browser.downloadDirs.push(dir);
    await this.browser.cdp.send('Browser.setDownloadBehavior', { behavior: 'allow', browserContextId: this.context, downloadPath: dir });
    await action();
    const name = await until(async () => (await readdir(dir)).find((f) => !/\.(crdownload|tmp)$/i.test(f)), timeout, () => 'a download');
    return { name, text: await readFile(path.join(dir, name), 'utf8') };
  }

  /** PNG of the viewport. Options: fullPage, clip {x,y,width,height}, transparent. Saved if a path is given; returns a Buffer. */
  async screenshot(file, { fullPage = false, clip, transparent = false } = {}) {
    if (fullPage) {
      const { cssContentSize } = await this.send('Page.getLayoutMetrics');
      clip = { x: 0, y: 0, width: cssContentSize.width, height: cssContentSize.height };
    }
    if (transparent) await this.send('Emulation.setDefaultBackgroundColorOverride', { color: { r: 0, g: 0, b: 0, a: 0 } });
    const { data } = await this.send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: !!fullPage, ...(clip && { clip: { scale: 1, ...clip } }) });
    if (transparent) await this.send('Emulation.setDefaultBackgroundColorOverride', {});
    const png = Buffer.from(data, 'base64');
    if (file) {
      await mkdir(path.dirname(path.resolve(file)), { recursive: true });
      await writeFile(file, png);
    }
    return png;
  }

  /** Cuts the network for this page and its service worker, including navigator.onLine. */
  async setOffline(offline) {
    this.offline = offline;
    await this.send('Network.emulateNetworkConditions', network(offline));
    await Promise.all([...this.browser.workers].filter(([, context]) => context === this.context)
      .map(([id]) => this.browser.cdp.send('Network.emulateNetworkConditions', network(offline), id).catch(() => {})));
  }

  /** Runs a function before any page script, in every later document. Returns a remover. */
  async addInitScript(fn, ...args) {
    const source = typeof fn === 'function' ? `(${fn})(...${JSON.stringify(args)})` : fn;
    const { identifier } = await this.send('Page.addScriptToEvaluateOnNewDocument', { source });
    return () => this.send('Page.removeScriptToEvaluateOnNewDocument', { identifier });
  }
  /** Sets the page's clock now and for later loads. It keeps ticking unless frozen. Null restores real time.
      Only Date changes: setTimeout still runs in real time. */
  async setClock(when, { frozen = false } = {}) {
    const time = when === null ? null : new Date(when).getTime();
    if (Number.isNaN(time)) throw new Error(`setClock: invalid date ${when}`);
    this.#clock = time === null ? null : { offset: time - Date.now(), at: time, frozen };
    await this.#applyClock();
  }
  /** Jumps the clock forward, then fires a visibilitychange so the page notices. */
  async advanceClock(ms) {
    const c = this.#clock ??= { offset: 0, at: Date.now(), frozen: false };
    c.offset += ms; c.at += ms;
    await this.#applyClock();
    await this.evaluate(() => { document.dispatchEvent(new Event('visibilitychange')); });
  }
  async #applyClock() {
    const install = (clock) => {
      const Real = window.__RealDate ??= Date;
      if (!clock) { window.Date = Real; return; }
      const now = () => clock.frozen ? clock.at : Real.now() + clock.offset;
      window.Date = new Proxy(Real, {
        construct: (target, args, self) => Reflect.construct(target, args.length ? args : [now()], self),
        apply: () => new Real(now()).toString(),
        get: (target, key) => key === 'now' ? now : Reflect.get(target, key),
      });
    };
    await this.#scripts.get('clock')?.();
    this.#scripts.delete('clock');
    if (this.#clock) this.#scripts.set('clock', await this.addInitScript(install, this.#clock));
    await this.evaluate(install, this.#clock);
  }

  async close() {
    this.browser.pages.delete(this);
    await this.browser.cdp.send('Target.closeTarget', { targetId: this.targetId });
  }
}
