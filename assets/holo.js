// Hologram brain, built from code. Side view: front is -x, up is +y.
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { SimplexNoise } from 'three/addons/math/SimplexNoise.js';

let seed = 7;
const rnd = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
const noise = new SimplexNoise({ random: rnd });

// brain space (mm): x left-right, y back-front, z down-up. Screen: front is -x, up is +y.
const K = 1 / 61, CENTER = [0, -18, 8];
const place = (x, y, z) => [-(y - CENTER[1]) * K, (z - CENTER[2]) * K + .12, -(x - CENTER[0]) * K];

function geometry(pos, fold, index) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('fold', new THREE.BufferAttribute(fold, 1));
  if (index) g.setIndex(new THREE.BufferAttribute(index, 1));
  g.computeVertexNormals();
  return g;
}

// fsaverage cortex (see brain/SOURCE.txt). fold: sulcal depth, positive inside a sulcus
async function cortex(url) {
  const res = await fetch(url);
  let buf = await res.arrayBuffer();
  // some servers send .gz with Content-Encoding, and the browser then hands it over already unpacked
  const head = new Uint8Array(buf, 0, 2);
  if (head[0] === 0x1f && head[1] === 0x8b) buf = await new Response(new Blob([buf]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
  const undo = (a, step) => { for (let i = step; i < a.length; i++) a[i] += a[i - step]; return a; };
  const view = new DataView(buf), out = [];
  let at = 0;
  for (let h = 0; h < 2; h++) {
    const nv = view.getUint32(at, true), nt = view.getUint32(at + 4, true); at += 8;
    const p = undo(new Int16Array(buf.slice(at, at += nv * 6)), 3);
    const d = undo(new Int16Array(buf.slice(at, at += nv * 2)), 1);
    const index = undo(new Uint16Array(buf.slice(at, at += nt * 6)), 1);
    at += (4 - at % 4) % 4;
    const pos = new Float32Array(nv * 3), fold = new Float32Array(nv);
    for (let i = 0; i < nv; i++) {
      pos.set(place(p[i * 3] / 25, p[i * 3 + 1] / 25, p[i * 3 + 2] / 25), i * 3);
      fold[i] = d[i] / 1000;
    }
    out.push(geometry(pos, fold, index));
  }
  return out;
}

// cerebellum: two lobes with tight horizontal folia, tucked under the occipital lobes
function cerebellum(side) {
  const g = new THREE.SphereGeometry(1, 150, 190);
  const p = g.attributes.position, pos = new Float32Array(p.count * 3), fold = new Float32Array(p.count);
  for (let i = 0; i < p.count; i++) {
    const ux = p.getX(i), uy = p.getY(i), uz = p.getZ(i);
    const x = side * 23 + ux * 29, y = -62 + uz * 31, z = -37 + uy * (uy > 0 ? 17 : 22);
    const curve = z + .0075 * (y + 62) ** 2 + .004 * (x - side * 23) ** 2 + noise.noise3d(x * .05, y * .05, z * .05) * 2.2;
    const groove = Math.pow(Math.abs(Math.sin(curve * .95)), .35), deep = Math.pow(Math.abs(Math.sin(curve * .24 + 1)), .2);
    const k = .93 + .045 * groove + .025 * deep;
    pos.set(place(side * 23 + (x - side * 23) * k, -62 + (y + 62) * k, -37 + (z + 37) * k), i * 3);
    fold[i] = (1 - groove) * 1.3 + (1 - deep) - .35;
  }
  return geometry(pos, fold, g.index.array);
}

function stem() {
  const path = new THREE.CatmullRomCurve3([[0, -20, -14], [0, -28, -28], [0, -35, -44], [0, -42, -62], [0, -45, -76]]
    .map(v => new THREE.Vector3(...place(...v))));
  const g = new THREE.TubeGeometry(path, 70, 1, 56, false);
  const p = g.attributes.position, pos = new Float32Array(p.count * 3), fold = new Float32Array(p.count);
  const center = new THREE.Vector3(), v = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) {
    const t = Math.floor(i / 57) / 70;
    path.getPointAt(t, center); v.fromBufferAttribute(p, i).sub(center);
    const pons = Math.exp(-(((t - .34) / .15) ** 2));
    const r = (10 - t * 4 + pons * 6 * Math.max(.35, -v.x)) * K;
    v.multiplyScalar(r).add(center);
    pos.set([v.x, v.y, v.z], i * 3);
    fold[i] = Math.sin(t * 90) * .18 * pons - .15;
  }
  return geometry(pos, fold, g.index.array);
}

const COMMON = `
uniform float uTime, uGlitch, uWhite;
float hash(float n){ return fract(sin(n)*43758.5453); }
vec3 glitch(vec3 p){
  float band = floor(p.y*11.0 + floor(uTime*18.0)*3.0);
  p.x += (hash(band)-.5) * uGlitch * step(.55, hash(band+4.0));
  return p;
}`;

const shellMaterial = (uniforms) => new THREE.ShaderMaterial({
  uniforms, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, depthFunc: THREE.LessEqualDepth,
  vertexShader: COMMON + `
    attribute float fold; varying float vFold; varying vec3 vN, vV, vP, vW;
    void main(){
      vFold = fold; vP = position;
      vec4 mv = modelViewMatrix * vec4(glitch(position), 1.0);
      vN = normalize(normalMatrix * normal); vV = -mv.xyz; vW = vN;
      gl_Position = projectionMatrix * mv;
    }`,
  fragmentShader: `
    uniform float uTime, uShell, uWhite; varying float vFold; varying vec3 vN, vV, vP, vW;
    void main(){
      vec3 N = normalize(vN), V = normalize(vV);
      float nv = abs(dot(N, V));
      float rim = pow(1.0 - nv, 2.6);
      float light = max(dot(N, normalize(vec3(-.45, .7, .55))), 0.0);
      float spec = pow(max(dot(reflect(-normalize(vec3(-.45, .7, .55)), N), V), 0.0), 26.0);
      float crown = 1.0 - smoothstep(-.55, .75, vFold);
      float iso = abs(fract(vFold * 3.2 + .5) - .5) / max(fwidth(vFold * 3.2), 1e-4);
      float line = (1.0 - min(iso, 1.0)) * smoothstep(1.4, .0, abs(vFold));
      float scan = .9 + .1 * sin(vP.y * 190.0 - uTime * 4.0);
      float sweep = exp(-pow((vP.y - (mod(uTime * .42, 4.2) - 2.1)) * 11.0, 2.0));
      float signal = 0.0;
      for (int k = 0; k < 5; k++) {
        float f = float(k), t = uTime * .33 + f * .21, n = floor(t), a = fract(t);
        vec3 c = vec3(sin(n * 12.9 + f * 4.1) * 1.1, sin(n * 7.3 + f * 2.7) * .65 + .15, sin(n * 3.7 + f) * .8);
        float d = length(vP - c);
        signal += exp(-pow((d - a * .85) * 15.0, 2.0)) * (1.0 - a);
      }
      vec3 deep = vec3(.015, .12, .36), blue = vec3(.08, .45, 1.0), ice = vec3(.62, .9, 1.0);
      float ridge = crown * crown;
      vec3 col = deep * (.08 + ridge * .5) + blue * (light * ridge * .46 + rim * .42) + ice * (spec * .3 * ridge + line * .09 + rim * rim * .22);
      col += ice * (signal * .5 * (.25 + crown) + sweep * .08);
      col = mix(col, vec3(.95, .98, 1.0) * (.35 + crown * .5 + rim), uWhite);
      gl_FragColor = vec4(col * scan, clamp(uShell, 0.0, 1.0));
    }`,
});

export async function createHologram(canvas, { small = false } = {}) {
  const hemispheres = await cortex(new URL('./brain/cortex.bin.gz', import.meta.url));
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
  const dpr = Math.min(devicePixelRatio || 1, small ? 1.4 : 1.6);
  renderer.setPixelRatio(dpr);
  renderer.setClearColor(0x000000, 1);
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(34, 1, .1, 60);
  camera.position.set(0, 0, 8);

  const U = { uTime: { value: 0 }, uShell: { value: 0 }, uAssemble: { value: 0 }, uGlitch: { value: 0 },
    uWhite: { value: 0 }, uAlpha: { value: 1 }, uSize: { value: dpr * (small ? 1.6 : 1.8) }, uDust: { value: 1 } };
  const holder = new THREE.Group(), brain = new THREE.Group();
  holder.add(brain); scene.add(holder);

  const parts = [...hemispheres, cerebellum(1), cerebellum(-1), stem()];
  const depth = new THREE.MeshBasicMaterial({ colorWrite: false, polygonOffset: true, polygonOffsetFactor: 2, polygonOffsetUnits: 2 });
  const depthMeshes = [], shell = shellMaterial(U);
  for (const g of parts) {
    const d = new THREE.Mesh(g, depth); d.renderOrder = 0; brain.add(d); depthMeshes.push(d);
    const m = new THREE.Mesh(g, shell); m.renderOrder = 1; brain.add(m);
  }

  // particles: scattered first, then they settle on the surface, grooves first
  const count = small ? 9000 : 20000;
  const target = new Float32Array(count * 3), start = new Float32Array(count * 3), delay = new Float32Array(count);
  const bright = new Float32Array(count);
  const weights = [.38, .38, .09, .09, .06];
  let i = 0;
  parts.forEach((g, k) => {
    const p = g.attributes.position, f = g.attributes.fold;
    for (let n = 0, want = Math.floor(count * weights[k]); n < want && i < count;) {
      const v = Math.floor(rnd() * p.count), s = f.getX(v);
      if (s > -.1 && rnd() > .25) continue;
      target.set([p.getX(v), p.getY(v), p.getZ(v)], i * 3);
      const a = rnd() * Math.PI * 2, c = rnd() * 2 - 1, r = 2.2 + rnd() * 3.2, q = Math.sqrt(1 - c * c);
      start.set([r * q * Math.cos(a), r * c * .75, r * q * Math.sin(a)], i * 3);
      delay[i] = rnd() * .45 + (p.getX(v) + 1.5) * .08;
      bright[i] = s < -.1 ? 1 : .45;
      i++; n++;
    }
  });
  const pg = new THREE.BufferGeometry();
  pg.setAttribute('position', new THREE.BufferAttribute(target, 3));
  pg.setAttribute('start', new THREE.BufferAttribute(start, 3));
  pg.setAttribute('delay', new THREE.BufferAttribute(delay, 1));
  pg.setAttribute('bright', new THREE.BufferAttribute(bright, 1));
  const points = new THREE.Points(pg, new THREE.ShaderMaterial({
    uniforms: U, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    vertexShader: COMMON + `
      uniform float uAssemble, uSize; attribute vec3 start; attribute float delay, bright;
      varying float vA;
      void main(){
        float t = clamp((uAssemble * 1.75 - delay) / .9, 0.0, 1.0);
        float e = 1.0 - pow(1.0 - t, 3.0);
        vec3 p = mix(start, position, e);
        p += (1.0 - e) * vec3(sin(uTime*2.0 + delay*40.0), cos(uTime*1.7 + delay*31.0), 0.0) * .12;
        float tw = .7 + .3 * sin(uTime * 3.0 + delay * 97.0);
        vA = bright * tw * mix(.55, 1.0, e) * step(.001, uAssemble);
        vec4 mv = modelViewMatrix * vec4(glitch(p), 1.0);
        gl_PointSize = uSize * (8.0 / -mv.z) * (bright > .9 ? 1.15 : .8);
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: `
      uniform float uAlpha, uWhite, uDust; varying float vA;
      void main(){
        float d = length(gl_PointCoord - .5);
        vec3 col = mix(vec3(.28, .68, 1.0), vec3(1.0), uWhite);
        gl_FragColor = vec4(col, smoothstep(.5, .1, d) * vA * uAlpha * uDust * .8);
      }`,
  }));
  points.renderOrder = 2; brain.add(points);

  // projector rings and a halo of reading arcs
  const rings = new THREE.Group(); holder.add(rings);
  const ringMat = (o) => new THREE.LineBasicMaterial({ color: 0x2f8cff, transparent: true, opacity: o, blending: THREE.AdditiveBlending, depthWrite: false });
  const arc = (r, from, len, o, flat) => {
    const pts = [];
    for (let k = 0; k <= 160; k++) {
      const a = from + len * k / 160;
      pts.push(new THREE.Vector3(Math.cos(a) * r, flat ? 0 : Math.sin(a) * r, flat ? Math.sin(a) * r : 0));
    }
    const l = new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), ringMat(o));
    l.userData = { o, flat };
    rings.add(l); return l;
  };
  [[1.35, .5], [1.05, .3], [.55, .55], [1.72, .16]].forEach(([r, o]) => { const l = arc(r, 0, Math.PI * 2, o, true); l.position.y = -1.42; });
  const halo = [arc(1.85, .3, 1.5, .55), arc(1.85, 3.5, .9, .35), arc(2.02, 2.0, .6, .25), arc(2.02, 5.0, 1.3, .2)];
  halo.forEach(h => { h.position.z = -.6; });

  const composer = new EffectComposer(renderer);
  composer.addPass(new RenderPass(scene, camera));
  const bloom = new UnrealBloomPass(new THREE.Vector2(256, 256), .3, .42, .32);
  composer.addPass(bloom);
  composer.addPass(new OutputPass());

  let w = 1, h = 1;
  function resize() {
    w = innerWidth; h = canvas.clientHeight || innerHeight;
    renderer.setSize(w, h, false);
    composer.setPixelRatio(dpr);
    composer.setSize(w, h);
    camera.aspect = w / h; camera.updateProjectionMatrix();
  }
  resize();

  const state = { x: w / 2, y: h / 2, size: 500, assemble: 0, shell: 0, glitch: 0, white: 0, alpha: 1, spin: 0, rings: 0 };
  const pointer = { x: 0, y: 0, sx: 0, sy: 0 };

  function render(time) {
    const worldH = 2 * camera.position.z * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
    const unit = worldH / h;
    holder.position.set((state.x - w / 2) * unit, (h / 2 - state.y) * unit, 0);
    holder.scale.setScalar(state.size * unit / 3.2);
    pointer.sx += (pointer.x - pointer.sx) * .05; pointer.sy += (pointer.y - pointer.sy) * .05;
    brain.rotation.y = -.34 + Math.sin(time * .28) * .34 + pointer.sx * .35 + state.spin;
    brain.rotation.x = .06 + pointer.sy * .18;
    brain.position.y = Math.sin(time * .9) * .035;
    U.uTime.value = time;
    U.uAssemble.value = state.assemble;
    U.uShell.value = state.shell * state.alpha * (.96 + .04 * Math.sin(time * 31) * Math.sin(time * 13));
    U.uDust.value = 1 - state.shell * .72;
    U.uAlpha.value = state.alpha;
    U.uGlitch.value = state.glitch;
    U.uWhite.value = state.white;
    rings.children.forEach(l => { l.material.opacity = l.userData.o * state.rings * state.alpha; });
    halo.forEach((l, k) => { l.rotation.z = time * (k % 2 ? -.22 : .16) * (1 + k * .2); });
    bloom.strength = .3 + state.white * .8;
    composer.render();
  }

  return { state, pointer, resize, render, renderer };
}
