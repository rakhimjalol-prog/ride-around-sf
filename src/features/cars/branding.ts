import * as THREE from 'three/webgpu';
import { DecalGeometry } from 'three/addons/geometries/DecalGeometry.js';
import logo from './mirai-logo-dark.png';

// Project once in the hatchback's local coordinates. Traffic shares the
// underlying body and paint, so only the player's car gets this extra layer.
export function miraiDecals(body: THREE.BufferGeometry) {
  const group = new THREE.Group();
  group.name = 'Mirai Traffic School';
  const canvas = document.createElement('canvas');
  canvas.width = 582; canvas.height = 245;
  const ctx = canvas.getContext('2d')!;
  const texture = new THREE.CanvasTexture(canvas);
  new THREE.ImageLoader().load(logo, image => {
    // Tint the subtitle before mipmapping, so adjacent lettering and the
    // green icon don't bleed into the mask when viewed from a distance.
    ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
    ctx.globalCompositeOperation = 'source-atop';
    ctx.fillStyle = '#fff';
    ctx.fillRect(232, 150, canvas.width - 232, canvas.height - 150);
    texture.needsUpdate = true;
  });
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  const material = new THREE.MeshBasicMaterial({ map: texture, transparent: true, depthWrite: false });
  const car = new THREE.Mesh(body, material);
  function apply(x: number, y: number, z: number, pitch: number, yaw: number, width: number) {
    const orientation = new THREE.Euler(pitch, yaw, 0, 'YXZ');
    const size = new THREE.Vector3(width, width * canvas.height / canvas.width, .16);
    const geo = new DecalGeometry(car, new THREE.Vector3(x, y, z), orientation, size);
    const decal = new THREE.Mesh(geo, material);
    decal.position.set(0, 0, .003).applyEuler(orientation);
    group.add(decal);
  }
  for (const side of [-1, 1]) apply(side * .818, .586, .204, 0, side * Math.PI / 2, .89);
  // Face the lettering towards the chase camera.
  apply(0, 1.48, -.816, -Math.PI / 2, Math.PI, 1.08);
  return group;
}
