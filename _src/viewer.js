// Draws the baddies from the game's own part lists in assets/models.
// Build: npx esbuild _src/viewer.js --bundle --minify --format=esm --outfile=assets/viewer.js
import {
  Scene, PerspectiveCamera, WebGLRenderer, Group, Mesh, Points, Color, Matrix4, Vector3, BufferGeometry, BufferAttribute, SphereGeometry, CylinderGeometry, BoxGeometry,
  PlaneGeometry, MeshStandardMaterial, MeshBasicMaterial, PointsMaterial, CanvasTexture, HemisphereLight, DirectionalLight, PMREMGenerator, SRGBColorSpace,
} from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';

const wedge = new BufferGeometry();
{ // the slope rises towards +Z
  const v = [[-.5, -.5, -.5], [.5, -.5, -.5], [-.5, -.5, .5], [.5, -.5, .5], [-.5, .5, .5], [.5, .5, .5]];
  const f = [0, 1, 3, 0, 3, 2, 2, 3, 5, 2, 5, 4, 0, 4, 5, 0, 5, 1, 0, 2, 4, 1, 5, 3];
  wedge.setAttribute('position', new BufferAttribute(new Float32Array(f.flatMap(i => v[i])), 3));
  wedge.computeVertexNormals();
}
const flat = g => { const x = g.index ? g.toNonIndexed() : g; x.deleteAttribute('uv'); return x; };
const SHAPES = [new SphereGeometry(.5, 22, 15), new CylinderGeometry(.5, .5, 1, 26).rotateZ(Math.PI / 2), new BoxGeometry(1, 1, 1), wedge].map(flat);

// "ff8800m50": color, material (s smooth, m metal, n neon, l lava, g glass), see-through percent
const parse = s => ({ color: s.slice(0, 6), mat: s[6], clear: +(s.slice(7) || 0) / 100 });
const matrix = n => new Matrix4().set(n[0], n[3], n[6], n[9], n[1], n[4], n[7], n[10], n[2], n[5], n[8], n[11], 0, 0, 0, 1).scale(new Vector3(n[12], n[13], n[14]));

const cache = {};
export const load = (base, slug) => cache[slug] ||= fetch(`${base}/assets/models/${slug}.json`).then(r => { if (!r.ok) throw new Error(slug); return r.json(); });

// Where each limb turns, in studs
const JOINT = { legL: [-.38, 2.8], legR: [.38, 2.8], armL: [-1, 4.15], armR: [1, 4.15], hair: [0, 6], cap: [0, 6] };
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
  async show(slug) {
    const [model, levels] = await Promise.all([load(this.base, slug), load(this.base, 'levels')]);
    this.model = model; this.levels = levels;
  }
  // look: a name from the file; ring: color of the ring on the floor; sparkle: color; level 1 to 10
  dress({ look = 'base', ring, sparkle, level = 1, scale = 1 }) {
    const l = this.model.looks[look] || this.model.looks.base;
    const parts = this.model.parts.map((p, i) => [p, l.p[l.i[i]]]);
    for (const x of l.x || []) parts.push([x, x[17]]);
    for (const x of this.levels) if (x[1] === 'crown' ? level >= 6 : level >= 10) parts.push([x, x[17]]);
    this.body.traverse(o => { o.geometry?.dispose(); o.material?.dispose(); });
    this.body.clear(); this.limbs = {}; this.hues = [];
    const buckets = {};
    let painted = 1;
    this.tall = 0;
    for (const [p, code] of parts) {
      if (!code) continue;
      const s = parse(code), n = p.slice(2, 17), limb = p[1], name = `${limb}|${s.mat}|${s.clear}`;
      const g = SHAPES[p[0]].clone().applyMatrix4(matrix(n)), count = g.attributes.position.count;
      const c = new Color('#' + s.color), a = new Float32Array(count * 3);
      for (let i = 0; i < count; i++) a.set([c.r, c.g, c.b], i * 3);
      g.setAttribute('color', new BufferAttribute(a, 3));
      this.tall = Math.max(this.tall, n[10] + Math.min(n[13], 1) / 2);
      (buckets[name] ||= []).push(g);
      if (look === 'Rainbow' && limb !== 'crown') g.userData = { hue: s.color !== this.style('base', p) ? ++painted * .03 : null };
    }
    for (const [name, list] of Object.entries(buckets)) {
      const [limb, mat, clear] = name.split('|');
      const geo = mergeGeometries(list);
      if (look === 'Rainbow') { let at = 0; for (const g of list) { const n = g.attributes.position.count; if (g.userData.hue) this.hues.push([geo, at, n, g.userData.hue]); at += n; } }
      list.forEach(g => g.dispose());
      const o = { vertexColors: true };
      if (+clear) Object.assign(o, { transparent: true, opacity: 1 - clear });
      const m = mat === 'n' ? new MeshBasicMaterial(o) : new MeshStandardMaterial({ ...o, roughness: mat === 'm' ? .32 : mat === 'g' ? .1 : .62, metalness: mat === 'm' ? .35 : 0 });
      if (mat === 'l') { m.emissive = new Color(0xff4a10); m.emissiveIntensity = .28; }
      if (look !== 'base' && mat === 's' && look !== 'Rainbow') { m.roughness = .28; m.envMapIntensity = 3; }
      if (!this.limbs[limb]) {
        const [x, y] = JOINT[limb] || [0, 0], hinge = new Group();
        hinge.position.set(x, y, 0); this.body.add(hinge); this.limbs[limb] = hinge;
      }
      const mesh = new Mesh(geo, m), [x, y] = JOINT[limb] || [0, 0];
      mesh.position.set(-x, -y, 0); this.limbs[limb].add(mesh);
    }
    if (ring) {
      const r = new Mesh(new CylinderGeometry(2.4, 2.4, .1, 48), new MeshBasicMaterial({ color: ring, transparent: true, opacity: .6 }));
      r.position.y = .06; this.body.add(r); this.ring = r;
    }
    this.dust = null;
    if (sparkle) {
      const n = 26, pos = new Float32Array(n * 3), col = new Float32Array(n * 4);
      this.dust = { pos, col, at: Array.from({ length: n }, (_, i) => ({ t: (i * .37) % 1, a: i * 2.4, r: 1.5 + (i * .61 % 1) * 1.1, y: (i * .73 % 1) * 6.6 + .4 })), c: new Color(sparkle).lerp(new Color('#fff'), .6) };
      const g = new BufferGeometry(); g.setAttribute('position', new BufferAttribute(pos, 3)); g.setAttribute('color', new BufferAttribute(col, 4));
      this.dust.g = g;
      this.body.add(new Points(g, new PointsMaterial({ size: .62, map: soft(), vertexColors: true, transparent: true, depthWrite: false })));
    }
    this.wantScale = scale;
    if (this.still) this.scale = scale;
  }
  style(look, p) { const l = this.model.looks[look], c = l.p[l.i[this.model.parts.indexOf(p)]]; return c && c.slice(0, 6); }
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
    if (L.armL) L.armL.rotation.set(lift - step + breathe, 0, -.1 - this.cheer * .12);
    if (L.armR) L.armR.rotation.set(lift + step - breathe, 0, .1 + this.cheer * .12);
    if (L.legL) L.legL.rotation.x = step; if (L.legR) L.legR.rotation.x = -step;
    for (const k of ['hair', 'cap']) if (L[k]) L[k].rotation.set(breathe * .6 - Math.abs(step) * .2, 0, breathe);
    if (L.crown) { L.crown.rotation.y = this.still ? 0 : t * 1.4; L.crown.position.y = this.still ? 0 : Math.sin(t * 2) * .3; }
    if (this.dust) {
      const { at, pos, col, c, g } = this.dust;
      at.forEach((d, i) => {
        const k = (d.t + t * .55) % 1, glow = Math.sin(k * Math.PI) ** 2;
        pos.set([Math.cos(d.a) * d.r, d.y + k * 1.1, Math.sin(d.a) * d.r], i * 3); col.set([c.r, c.g, c.b, glow], i * 4);
      });
      g.attributes.position.needsUpdate = g.attributes.color.needsUpdate = true;
    }
    if (this.hues?.length && !this.still && t - (this.hueAt || 0) > .08) {
      this.hueAt = t;
      const c = new Color(), done = new Set();
      for (const [geo, at, n, h] of this.hues) {
        c.setHSL((h + t * .12) % 1, 1, .675); const a = geo.attributes.color;
        for (let i = at; i < at + n; i++) a.setXYZ(i, c.r, c.g, c.b);
        done.add(geo);
      }
      done.forEach(g => { g.attributes.color.needsUpdate = true; });
    }
    // Keep her whole body in the picture, also when she is a giant with a crown
    const want = Math.max(this.frame || 9, this.tall * this.scale + 1 + this.floor + (this.cheer > .1 ? 1.2 * this.scale : 0)) ;
    this.view = this.still ? want : this.view + (want - this.view) * ease;
    const need = this.view / Math.min(1, this.cam.aspect * 1.35), d = need / 2 / Math.tan(this.cam.fov * Math.PI / 360);
    this.cam.position.set(0, this.view * .56, d); this.cam.lookAt(0, this.view * .47, 0);
    this.gl.render(this.scene, this.cam);
  }
}
