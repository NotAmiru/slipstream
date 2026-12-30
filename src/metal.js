// Liquid metal. Every model has a simple mathematical twin; to change model, one twin flows into the other.
// It is only drawn while something is changing. At rest the real models are shown and this costs nothing.
import * as THREE from 'three';

const ID = { today: 1, moon: 2, home: 3, bar: 4, db: 5, stack: 6, mat: 7, body: 8, fuel: 9, progress: 10 };
/** Half the size of the space each twin needs */
const ROOM = { today: [0.85, 1.05, 0.85], moon: [1.05, 1.05, 1.05], home: [0.8, 0.8, 0.8], bar: [2.05, 0.6, 1.6], db: [1.2, 1.1, 1.2], stack: [0.8, 1.55, 0.8], mat: [1.5, 0.75, 1.5], body: [1.4, 1.9, 0.6], fuel: [2.25, 0.75, 0.75], progress: [2.3, 1.35, 0.6] };
/** The drop each model melts into on the way: half its width, height and depth */
const DROP = { today: [0.5, 0.68, 0.5], moon: [0.62, 0.62, 0.4], home: [0.52, 0.5, 0.42], bar: [0.95, 0.2, 0.2], db: [0.88, 0.42, 0.42], stack: [0.46, 1, 0.3], mat: [0.7, 0.38, 0.66], body: [1.05, 0.5, 0.25], fuel: [2, 0.6, 0.6], progress: [1.7, 0.42, 0.26] };
/** How mirror-like each model is: 1 is polished chrome, 0 is brushed */
const SHINE = { today: 1, moon: 1, home: 0, bar: 0.2, db: 0.6, stack: 0.7, mat: 0.2, body: 0.4, fuel: 0.8, progress: 0.6 };
const LONG = 1.35, COVER = 0.17, BARE = 0.83;
const clamp = (x) => Math.min(1, Math.max(0, x)), ease = (t) => t * t * t * (t * (t * 6 - 15) + 10);

const vertexShader = 'varying vec3 w;void main(){vec4 p=modelMatrix*vec4(position,1.);w=p.xyz;gl_Position=projectionMatrix*viewMatrix*p;}';
const fragmentShader = `precision highp float;varying vec3 w;uniform mat4 IA,IB,vp;uniform float shine,SA,SB,q,coat,level,t,pix;uniform int A,B,many,zero;uniform float bars[40],thick;uniform vec3 ea,eb,room,la,lb,ca,cb;uniform vec2 load;uniform vec4 slab;uniform samplerCube sky;
  float smin(float a,float b,float k){float h=max(k-abs(a-b),0.)/k;return min(a,b)-h*h*k*.25;}
  float box(vec3 p,vec3 b,float r){vec3 d=abs(p)-b+r;return length(max(d,0.))+min(max(d.x,max(d.y,d.z)),0.)-r;}
  float seg(vec3 p,vec3 a,vec3 b,float r){vec3 e=b-a,d=p-a;return length(d-e*clamp(dot(d,e)/dot(e,e),0.,1.))-r;}
  float pipe(vec3 p,float r,float h){vec2 d=vec2(length(p.yz)-r,abs(p.x)-h);return min(max(d.x,d.y),0.)+length(max(d,0.));}
  float ring(vec3 p,float R,float r){return length(vec2(length(p.xy)-R,p.z))-r;}
  float pill(vec3 p,float i,float g){vec3 m=p-vec3(many>1?i*g-1.95:0.,-.86+thick,0.);m.y-=clamp(m.y,0.,max(.002,bars[int(i)]-2.*thick));return length(m)-thick;}
  float shape(int k,vec3 p){
    if(k==1){float d=max(length(p)-.56,-.5-p.y);vec3 m=vec3(abs(p.x),p.yz);float h=seg(m,vec3(.27,.34,0.),vec3(.4,.62,0.),.082);h=smin(h,seg(m,vec3(.4,.62,0.),vec3(.36,.86,0.),.082),.04);h=smin(h,seg(m,vec3(.36,.86,0.),vec3(.17,.99,0.),.082),.04);h=smin(h,seg(m,vec3(.17,.99,0.),vec3(0.,1.,0.),.082),.04);return min(d,h);}
    if(k==2){vec3 m=p-vec3(.16,0.,0.);float a=clamp(atan(m.y,-m.x)/2.35,-.957,.957),R=.56+.06*a*a,c=length(vec2(.33*pow(max(0.,1.-pow(abs(a),2.1)),.8),.062));vec3 o=vec3(-cos(a*2.35)*R,sin(a*2.35)*R,0.);vec2 e=vec2(length((m-o).xy)*.96,m.z);return (length(e)-c)*.72;}
    if(k==3){float d=box(p-vec3(0.,-.24,0.),vec3(.41,.3,.32),.12);vec3 m=vec3(abs(p.x),p.y-.02,abs(p.z));vec3 e=vec3(dot(m.xy-vec2(.56,0.),vec2(.659,.752)),-m.y,m.z-.375)+.09;return min(d,min(max(e.x,max(e.y,e.z)),0.)+length(max(e,0.))-.09);}
    if(k==4){float d=min(pipe(p,.0145,.66),1.);vec3 m=vec3(abs(p.x),p.yz);d=min(d,pipe(m-vec3(.875,0.,0.),.025,.212));d=min(d,pipe(m-vec3(.655,0.,0.),.036,.011));if(load.x>0.)d=min(d,pipe(m-vec3(.669+load.x*.5,0.,0.),load.y,load.x*.5));return d;}
    if(k==5){float d=pipe(p,.105,.4);vec3 m=abs(p);return min(d,max(max(m.z,m.z*.5+m.y*.866)-.41,abs(m.x-.66)-.265));}
    if(k==6){float d=min(box(p+vec3(0.,1.02,0.),vec3(.51,.045,.23),.03),box(p-vec3(0.,1.02,0.),vec3(.51,.045,.15),.03));d=min(d,max(length(vec2(abs(p.x)-.3,p.z))-.024,abs(p.y)-1.));d=min(d,box(p-vec3(0.,(slab.x+slab.y)*.5,0.),vec3(.4,max(.001,(slab.y-slab.x)*.5),.18),.016));d=min(d,box(p-vec3(0.,(slab.z+slab.w)*.5,0.),vec3(.4,(slab.w-slab.z)*.5,.18),.016));return min(d,ring(p-vec3(0.,1.15,0.),.13,.03));}
    if(k==7){float r=length(p.xy),d=max(max(r-.378,.105-r),abs(p.z)-.72);return min(d,box(p-vec3(.675,-.353,0.),vec3(.675,.026,.72),.01));}
    if(k==8){vec3 m=vec3(abs(p.x)-.72,p.yz);return min(ring(m+vec3(0.,.45,0.),.36,.06),box(m-vec3(0.,1.5,0.),vec3(.066,1.55,.008),.004));}
    if(k==9){vec3 m=p;m.x-=1.52*clamp(floor(m.x/1.52+.5),-1.,1.);return length(m)-.6;}
    float c=float(many-1),g=3.9/max(c,1.),a=many>1?(p.x+1.95)/g:0.,o=clamp(floor(a+.5),0.,c),e=clamp(o+(a>o?1.:-1.),0.,c);return min(pill(p,o,g),pill(p,e,g));}
  float drop(vec3 p,vec3 e){float k=length(p/e),g=length(p/(e*e));return k<.05?-min(e.x,min(e.y,e.z)):k*(k-1.)/g;}
  float at(vec3 p){float s=4.*q*(1.-q);vec3 u=p+s*.05*vec3(sin(p.y*5.+t*3.),sin(p.z*4.+p.x*3.-t*2.6),sin(p.x*5.+t*2.2)),a=(IA*vec4(u,1.)).xyz,b=(IB*vec4(u,1.)).xyz;float n=1.-smoothstep(0.,.62,q),m=smoothstep(.38,1.,q);
      float d=mix(drop(a,ea)*SA,drop(b,eb)*SB,smoothstep(.15,.8,q))*(1.-n-m)-s*.016*sin(p.x*9.+t*4.)*sin(p.y*8.-t*3.4)*sin(p.z*9.+t*2.);
      for(int k=zero;k<2;k++){float g=k==0?n:m;if(g>0.)d+=g*shape(k==0?A:B,k==0?a:b)*(k==0?SA:SB);}
    d-=coat;return max(d,p.y-level);}
  void main(){vec3 o=cameraPosition,r=normalize(w-o),n=(-room-o)/r,f=(room-o)/r,a=min(n,f),b=max(n,f);float x=max(max(a.x,a.y),max(a.z,0.)),z=min(b.x,min(b.y,b.z)),near=1e3,best=x,d=0.;bool hit=false;
    for(int i=0;i<110;i++){d=at(o+r*x);float g=d/(pix*x);if(g<near){near=g;best=x;}if(g<.35){hit=true;break;}x+=d*.88;if(x>z)break;}
    float cover=hit?1.:clamp(1.5-near,0.,1.);if(cover<=0.)discard;vec3 p=o+r*(hit?x:best),N=vec3(0.);for(int i=zero;i<4;i++){vec3 e=.5773*(2.*vec3(float(((i+3)>>1)&1),float((i>>1)&1),float(i&1))-1.);N+=e*at(p+e*.006);}N=normalize(N);if(dot(N,r)>0.)N=normalize(N-r*dot(N,r)*1.05);
    vec3 R=reflect(r,N);float fr=pow(1.-max(dot(N,-r),0.),5.);vec3 c=mix(textureLod(sky,R,1.4).rgb*.8+textureLod(sky,R,5.).rgb*.5+textureLod(sky,N,6.).rgb*.25,textureLod(sky,R,1.).rgb+textureLod(sky,N,6.).rgb*.06,shine)*mix(vec3(.85,.88,.92),vec3(1.),fr)*1.35;
    vec3 l=la-p;float m=max(dot(R,normalize(l)),0.);c+=ca*(pow(m,260.)*5.+pow(m,26.)*.32)/pow(length(l),1.6)*4.;l=lb-p;m=max(dot(R,normalize(l)),0.);c+=cb*(pow(m,260.)*5.+pow(m,26.)*.32)/pow(length(l),1.6)*4.;
    vec4 h=vp*vec4(p,1.);gl_FragDepth=clamp(h.z/h.w*.5+.5,0.,1.);gl_FragColor=vec4(c,cover);}`;

export function createMetal({ renderer, scene, camera, target, sky, lamps, things, frames }) {
  const U = { IA: { value: new THREE.Matrix4() }, IB: { value: new THREE.Matrix4() }, vp: { value: new THREE.Matrix4() }, SA: { value: 1 }, SB: { value: 1 }, q: { value: 0 }, coat: { value: 0 }, level: { value: 9 }, t: { value: 0 }, pix: { value: 0.002 }, A: { value: 1 }, B: { value: 1 }, shine: { value: 0 }, ea: { value: new THREE.Vector3() }, eb: { value: new THREE.Vector3() }, room: { value: new THREE.Vector3(1, 1, 1) }, la: { value: lamps[0].position }, lb: { value: lamps[1].position }, ca: { value: lamps[0].color }, cb: { value: lamps[1].color }, bars: { value: new Float32Array(40) }, many: { value: 1 }, zero: { value: 0 }, thick: { value: 0.17 }, load: { value: new THREE.Vector2() }, slab: { value: new THREE.Vector4() }, sky: { value: sky } };
  const skin = new THREE.Mesh(new THREE.BoxGeometry(2, 2, 2), new THREE.ShaderMaterial({ uniforms: U, vertexShader, fragmentShader, side: THREE.BackSide, alphaToCoverage: true })); skin.frustumCulled = false; skin.visible = false; skin.renderOrder = -1; scene.add(skin);
  let ready = false, cur = null, from = null, to = null, u = 1; const S = new THREE.Vector3();
  const show = (k) => { for (const n in things) { const on = n === k; things[n].k = on ? 1 : 0; things[n].g.visible = on; } };
  const pose = (k, inverse, size) => { const o = frames[k](); o.updateWorldMatrix(true, false); size.value = S.setFromMatrixScale(o.matrixWorld).x; inverse.value.copy(o.matrixWorld).invert(); };
  return {
    U, get busy() { return u < 1; },
    /** Prepares the shader in the background. Until it is ready, models simply swap. */
    warm() { renderer.setRenderTarget(target); const done = renderer.compileAsync(skin, camera, scene); renderer.setRenderTarget(null);
      done.then(() => { skin.visible = true; renderer.setRenderTarget(target); renderer.render(scene, camera); renderer.setRenderTarget(null); skin.visible = false; ready = true; }).catch(() => {}); },
    step(want, dt, plain) {
      if (cur === null || plain || !ready) { cur = want; u = 1; }
      if (u >= 1 && want !== cur) { from = cur; to = want; u = 0; const a = ROOM[from], b = ROOM[to]; U.room.value.set(...a.map((v, i) => Math.max(v, b[i], 0.85))); skin.scale.copy(U.room.value); U.ea.value.set(...DROP[from]); U.eb.value.set(...DROP[to]); U.A.value = ID[from]; U.B.value = ID[to]; }
      if (u < 1) { u = Math.min(1, u + dt / LONG * (want === to ? 1 : 2.4)); if (u >= 1) cur = to; }
      show(u >= 1 ? cur : u < COVER ? from : u > BARE ? to : null);
    },
    /** After the models have moved: lines the twins up with them. */
    place(time, half, tall) {
      skin.visible = u < 1; if (u >= 1) return;
      pose(from, U.IA, U.SA); pose(to, U.IB, U.SB); const up = clamp(u / COVER), down = clamp((u - BARE) / (1 - BARE)), glassA = from === 'fuel', glassB = to === 'fuel';
      U.q.value = ease(clamp((u - COVER) / (BARE - COVER))); U.shine.value = SHINE[from] + (SHINE[to] - SHINE[from]) * U.q.value; U.t.value = time; U.pix.value = half * 2 / tall; U.vp.value.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
      U.coat.value = u < COVER ? (glassA ? -0.004 : -0.07 + 0.086 * Math.sin(up * Math.PI / 2)) : u > BARE ? (glassB ? -0.004 : 0.016 - 0.086 * down * down) : 0.016;
      U.level.value = glassA && u < COVER ? -0.65 + 1.4 * up : glassB && u > BARE ? 0.75 - 1.4 * down : 9;
    },
  };
}
