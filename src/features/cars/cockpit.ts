/** The hatchback from the driver's seat. Local forward is -Z, as in Ride. */
import * as THREE from 'three/webgpu';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { Mirrors } from './mirrors';
import { MPH, type Ride } from '../../core/ride';
import { metric } from '../../core/settings';

// Bake the soft light from the windshield into the trim. Only the steering
// wheel and the instruments need separate draws from the stationary cabin.
class Trim {
  private xyz: number[] = [];
  private rgb: number[] = [];

  add(g: THREE.BufferGeometry, colour: number) {
    const { position: p, normal: n } = g.attributes, c = new THREE.Color(colour);
    for (let i = 0; i < (g.index?.count ?? p.count); i++) {
      const j = g.index ? g.index.getX(i) : i;
      const light = .52 + .44 * n.getY(j) - .15 * n.getX(j) - .16 * n.getZ(j);
      this.xyz.push(p.getX(j), p.getY(j), p.getZ(j));
      this.rgb.push(c.r * light, c.g * light, c.b * light);
    }
    g.dispose();
  }

  box(x: number, y: number, z: number, w: number, h: number, d: number, colour: number, radius = 0, pitch = 0, roll = 0) {
    const g = radius ? new RoundedBoxGeometry(w, h, d, 2, radius) : new THREE.BoxGeometry(w, h, d);
    this.add(g.rotateX(pitch).rotateZ(roll).translate(x, y, z), colour);
  }

  mesh(material: THREE.Material) {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.xyz, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.rgb, 3));
    return new THREE.Mesh(g, material);
  }
}

const leather = 0x303640, silver = 0xbecad2, black = 0x131821, trim = 0x566170;
// Overlap the shell at the sills and bulkheads so even a steep look down
// or across the passenger seat stays inside the car.
function cabin(g: Trim) {
  const cloth = 0x424d5a, carpet = 0x232933;
  g.box(0, .186, .36, 1.62, .114, 2.98, carpet);
  g.box(0, .51, 1.77, 1.61, .68, .14, leather, .04);
  g.box(0, 1.366, 1.59, 1.62, .14, .21, trim, .04, .23);
  g.box(0, 1.445, .592, 1.64, .12, 2.04, 0x96999c, .045, .024);
  for (const side of [-1, 1]) {
    const x = side * .372;
    g.box(side * .791, .517, .33, .12, .662, 2.96, leather, .032);
    g.box(side * .739, .768, .33, .033, .023, 2.84, silver, .01);
    g.box(side * .772, 1.109, 1.622, .148, .78, .29, trim, .035, -.33);
    g.box(side * .779, 1.376, .62, .096, .092, 2.06, trim, .021, .018);
    // Door inserts, recessed handles and armrests.
    for (const z of [-.08, .923]) {
      g.box(side * .732, .574, z, .024, .308, .862, cloth, .012);
      g.box(side * .708, .545, z, .092, .074, .665, leather, .028);
      g.box(side * .715, .677, z - .207, .024, .061, .173, black, .012);
      g.box(side * .699, .682, z - .21, .017, .021, .123, silver, .008);
    }
    // Front floor mats, seat base, cushion and bolsters.
    g.box(x, .25, -.272, .531, .014, .625, black, .006);
    for (let j = 0; j < 11; j++) g.box(x, .259, -.498 + j * .039, .46, .004, .009, leather);
    g.box(x, .307, .14, .424, .144, .422, black, .023);
    g.box(x, .406, .114, .505, .124, .536, cloth, .055, .065);
    g.box(x, .732, .385, .474, .67, .135, cloth, .06, .174);
    for (const k of [-1, 1]) {
      g.box(x + k * .207, .432, .11, .111, .14, .521, leather, .052, .064);
      g.box(x + k * .193, .74, .344, .111, .62, .181, leather, .052, .174);
      g.box(x + k * .072, 1.076, .447, .014, .106, .014, silver);
    }
    g.box(x, 1.195, .458, .266, .21, .137, leather, .056, .105);
  }
  g.box(0, .441, 1.17, 1.47, .387, .58, cloth, .06);
  g.box(0, .754, 1.477, 1.46, .588, .173, leather, .058, .16);
  // Tunnel, selector and padded centre armrest.
  g.box(0, .36, -.105, .222, .316, 1.092, leather, .023);
  g.box(0, .52, -.306, .195, .025, .453, trim, .012);
  g.box(0, .537, -.302, .17, .014, .39, black, .006);
  g.box(0, .591, -.265, .048, .103, .044, silver, .01, .14);
  g.box(0, .645, -.25, .081, .069, .095, leather, .026);
  g.box(0, .542, .235, .215, .132, .377, cloth, .041);
  // Steering column and pedals.
  g.box(-.37, .706, -.452, .098, .107, .386, black, .028, -.39);
  for (const x of [-.405, -.255]) {
    const brake = x < -.3, w = brake ? .112 : .061;
    g.box(x, .434, -.53, .027, .219, .03, trim, .006, -.42);
    g.box(x, .355, -.474, w, brake ? .073 : .124, .026, trim, .009, -.42);
    for (let i = -2; i <= 2; i++) g.box(x + i * w / 6, .359, -.461, .006, brake ? .06 : .11, .006, black, 0, -.42);
  }
}

export class Cockpit {
  readonly root = new THREE.Group();
  readonly mirrors = new Mirrors(this.root);
  private material = new THREE.MeshBasicMaterial({ vertexColors: true });
  private wheel: THREE.Mesh;
  private display = document.createElement('canvas');
  private texture: THREE.CanvasTexture;
  private last = '';

  constructor(scene: THREE.Scene) {
    const dash = new Trim();
    cabin(dash);
    // Bonnet, cowl, headliner and the two raked windshield pillars.
    dash.box(0, .785, -1.477, 1.645, .154, 1.076, 0x245b93, .07, -.064);
    dash.box(0, .839, -1.016, 1.6, .056, .324, black, .02);
    for (const side of [-1, 1]) {
      dash.box(side * .681, .819, -1.492, .263, .151, 1.007, 0x306aa3, .074, -.083);
      dash.box(side * .77, .841, -.955, .117, .06, .42, black, .017);
      dash.box(side * .77, 1.124, -.71, .09, .105, 1.04, black, .035, -.72);
      dash.box(side * .756, 1.114, -.68, .078, .091, 1.04, 0x85888a, .03, -.72);
      dash.box(side * .776, 1.12, .33, .1, .69, .16, leather, .028);
    }
    dash.box(0, .505, -.89, 1.59, .70, .63, leather, .065);
    dash.box(0, .815, -.88, 1.57, .103, .59, 0x3a424d, .048);
    dash.box(0, .635, -.574, 1.51, .023, .035, silver, .008);
    dash.box(0, .613, -.573, 1.50, .008, .03, 0x358fde);
    for (const x of [-.659, .018, .626]) {
      const w = x === .018 ? .254 : .125;
      dash.box(x, .737, -.577, w + .015, .111, .046, trim, .018);
      dash.box(x, .737, -.563, w, .095, .038, black, .012);
      for (let i = -2; i <= 2; i++) dash.box(x, .737 + i * .016, -.543, w - .012, .006, .008, trim);
      dash.box(x, .737, -.535, .041, .011, .013, silver, .004);
    }
    dash.box(-.37, .795, -.606, .424, .206, .23, black, .045);
    dash.box(-.37, .783, -.487, .383, .163, .042, trim, .018, -.22);
    this.display.width = 768; this.display.height = 288;
    this.texture = new THREE.CanvasTexture(this.display);
    this.texture.colorSpace = THREE.SRGBColorSpace;
    const screen = new THREE.Mesh(new THREE.PlaneGeometry(.362, .137), new THREE.MeshBasicMaterial({ map: this.texture }));
    screen.position.set(-.37, .787, -.464); screen.rotation.x = -.22;
    this.root.add(dash.mesh(this.material), screen);

    const wheel = new Trim();
    wheel.add(new THREE.TorusGeometry(.174, .019, 14, 72), leather);
    wheel.add(new THREE.TorusGeometry(.157, .002, 6, 64), trim);
    wheel.add(new THREE.TorusGeometry(.174, .0205, 14, 4, .081).rotateZ(Math.PI / 2 - .04), 0x4ba9f4);
    for (const side of [-1, 1]) {
      wheel.box(side * .105, -.009, 0, .126, .055, .033, leather, .012, 0, side * .12);
      wheel.box(side * .11, -.026, .018, .104, .009, .012, silver, .004, 0, side * .12);
      for (let i = 0; i < 3; i++) wheel.box(side * (.092 + .017 * i), -.003, .019, .014, .017, .006, trim, .002);
    }
    wheel.box(0, -.111, 0, .052, .125, .026, silver, .012);
    wheel.box(0, -.01, .02, .159, .115, .055, leather, .027);
    wheel.add(new THREE.TorusGeometry(.021, .003, 8, 32).translate(0, -.007, .049), silver);
    this.wheel = wheel.mesh(this.material);
    this.wheel.position.set(-.37, .799, -.288);
    this.wheel.rotation.x = -.34;
    this.root.add(this.wheel);
    this.root.name = 'Driver cabin';
    scene.add(this.root);
  }

  update(r: Ride, dark: number) {
    this.root.visible = true;
    this.mirrors.reverse(r);
    this.root.position.set(r.x, r.y + r.bounce * .35, r.z);
    this.root.rotation.set(r.pitch, -r.yaw, 0, 'YXZ');
    this.material.color.setScalar(1 - .73 * dark);
    this.wheel.rotation.z = -r.steer * 6;
    const km = metric(), speed = Math.round(Math.abs(r.speed) * (km ? 3.6 : MPH));
    const gear = r.parked ? 'P' : r.speed < -.05 ? 'R' : 'D';
    const key = gear + speed + km + r.indicator + r.headlights;
    if (this.last === key) return;
    this.last = key;
    const c = this.display.getContext('2d')!;
    c.fillStyle = '#07121d'; c.fillRect(0, 0, 768, 288);
    c.lineWidth = 9; c.lineCap = 'round';
    for (const [fraction, colour] of [[1, '#223b50'], [Math.min(1, Math.abs(r.speed) / 34), '#63d6ff']] as const) {
      c.beginPath(); c.arc(384, 181, 145, Math.PI, Math.PI * (1 + fraction));
      c.strokeStyle = colour; c.stroke();
    }
    c.textAlign = 'center'; c.fillStyle = '#f5fbff'; c.font = 'bold 108px sans-serif';
    c.fillText(String(speed), 384, 174);
    c.font = '34px sans-serif'; c.fillStyle = '#b7cfdf'; c.fillText(km ? 'km/h' : 'mph', 384, 222);
    c.font = 'bold 60px sans-serif'; c.fillStyle = gear === 'R' ? '#ffb751' : '#63d6ff'; c.fillText(gear, 144, 164);
    if (r.indicator) {
      c.fillStyle = '#77df9d'; c.fillText(r.indicator < 0 ? '◀' : '▶', r.indicator < 0 ? 144 : 624, 76);
    }
    if (r.headlights) { c.font = 'bold 28px sans-serif'; c.fillStyle = '#77df9d'; c.fillText('LIGHTS',624,160); }
    this.texture.needsUpdate = true;
  }
}
