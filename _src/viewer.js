// Draws the baddies from the game's own meshes in assets/models.
// Build: npx esbuild _src/viewer.js --bundle --minify --format=esm --outfile=assets/viewer.js
import {
  Scene, PerspectiveCamera, WebGLRenderer, Group, Mesh, Points, Color, Euler, BufferGeometry, BufferAttribute, SphereGeometry, CylinderGeometry, BoxGeometry,
  PlaneGeometry, MeshStandardMaterial, MeshBasicMaterial, PointsMaterial, CanvasTexture, HemisphereLight, DirectionalLight, PMREMGenerator, SRGBColorSpace,
} from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';

// "assets/models/<type>.bin" is gzip: a header with the meshes, then their numbers column by column, as differences
const cache = {};
const get = url => fetch(url).then(r => { if (!r.ok) throw new Error(url); return r; });
export const load = (base, kind) => cache[kind] ||= get(`${base}/assets/models/${kind}.bin`)
  .then(r => new Response(r.body.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer()).then(unpack).catch(e => { delete cache[kind]; throw e; });
const loadPalette = base => cache['#'] ||= get(`${base}/assets/models/palette.json`).then(r => r.json()).then(list => list.map(c => ({ r: parseInt(c.slice(1, 3), 16) / 255, g: parseInt(c.slice(3, 5), 16) / 255, b: parseInt(c.slice(5, 7), 16) / 255, on: c[7] })))
  .catch(e => { delete cache['#']; throw e; });
function unpack(buffer) {
  const size = new DataView(buffer).getUint32(0, true), bytes = new Uint8Array(buffer, 4 + size);
  const head = JSON.parse(new TextDecoder().decode(new Uint8Array(buffer, 4, size)));
  let at = 0;
  const columns = (n, width) => {
    const out = new Int32Array(n * width), total = n * width;
    for (let c = 0, i = at; c < width; c++) for (let k = 0, sum = 0; k < n; k++, i++) {
      const z = bytes[i] | bytes[i + total] << 8; sum += z >> 1 ^ -(z & 1); out[k * width + c] = sum;
    }
    at += total * 2; return out;
  };
  head.meshes = head.meshes.map(([limb, look, nv, nn, nf]) => {
    const v = columns(nv, 3), n = columns(nn, 3), f = columns(nf, 7), pos = new Float32Array(nf * 9), nor = new Float32Array(nf * 9), cells = new Uint16Array(nf);
    for (let t = 0; t < nf; t++) {
      cells[t] = f[t * 7 + 6];
      for (let k = 0; k < 3; k++) {
        const p = f[t * 7 + k] * 3, q = f[t * 7 + 3 + k] * 3, o = t * 9 + k * 3;
        for (let x = 0; x < 3; x++) { pos[o + x] = (v[p + x] / 4000 + (x === 1 ? 3.45 : 0)) * 1.08; nor[o + x] = n[q + x] / 100; }
      }
    }
    return { limb, look, pos, nor, cells };
  });
  return head;
}

// The rarities, versions and named baddies wear the same clothes in other colors
const LOOKS = {
  Legendary: { dark: 'ce800a', light: 'fff08c', shine: .14 }, Ruby: { dark: '5c000e', light: 'ff3c50', shine: .08 }, Emerald: { dark: '004822', light: '46f08c', shine: .08 },
  Secret: { dark: '50505c', light: 'd7d7e4', shine: .05, clear: .3 }, Godly: { dark: 'bec8e8', light: 'fafafa', shine: .1 },
  Golden: { dark: 'ce800a', light: 'fff08c', mix: .9, skin: .45, shine: .1 }, Rainbow: { rainbow: true }, Galaxy: { dark: '26105c', light: 'c48eff', mix: .85, skin: .4 },
  Lava: { dark: '540c06', light: 'ff962c', mix: .85, skin: .35 }, Diamond: { dark: '60b2de', light: 'eefdff', shine: .3 },
};
const hex = s => [0, 2, 4].map(i => parseInt(s.replace('#', '').slice(i, i + 2), 16) / 255), mix = (a, b, t) => a.map((x, i) => x + (b[i] - x) * t);
const paint = (cell, look, i) => {
  const c = [cell.r, cell.g, cell.b], on = cell.on, skin = on === 's' || on === 't';
  if (!look || on === 'f') return c;
  const bright = c[0] * .3 + c[1] * .59 + c[2] * .11;
  if (look.rainbow) {
    if (on !== 'c') return c;
    const h = i * .13 % 1 * 6, value = .55 + bright * .45, part = k => value * (1 - .62 * Math.max(0, Math.min(1, Math.min((k + h) % 6, 4 - (k + h) % 6))));
    return [part(5), part(3), part(1)];
  }
  return mix(c, mix(hex(look.dark), hex(look.light), Math.min(1, bright)), (skin ? look.skin : look.mix) ?? 1);
};

// Where each limb turns, in studs
const JOINT = { ll: [-.38, 3.55], rl: [.38, 3.55], la: [-.62, 5.2], ra: [.62, 5.2], head: [0, 5.55] };
const turned = (x, y, z) => new Euler(x * Math.PI / 180, y * Math.PI / 180, z * Math.PI / 180);
const soft = (() => {
  let t; return () => {
    if (t) return t;
    const c = document.createElement('canvas'); c.width = c.height = 64;
    const g = c.getContext('2d'), r = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    r.addColorStop(0, '#fff'); r.addColorStop(.35, '#fffa'); r.addColorStop(1, '#fff0');
    g.fillStyle = r; g.fillRect(0, 0, 64, 64); t = new CanvasTexture(c); t.colorSpace = SRGBColorSpace; return t;
  };
})();

export class Stage {
  // podium: a color for the glowing rim, or nothing
  constructor(canvas, base, { podium, still } = {}) {
    Object.assign(this, { canvas, base, still, yaw: Math.PI - .32, cheer: 0, wantCheer: 0, scale: 1, wantScale: 1, tall: 8, view: 9.6, spin: 0 });
    this.gl = new WebGLRenderer({ canvas, antialias: true, alpha: true, preserveDrawingBuffer: !!still });
    this.gl.setPixelRatio(still ? 1 : Math.min(devicePixelRatio, 2));
    this.scene = new Scene();
    this.scene.environment = new PMREMGenerator(this.gl).fromScene(new RoomEnvironment(), .04).texture;
    this.scene.environmentIntensity = .16;
    this.cam = new PerspectiveCamera(24, 1, 1, 200);
    this.scene.add(new HemisphereLight(0xffffff, 0x9a90a8, 1.35));
    const sun = new DirectionalLight(0xfff2dd, 2.1); sun.position.set(6, 9, 12);
    const back = new DirectionalLight(0xffffff, .9); back.position.set(-8, 6, -10);
    this.scene.add(sun, back);
    this.turn = new Group(); this.scene.add(this.turn);
    this.floor = 0;
    if (podium) {
      this.floor = 1.1;
      const disc = (r, h, y, m) => { const x = new Mesh(new CylinderGeometry(r, r, h, 64), m); x.position.y = y; this.scene.add(x); return x; };
      disc(3.5, .7, .35, new MeshStandardMaterial({ color: 0x3a2f63, roughness: .6 }));
      this.rim = disc(3.62, .16, .74, new MeshBasicMaterial({ color: podium }));
      disc(3.3, .3, .95, new MeshStandardMaterial({ color: 0xffffff, roughness: .5 }));
    }
    const shade = new Mesh(new PlaneGeometry(5.4, 4.4), new MeshBasicMaterial({ map: soft(), color: 0x1b1240, transparent: true, opacity: .42, depthWrite: false }));
    shade.rotation.x = -Math.PI / 2; shade.position.y = this.floor + .012; this.scene.add(shade); this.shade = shade;
    this.body = new Group(); this.turn.add(this.body);
  }
  // kind: the type of baddie, such as "goth"
  async show(kind) {
    const [model, palette] = await Promise.all([load(this.base, kind), loadPalette(this.base)]);
    this.model = model; this.palette = palette;
  }
  build() {
    this.body.traverse(o => { o.geometry?.dispose(); o.material?.dispose(); });
    this.body.clear(); this.limbs = {}; this.skins = []; this.built = this.model;
    for (const { limb, look, pos, nor, cells } of this.model.meshes) {
      const [x, y] = JOINT[limb] || [0, 0];
      if (!this.limbs[limb]) { const hinge = new Group(); hinge.position.set(x, y, 0); this.body.add(hinge); this.limbs[limb] = hinge; }
      const geo = new BufferGeometry(), glass = look === 'glass';
      geo.setAttribute('position', new BufferAttribute(pos, 3)); geo.setAttribute('normal', new BufferAttribute(nor, 3)); geo.setAttribute('color', new BufferAttribute(new Float32Array(pos.length), 3));
      const mat = look === 'neon' ? new MeshBasicMaterial({ vertexColors: true }) : new MeshStandardMaterial({ vertexColors: true, roughness: glass ? .1 : .62, transparent: glass, opacity: glass ? .25 : 1, depthWrite: !glass });
      const mesh = new Mesh(geo, mat); mesh.position.set(-x, -y, 0);
      this.limbs[limb].add(mesh); this.skins.push({ geo, mat, cells, look });
    }
    this.extra = new Group(); this.body.add(this.extra);
    this.wings = new Group(); (this.limbs.body || this.body).add(this.wings);
    this.crown = new Group(); this.body.add(this.crown);
  }
  // look: a rarity or version from LOOKS; named: [dark, light] of a named baddie; ring: color of the ring on the floor; sparkle: color; level 1 to 10
  dress({ look, named, ring, sparkle, level = 1, scale = 1 } = {}) {
    if (this.built !== this.model) this.build();
    const style = named ? { dark: named[0], light: named[1], skin: 0 } : LOOKS[look], c = new Color();
    const colors = this.palette.map((cell, i) => { c.setRGB(...paint(cell, style, i), SRGBColorSpace); return [c.r, c.g, c.b]; });
    const plain = this.palette.map(p => { c.setRGB(p.r, p.g, p.b, SRGBColorSpace); return [c.r, c.g, c.b]; });
    for (const { geo, mat, cells, look: kind } of this.skins) {
      const a = geo.attributes.color, from = kind === 'glass' ? plain : colors;
      for (let t = 0; t < cells.length; t++) { const v = from[cells[t]]; for (let k = 0; k < 9; k++) a.array[t * 9 + k] = v[k % 3]; }
      a.needsUpdate = true;
      if (kind) continue;
      mat.roughness = style?.shine ? .3 : .62; mat.envMapIntensity = 1 + (style?.shine || 0) * 22;
      const clear = style?.clear || 0; mat.opacity = 1 - clear;
      if (mat.transparent !== !!clear) { mat.transparent = !!clear; mat.needsUpdate = true; }
    }
    for (const g of [this.extra, this.wings, this.crown]) { g.traverse(o => { o.geometry?.dispose(); o.material?.dispose(); }); g.clear(); }
    const add = (to, geo, color, [x, y, z], turn, clear = 0, metal) => {
      const o = { color, transparent: clear > 0, opacity: 1 - clear };
      const m = new Mesh(geo, metal ? new MeshStandardMaterial({ ...o, roughness: .32, metalness: .35 }) : new MeshBasicMaterial(o));
      m.position.set(x, y, z); if (turn) m.rotation.copy(turned(...turn)); to.add(m); return m;
    };
    const top = Math.max(6.4, this.model.top), around = (n, r, each) => { for (let i = 0; i < n; i++) { const a = i / n * Math.PI * 2; each(i, Math.cos(a) * r, Math.sin(a) * r); } };
    this.tall = top;
    if (named) { around(6, 1.9, (i, x, z) => add(this.crown, new BoxGeometry(.4, .4, .4), i % 2 ? 0xfafafa : named[1], [x, top + .8, z], [45, i * 60, 45])); this.tall = top + 1.1; }
    if (look === 'Godly') {
      around(8, 1.05, (i, x, z) => {
        add(this.crown, new BoxGeometry(.3, .45, .9), 0xffcd3c, [x, top + 1.1, z], [0, -i * 45, 0], 0, true);
        add(this.crown, new BoxGeometry(.28, .75, .28), 0xffcd3c, [x, top + 1.6, z], [0, -i * 45, 0], 0, true);
        add(this.crown, new SphereGeometry(.17, 12, 8), i % 2 ? 0x5ac8ff : 0xff3c5a, [x, top + 2.1, z]);
      });
      this.tall = top + 2.3;
    }
    if (level >= 6) around(3, 2.3, (i, x, z) => add(this.crown, new SphereGeometry(.225, 16, 10), i ? 0xffd65c : 0xffffff, [x, 3.4 + i * .7, z]));
    if (level >= 10) for (const s of [-1, 1]) for (let i = 0; i < 4; i++) add(this.wings, new BoxGeometry(.14, 2.7 - i * .45, .62), i % 2 ? 0xffe082 : 0xfafafa, [s * (.95 + i * .42), 4.7 - i * .42, .85 + i * .08], [-12, s * 24, s * (-34 - i * 21)], .12);
    if (ring) add(this.extra, new CylinderGeometry(2.4, 2.4, .1, 48), ring, [0, .06, 0], null, .4);
    this.dust = null;
    if (sparkle) {
      const n = 26, pos = new Float32Array(n * 3), col = new Float32Array(n * 4);
      this.dust = { pos, col, at: Array.from({ length: n }, (_, i) => ({ t: (i * .37) % 1, a: i * 2.4, r: 1.5 + (i * .61 % 1) * 1.1, y: (i * .73 % 1) * 6.6 + .4 })), c: new Color(sparkle).lerp(new Color('#fff'), .6) };
      const g = new BufferGeometry(); g.setAttribute('position', new BufferAttribute(pos, 3)); g.setAttribute('color', new BufferAttribute(col, 4));
      this.dust.g = g;
      this.extra.add(new Points(g, new PointsMaterial({ size: .62, map: soft(), vertexColors: true, transparent: true, depthWrite: false })));
    }
    this.wantScale = scale;
    if (this.still) this.scale = scale;
  }
  size(w, h) { if (this.w === w && this.h === h) return; this.w = w; this.h = h; this.gl.setSize(w, h, false); this.cam.aspect = w / h; this.cam.updateProjectionMatrix(); }
  // t in seconds
  draw(t, dt = .016) {
    const ease = 1 - Math.exp(-dt * 9);
    this.scale += (this.wantScale - this.scale) * ease; this.cheer += (this.wantCheer - this.cheer) * ease;
    this.body.scale.setScalar(this.scale); this.shade.scale.setScalar(this.scale);
    const hop = Math.abs(Math.sin(t * 6)) * .45 * this.cheer, breathe = this.still ? 0 : Math.sin(t * 2.2) * .05;
    this.body.position.y = this.floor + hop * this.scale;
    this.turn.rotation.y = this.yaw;
    const L = this.limbs || {}, lift = this.cheer * 2.6, step = Math.sin(t * 6) * .3 * this.cheer;
    // she faces -Z, so a positive turn swings a limb forward
    if (L.la) L.la.rotation.set(lift - step * .9, 0, -.05);
    if (L.ra) L.ra.rotation.set(lift + step * .9, 0, .05);
    if (L.ll) L.ll.rotation.x = step; if (L.rl) L.rl.rotation.x = -step;
    if (L.head) L.head.rotation.set(breathe * .5 - Math.abs(step) * .1, 0, breathe);
    if (this.crown) { this.crown.rotation.y = this.still ? .3 : t * 1.4; this.crown.position.y = this.still ? 0 : Math.sin(t * 2) * .35; }
    if (this.dust) {
      const { at, pos, col, c, g } = this.dust;
      at.forEach((d, i) => {
        const k = (d.t + t * .55) % 1, glow = Math.sin(k * Math.PI) ** 2;
        pos.set([Math.cos(d.a) * d.r, d.y + k * 1.1, Math.sin(d.a) * d.r], i * 3); col.set([c.r, c.g, c.b, glow], i * 4);
      });
      g.attributes.position.needsUpdate = g.attributes.color.needsUpdate = true;
    }
    // Keep her whole body in the picture, also when she is a giant with a crown
    const want = Math.max(this.frame || 9, this.tall * this.scale + 1 + this.floor + (this.cheer > .1 ? 1.2 * this.scale : 0)) ;
    this.view = this.still ? want : this.view + (want - this.view) * ease;
    const need = this.view / Math.min(1, this.cam.aspect * 1.35), d = need / 2 / Math.tan(this.cam.fov * Math.PI / 360);
    this.cam.position.set(0, this.view * .56, d); this.cam.lookAt(0, this.view * .47, 0);
    this.gl.render(this.scene, this.cam);
  }
}
