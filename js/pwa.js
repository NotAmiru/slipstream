// Service worker registration, update hand-over and connection state.

const CHECK_EVERY = 30 * 60 * 1000;

export function isStandalone() {
  return navigator.standalone === true || matchMedia('(display-mode: standalone)').matches;
}

export function isIOS() {
  // iPadOS reports itself as a Mac, but Macs have no touch points.
  return /iPhone|iPad|iPod/.test(navigator.userAgent)
    || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
}

/**
 * onUpdate(apply)   a new version is downloaded and waiting. apply() switches to it and reloads once.
 * onOffline(bool)   connection state: called on every change, and at start if already offline.
 * onReady({first})  the app now works offline. `first` is true only on the visit that installed it.
 */
export function initPwa({ onUpdate, onOffline, onReady } = {}) {
  addEventListener('offline', () => onOffline?.(true));
  addEventListener('online', () => onOffline?.(false));
  if (navigator.onLine === false) onOffline?.(true);

  const sw = navigator.serviceWorker;
  if (!sw || !window.isSecureContext) return;

  let reloading = false;
  const reload = () => {
    if (reloading) return;
    reloading = true;
    location.reload();
  };

  const start = async () => {
    const registration = await sw.register('./sw.js', { updateViaCache: 'none' });
    const first = !registration.active;
    let announced = null;

    const apply = () => {
      const next = registration.waiting;
      // Another tab may already have activated it, in which case a reload is all that is left.
      if (!next) return reload();
      sw.addEventListener('controllerchange', reload);
      next.postMessage({ type: 'SKIP_WAITING' });
      setTimeout(reload, 5000);
    };

    const announce = () => {
      const next = registration.waiting;
      // Without an active worker this is the first install, not an update.
      if (!next || !registration.active || next === announced) return;
      announced = next;
      onUpdate?.(apply);
    };

    const watch = (worker) => worker?.addEventListener('statechange', () => {
      if (worker.state === 'installed') announce();
    });

    registration.addEventListener('updatefound', () => watch(registration.installing));
    watch(registration.installing);
    announce();

    let checked = Date.now();
    const check = () => {
      if (document.visibilityState !== 'visible' || Math.abs(Date.now() - checked) < CHECK_EVERY) return;
      checked = Date.now();
      registration.update().catch(() => {}); // offline: try again later
    };
    document.addEventListener('visibilitychange', check);
    addEventListener('online', check);
    setInterval(check, CHECK_EVERY);

    await sw.ready;
    onReady?.({ first });
  };

  // The app works without a worker, it just will not open offline.
  start().catch((error) => console.warn('Offline support is unavailable:', error));
}
