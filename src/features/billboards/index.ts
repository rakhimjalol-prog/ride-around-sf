/** Mirai Traffic School's billboards: a few two-sided boards on one pole each, beside main roads and the freeway. Mirai's copy only (MIRAI.md).
 *  Places: open ground (a lot, a yard), nothing built and no road or tree under the whole board, found by a search along the roads and checked from the street. */
import * as THREE from 'three/webgpu'; import * as TSL from 'three/tsl'; import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { Ctx, Feature } from '../../core/types'; import type { Solid } from '../../core/world'; import { uniform } from '../../core/uniform';
import logo from '../cars/mirai-logo-dark.png';
const { texture, uv, vec3, mix } = TSL as any;

/** x, z: the pole; y: the ground there; yaw (degrees): the way the board runs, as in the rest of the game (0 north, 90 east). */
interface Board { x: number; z: number; y: number; yaw: number; line: string; /** Where, for people. */ at: string }
export const BOARDS: Board[] = [
  { at: '4th Street by I-80, SoMa', x: 3478, z: -1095.4, y: 4.21, yaw: 46, line: 'Learn to drive with confidence' },
  { at: 'Harrison and 1st Street, by the Bay Bridge ramps', x: 3937, z: -1811.1, y: 27.4, yaw: 46, line: 'Hills, cable cars, one-way streets. Be ready.' },
  { at: 'Lombard Street, Marina', x: 594.3, z: -3409.5, y: 13.83, yaw: -9.1, line: 'Know the rules of the road' },
  { at: 'Van Ness Avenue', x: 1245.1, z: -2711.4, y: 55.97, yaw: -93, line: 'Start driving the right way' },
];
/** Metres: a 48 by 14 foot bulletin, its lower edge this high above the ground, the face this far from the pole's axis. */
const WIDE = 14.6, HIGH = 4.3, LOW = 9, SKIN = .312;
/** The picture on the board: pixels, and the green of the logo's road. */
const PW = 2048, PH = 600, GREEN = '#7ed957', FONT = 'Commissioner, system-ui, sans-serif';

const img = (src: string) => new Promise<HTMLImageElement>((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = no; i.src = src; });
/** Lines of words no wider than `room`, at the largest size that keeps them to two. */
function fit(c: CanvasRenderingContext2D, text: string, room: number) {
  for (let size = 124; ; size -= 4) {
    c.font = `900 ${size}px ${FONT}`; const lines: string[] = []; let now = '';
    for (const w of text.split(' ')) { const t = now ? now + ' ' + w : w; if (now && c.measureText(t).width > room) { lines.push(now); now = w; } else now = t; }
    lines.push(now); if (lines.length <= 2 && lines.every(l => c.measureText(l).width <= room) || size <= 56) return { size, lines };
  }
}
function paint(canvas: HTMLCanvasElement, line: string, mark: HTMLImageElement) {
  const c = canvas.getContext('2d')!, band = 34, g = c.createLinearGradient(0, 0, PW, PH); g.addColorStop(0, '#0c2230'); g.addColorStop(1, '#16455e'); c.fillStyle = g; c.fillRect(0, 0, PW, PH); c.fillStyle = GREEN; c.fillRect(0, PH - band, PW, band);
  // the logo, its "Traffic School" made white as on the car (cars/branding.ts)
  const k = document.createElement('canvas'); k.width = mark.width; k.height = mark.height; const q = k.getContext('2d')!; q.drawImage(mark, 0, 0); q.globalCompositeOperation = 'source-atop'; q.fillStyle = '#fff'; q.fillRect(k.width * .4, k.height * .61, k.width, k.height);
  const lh = 330, lw = lh * k.width / k.height, top = (PH - band - lh) / 2; c.drawImage(k, 80, top, lw, lh);
  const x0 = 80 + lw + 120; c.fillStyle = 'rgba(255,255,255,.2)'; c.fillRect(x0 - 62, 118, 4, PH - band - 236);
  const { size, lines } = fit(c, line, PW - x0 - 90), url = 60, gap = 42, block = lines.length * size * 1.04 + gap + url; let y = (PH - band - block) / 2;
  c.textBaseline = 'top'; c.fillStyle = '#fff'; c.font = `900 ${size}px ${FONT}`; for (const l of lines) { c.fillText(l, x0, y); y += size * 1.04; }
  c.fillStyle = GREEN; c.font = `700 ${url}px ${FONT}`; c.fillText('miraitrafficschool.com', x0, y + gap);
}

/** The steel: footing, pole, the box behind the faces, catwalks with a rail, lamp arms. Local: the board runs along x, the faces look along z. */
function steelwork() {
  const parts: THREE.BufferGeometry[] = [], box = (w: number, h: number, d: number, x: number, y: number, z: number) => parts.push(new THREE.BoxGeometry(w, h, d).translate(x, y, z)), pole = LOW + HIGH / 2;
  parts.push(new THREE.CylinderGeometry(.85, .95, 1.6, 16).translate(0, .1, 0), new THREE.CylinderGeometry(.42, .5, pole, 20).translate(0, pole / 2, 0));
  box(WIDE + .36, HIGH + .36, SKIN * 2 - .02, 0, LOW + HIGH / 2, 0);
  for (const s of [-1, 1]) {
    const walk = s * (SKIN + .45); box(WIDE, .07, .9, 0, LOW - .3, walk); box(WIDE, .05, .05, 0, LOW + .65, s * (SKIN + .88));
    for (let x = -WIDE / 2 + .2; x <= WIDE / 2; x += 3.6) box(.05, .95, .05, x, LOW + .18, s * (SKIN + .88));
    for (const x of [-5.4, -1.8, 1.8, 5.4]) box(.08, .08, 1.25, x, LOW - .12, s * (SKIN + .62));
  }
  return mergeGeometries(parts.map(p => p.toNonIndexed()));
}
function lamps() { const parts: THREE.BufferGeometry[] = []; for (const s of [-1, 1]) for (const x of [-5.4, -1.8, 1.8, 5.4]) parts.push(new THREE.BoxGeometry(.5, .18, .32).rotateX(s * -.5).translate(x, LOW - .04, s * (SKIN + 1.25)).toNonIndexed()); return mergeGeometries(parts); }
/** Both faces; each reads the right way round from its own side. */
function faces() { const front = new THREE.PlaneGeometry(WIDE, HIGH).translate(0, LOW + HIGH / 2, SKIN), back = front.clone().rotateY(Math.PI); return mergeGeometries([front, back]); }

export const feature: Feature = {
  name: 'billboards', init(ctx: Ctx) {
    const night = (ctx.u as any).night ?? uniform(0), root = new THREE.Group(); root.name = 'billboards'; ctx.scene.add(root);
    const steel = new THREE.MeshStandardNodeMaterial({ color: 0x4b545a, metalness: .55, roughness: .55 }); steel.name = 'billboard steel';
    const lamp = new THREE.MeshStandardNodeMaterial({ color: 0x2c3034, metalness: .3, roughness: .4 }); lamp.name = 'billboard lamp'; lamp.emissiveNode = vec3(1, .93, .8).mul(night.mul(5));
    const frame = steelwork(), heads = lamps(), skin = faces(), drawn: Promise<void>[] = [], art = Promise.all([img(logo), document.fonts?.load(`900 100px ${FONT}`).catch(() => null)]).then(([m]) => m);
    for (const B of BOARDS) {
      const canvas = document.createElement('canvas'); canvas.width = PW; canvas.height = PH; const t = new THREE.CanvasTexture(canvas); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
      drawn.push(art.then(m => { paint(canvas, B.line, m); t.needsUpdate = true; }, e => console.error('billboards: no logo', e)));
      // by night the lamps under the board light it, more at the bottom than at the top
      const face = new THREE.MeshStandardNodeMaterial({ roughness: .7, metalness: 0 }); face.name = 'billboard face'; face.colorNode = texture(t, uv()); face.emissiveNode = texture(t, uv()).rgb.mul(night.mul(mix(1.05, .55, uv().y)));
      const g = new THREE.Group(); g.name = `billboard, ${B.at}`; g.position.set(B.x, B.y, B.z); g.rotation.y = Math.PI / 2 - B.yaw * Math.PI / 180;
      for (const [geo, mat] of [[frame, steel], [heads, lamp], [skin, face]] as const) { const o = new THREE.Mesh(geo, mat); o.castShadow = o.receiveShadow = true; o.matrixAutoUpdate = false; g.add(o); }
      g.updateMatrixWorld(true); root.add(g);
      ctx.world.moving.add({ x: B.x, z: B.z, r: .62, kind: 'pole', y: B.y } satisfies Solid);
    }
    ctx.wait(Promise.all(drawn));
  },
};
