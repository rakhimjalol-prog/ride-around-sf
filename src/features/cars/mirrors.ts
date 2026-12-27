/** Live views from the hatchback. Each lens has its own position and field
 * of view. The display flips X, so the driver's left stays on the left. */
import * as THREE from 'three/webgpu';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import type { Ctx } from '../../core/types';
import { tier } from '../../core/tiers';

const frame = new THREE.MeshBasicMaterial({ color: 0x151a21 });
const stem = new THREE.MeshBasicMaterial({ color: 0x22282e });

function housing(parent: THREE.Group, x: number, y: number, z: number, w: number, h: number, d: number) {
  const body = new THREE.Mesh(new RoundedBoxGeometry(w, h, d, 2, .016), stem);
  body.position.set(x, y, z);
  parent.add(body);
  return body;
}

class Lens {
  readonly panel = new THREE.Group();
  readonly camera: THREE.PerspectiveCamera;
  readonly target: THREE.RenderTarget;
  readonly glass: THREE.Mesh;
  last = -Infinity;

  constructor(name: string, width: number, height: number, pixels: number, fov: number) {
    this.panel.name = name;
    const aspect = width / height;
    this.target = new THREE.RenderTarget(pixels, Math.round(pixels / aspect), { type: THREE.HalfFloatType });
    this.camera = new THREE.PerspectiveCamera(fov, aspect, .06, 40000);
    this.camera.userData.mirror = true;
    housing(this.panel, 0, 0, -.021, width + .021, height + .021, .04).material = frame;
    const plane = new THREE.PlaneGeometry(width, height);
    const uv = plane.getAttribute('uv');
    for (let i = 0; i < uv.count; i++) uv.setXY(i, 1 - uv.getX(i), 1 - uv.getY(i));
    this.glass = new THREE.Mesh(plane, new THREE.MeshBasicMaterial({ map: this.target.texture, fog: false }));
    this.panel.add(this.glass);
  }
}

export class Mirrors {
  private rear = new Lens('Rearview mirror', .253, .07, 384, 16);
  private left = new Lens('Left mirror', .182, .111, 224, 36);
  private right = new Lens('Right mirror', .182, .111, 224, 36);
  private backup = new Lens('Reversing camera', .316, .183, 384, 74);
  private lenses = [this.rear, this.left, this.right, this.backup];
  private frustum = new THREE.Frustum();
  private matrix = new THREE.Matrix4();
  private guides = document.createElement('canvas');
  private lines: THREE.CanvasTexture;
  private angle = NaN;

  constructor(private root: THREE.Group) {
    const rear = this.rear.panel;
    rear.position.set(-.12, 1.347, -.46);
    rear.rotation.set(.18, -.27, 0, 'YXZ');
    housing(root, -.12, 1.395, -.49, .032, .085, .03);
    this.rear.camera.position.set(0, 1.26, 1.84);
    this.rear.camera.rotation.set(-.041, Math.PI, 0, 'YXZ');
    for (const side of [-1, 1]) {
      const lens = side < 0 ? this.left : this.right;
      lens.panel.position.set(side * .97, .975, -.546);
      lens.panel.rotation.set(-.19, side < 0 ? .61 : -1.01, 0, 'YXZ');
      housing(lens.panel, -side * .067, -.069, -.029, .049, .06, .041);
      housing(root, side * .866, .887, -.594, .192, .03, .065).rotation.z = side * .23;
      lens.camera.position.set(side * .983, .975, -.51);
      lens.camera.rotation.set(-.105, Math.PI + side * .38, 0, 'YXZ');
    }
    const screen = this.backup.panel;
    screen.visible = false;
    screen.position.set(.03, .805, -.494);
    screen.rotation.set(-.26, -.30, 0, 'YXZ');
    this.backup.camera.position.set(0, .827, 2.035);
    this.backup.camera.rotation.set(-.44, Math.PI, 0, 'YXZ');
    this.guides.width = 640; this.guides.height = 370;
    this.guides.getContext('2d')!.clearRect(0, 0, this.guides.width, this.guides.height);
    this.lines = new THREE.CanvasTexture(this.guides);
    this.lines.colorSpace = THREE.SRGBColorSpace;
    const overlay = new THREE.Mesh(new THREE.PlaneGeometry(.316, .183),
      new THREE.MeshBasicMaterial({ map: this.lines, transparent: true, depthWrite: false }));
    overlay.position.z = .001;
    screen.add(overlay);
    for (const l of this.lenses) root.add(l.panel, l.camera);
  }

  reverse(ride: Ctx['ride']) {
    const on = ride.speed < -.05;
    this.backup.panel.visible = on;
    if (!on) { this.backup.last = -Infinity; return; }
    const body = ride.hatch!;
    if (Math.abs(ride.steer - this.angle) < .005) return;
    this.angle = ride.steer;
    // Project the two rear corners along the steering arc onto a level road.
    const cam = this.backup.camera, offset = cam.position.z + body.rear;
    const curvature = Math.tan(this.angle) / (body.front - body.rear);
    const sin = Math.sin(-cam.rotation.x), cos = Math.cos(-cam.rotation.x);
    const { width, height } = this.guides, focal = height / (2 * Math.tan(cam.fov * Math.PI / 360));
    const pen = this.guides.getContext('2d')!;
    pen.clearRect(0, 0, width, height);
    pen.lineWidth = 5; pen.lineCap = 'round';
    for (const side of [-1, 1]) {
      for (let i = 0; i < 3; i++) {
        const bounds = [.48, 1, 2, 4];
        pen.strokeStyle = ['#ff493f', '#ffd04e', '#42efac'][i];
        pen.beginPath();
        for (let j = 0; j <= 16; j++) {
          const d = bounds[i] + (bounds[i + 1] - bounds[i]) * j / 16;
          const a = d * curvature, s = Math.sin(a), c = Math.cos(a), edge = side * body.wide / 2;
          const x = (curvature ? (1 - c) / curvature : 0) + offset * s + edge * c;
          const z = (curvature ? s / curvature : d) + offset * (c - 1) - edge * s;
          const scale = focal / (z * cos + cam.position.y * sin);
          pen.lineTo(width / 2 + x * scale, height / 2 - (z * sin - cam.position.y * cos) * scale);
        }
        pen.stroke();
      }
    }
    this.lines.needsUpdate = true;
  }

  draw(ctx: Ctx) {
    if (!this.root.visible) return;
    const { camera, renderer, scene } = ctx;
    this.matrix.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    this.frustum.setFromProjectionMatrix(this.matrix, camera.coordinateSystem, camera.reversedDepth);
    const now = performance.now();
    // At most one extra scene pass per frame. Give the reversing camera
    // priority, and skip the passenger mirror until it comes into view.
    // Phones (low) refresh each mirror half as often: every pass is the city once more.
    let next: Lens | undefined, priority = 1;
    const every = tier(ctx).mirror;
    for (const lens of this.lenses) {
      if (!lens.panel.visible || !this.frustum.intersectsObject(lens.glass)) continue;
      const age = (now - lens.last) / (lens === this.backup ? every * 4 / 7 : every);
      if (age > priority) { next = lens; priority = age; }
    }
    if (!next) return;
    const c = next.camera, previous = renderer.getRenderTarget();
    this.root.visible = false;
    try {
      renderer.setRenderTarget(next.target);
      renderer.render(scene, c);
      next.last = now;
    } finally {
      renderer.setRenderTarget(previous);
      this.root.visible = true;
    }
  }
}
