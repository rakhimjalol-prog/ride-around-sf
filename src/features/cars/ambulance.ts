import * as T from 'three/webgpu';
import type { Emergency } from '../journey/emergency';
import type { Fleet } from './fleet';
import { KINDS } from './kinds';
import { BRAKE, LIT, RUNNING } from './paint';

const van = KINDS.findIndex(k=>k.id==='van');

// The fleet provides the cab, wheels, headlights and shadow. The medical
// compartment, decals and lamps share its local +Z forward coordinates.
export function ambulance(scene:T.Scene) {
  const body=new T.Group(), cube=new T.BoxGeometry();
  scene.add(body);
  const white=new T.MeshStandardMaterial({color:0xfafaf5});
  const black=new T.MeshStandardMaterial({color:0x182430});
  const chrome=new T.MeshStandardMaterial({color:0xb5c3c9,metalness:.23});
  const glass=new T.MeshStandardMaterial({color:0x203c4b});
  const lights=[0,1,2,3].map(()=>new T.MeshBasicMaterial());
  const steady=new T.MeshBasicMaterial({color:0xff1411});
  function box(mat:T.Material,x:number,y:number,z:number,w:number,h:number,d:number) {
    const mesh=new T.Mesh(cube,mat);mesh.position.set(x,y,z);mesh.scale.set(w,h,d);body.add(mesh);
  }
  function panel(face:'side'|'rear'|'front',x:number,y:number,z:number,w:number,h:number,angle:number) {
    const canvas=document.createElement('canvas');
    canvas.width=1024; canvas.height=Math.round(1024*h/w);
    const g=canvas.getContext('2d')!, H=canvas.height;
    g.fillStyle='#fffefa';g.fillRect(0,0,1024,H);
    g.textAlign='center';g.textBaseline='middle';
    const star=(x:number,y:number,r:number)=>{
      g.save();g.translate(x,y);g.fillStyle='#09589f';
      for(let i=0;i<3;i++) { g.fillRect(-r*.245,-r,r*.49,2*r);g.rotate(Math.PI/3); }
      g.fillStyle='white';g.fillRect(-r*.04,-r*.78,r*.08,r*1.56);
      g.beginPath();
      for(let i=0;i<=60;i++)g.lineTo(Math.sin(i*.24)*r*.14,(i-30)*r*.022);
      g.lineWidth=r*.07;g.strokeStyle='white';g.stroke();g.restore();
    };
    if (face==='side') {
      g.fillStyle='#cc2420'; g.fillRect(0,H*.63,1024,H*.24);g.fillRect(0,H*.91,1024,H*.05);
      star(193,H*.34,121);
      g.fillStyle='#113254';g.font='900 91px Arial';g.fillText('AMBULANCE',649,H*.28,635);
      g.font='bold 37px Arial';g.fillText('SAN FRANCISCO   •   MEDIC 12',649,H*.48,625);
      g.fillStyle='white';g.font='900 66px Arial';g.fillText('EMERGENCY   911',512,H*.755);
    } else if (face==='rear') {
      g.fillStyle='#efe33b';g.fillRect(0,0,1024,H);
      g.strokeStyle='#db271a';g.lineWidth=93;
      for(let i=-400;i<H+100;i+=193) {
        g.beginPath();g.moveTo(0,i);g.lineTo(512,i+330);g.lineTo(1024,i);g.stroke();
      }
      star(512,H*.45,145);
    } else {
      g.fillStyle='#bd191b';g.font='900 '+Math.floor(H*.86)+'px Arial';
      g.translate(1024,0);g.scale(-1,1);g.fillText('AMBULANCE',512,H/2,980);
    }
    const map=new T.CanvasTexture(canvas);map.colorSpace=T.SRGBColorSpace;
    const label=new T.Mesh(new T.PlaneGeometry(w,h),new T.MeshBasicMaterial({map}));
    label.rotation.y=angle; label.position.set(x,y,z);body.add(label);
  }
  box(white,0,1.81,-.95,2.15,1.96,3.81);
  box(white,0,2.24,.37,2.12,.47,1.87);
  panel('front',0,2.23,1.315,1.95,.35,0);
  panel('rear',0,1.2,-2.867,2.11,.76,Math.PI);
  box(chrome,0,.53,-2.86,2.18,.14,.25);
  box(black,0,2.51,1.14,2.08,.14,.36);
  box(steady,0,2.53,1.34,.31,.16,.08);
  for (const side of [-1,1]) {
    const i=side<0?0:1;
    panel('side',side*1.081,1.675,-.95,3.78,1.62,side*Math.PI/2);
    box(chrome,side*.446,2,-2.864,.865,.88,.025);
    box(glass,side*.446,2,-2.89,.73,.72,.04);
    box(black,side*.88,2.61,-2.88,.34,.22,.08);
    box(lights[i],side*.88,2.61,-2.93,.29,.16,.055);
    box(lights[i],side*.71,2.55,1.15,.63,.19,.41);
    box(lights[3-i],side*.335,2.55,1.15,.23,.19,.41);
    box(lights[1-i],side*.38,1.02,2.797,.19,.095,.065);
    for (const z of [-2.59,.72]) {
      box(black,side*1.082,2.61,z,.055,.2,.37);
      box(lights[z<0?i:1-i],side*1.12,2.61,z,.05,.15,.3);
    }
    box(lights[i+2],side*1.09,2.61,-.94,.06,.13,.38);
    box(steady,side*.93,.72,-2.86,.16,.16,.086);
  }
  const rotation=new Float32Array(4);
  return (a:Emergency|undefined, fleet:Fleet, time:number, dark:number)=>{
    body.visible=!!a?.active;
    if (!a?.active) return;
    body.position.set(a.x,a.y,a.z);
    body.rotation.set(-a.pitch,Math.atan2(a.dx,a.dz),0,'YXZ');
    body.quaternion.toArray(rotation);
    const phase=Math.floor(time*4)%2;
    lights.forEach((lamp,i)=>{
      lamp.color.set(i<2?0xff1010:0xf3faff).multiplyScalar(i%2===phase?5:.12);
    });
    const brake=a.speed<1;
    fleet.add(van,a.x,a.y,a.z,rotation,0,0,0,a.spin,LIT|RUNNING|(brake?BRAKE:0),1,true);
    if (dark>.1) fleet.beam(van,a.x,a.y,a.z,rotation,dark,brake);
  };
}
