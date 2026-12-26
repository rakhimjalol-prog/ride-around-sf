import * as T from 'three/webgpu';
import type { BusView, Stop } from './school-bus';

// Local -Z is forward. The entrance and sidewalk are on the right (+X).
export function busModel(scene:T.Scene): BusView {
  let bus: T.Group, pole:T.Group, arm:T.Group, door:T.Group, stop:Stop;
  const lamps: T.MeshBasicMaterial[]=[];
  function build() {
    bus=new T.Group(); pole=new T.Group(); door=new T.Group(); arm=new T.Group();
    scene.add(bus,pole);
    const gold=new T.MeshStandardMaterial({color:0xffb408,roughness:.57});
    const trim=new T.MeshStandardMaterial({color:0x1b2228});
    const chrome=new T.MeshStandardMaterial({color:0xbcc5c5,metalness:.28});
    const glass=new T.MeshStandardMaterial({color:0x254153,roughness:.26});
    const white=new T.MeshBasicMaterial({color:0xfff5c0});
    const red=new T.MeshBasicMaterial({color:0xc92214});
    const cube=new T.BoxGeometry();
    function box(parent:T.Group,m:T.Material,x:number,y:number,z:number,w:number,h:number,d:number) {
      const mesh=new T.Mesh(cube,m); mesh.scale.set(w,h,d); mesh.position.set(x,y,z); parent.add(mesh);
      return mesh;
    }
    function disc(m:T.Material,x:number,y:number,z:number,r:number,width:number,side=false) {
      const mesh=new T.Mesh(new T.CylinderGeometry(r,r,width,20),m);
      if (side) mesh.rotation.z=Math.PI/2; else mesh.rotation.x=Math.PI/2;
      mesh.position.set(x,y,z);bus.add(mesh);
    }
    function sign(parent:T.Group,lines:string[],x:number,y:number,z:number,w:number,h:number,angle=0,octagon=false) {
      const canvas=document.createElement('canvas'); canvas.width=512;canvas.height=Math.round(512*h/w);
      const g=canvas.getContext('2d')!, height=canvas.height;
      if (octagon) {
        g.beginPath();
        for(let j=0;j<8;j++) g.lineTo(256+265*Math.cos((j+.5)*Math.PI/4),256+265*Math.sin((j+.5)*Math.PI/4));
        g.closePath();g.fillStyle='#c71a11';g.fill();g.strokeStyle='white';g.lineWidth=14;g.stroke();
      } else { g.fillStyle='#ffba13';g.fillRect(0,0,512,height); }
      g.textAlign='center';g.textBaseline='middle';g.fillStyle=octagon?'white':'#12191d';
      g.font='900 '+Math.floor(height/lines.length*(octagon ? .36 : .84))+'px Arial';
      lines.forEach((line,i)=>g.fillText(line,256,(i+.52)*height/lines.length,460));
      const tex=new T.CanvasTexture(canvas);tex.colorSpace=T.SRGBColorSpace;
      const label=new T.Mesh(new T.PlaneGeometry(w,h),new T.MeshBasicMaterial({map:tex,alphaTest:.5}));
      label.position.set(x,y,z);label.rotation.y=angle;parent.add(label);
    }
    // Leave the entry stairwell open so the children walk through the door.
    box(bus,gold,0,1.75,1.28,2.36,2.39,5.66);
    box(bus,gold,0,1.75,-2.85,2.36,2.39,.56);
    box(bus,gold,-.46,1.75,-2.06,1.44,2.39,1.02);
    box(bus,gold,.72,2.76,-2.06,.92,.37,1.02);
    box(bus,trim,.28,1.56,-2.06,.05,2.05,1.02);
    const shade = new T.Mesh(new T.PlaneGeometry(2.32,8),new T.MeshBasicMaterial({
      color:0x211b14,transparent:true,opacity:.34,depthWrite:false
    }));
    shade.rotation.x=-Math.PI/2; shade.position.y=.045; bus.add(shade);
    box(bus,gold,0,2.97,.49,2.18,.15,7.19);
    box(bus,trim,0,.6,0,2.26,.22,8.18);
    box(bus,gold,0,1.14,-3.6,2.24,.91,1.03);
    box(bus,trim,0,1.12,-4.125,1.15,.66,.07);
    for(let i=0;i<5;i++) box(bus,chrome,0,.91+i*.105,-4.17,1.05,.031,.025);
    for (const side of [-1,1]) {
      for(const z of [-2.98,2.6]) {
        disc(trim,side*1.08,.49,z,.5,.33,true);
        disc(chrome,side*1.25,.49,z,.276,.035,true);
        disc(trim,side*1.28,.49,z,.12,.04,true);
      }
      for (const y of [.83,1.37,1.62]) {
        if (side<0) box(bus,trim,-1.188,y,.5,.045,.085,7.2);
        else box(bus,trim,1.188,y,1.28,.045,.085,5.66);
      }
      for(let i=0;i<8;i++) {
        if (i===0 && side>0) continue;
        const z=-2.53+i*.87;
        box(bus,trim,side*1.187,2.15,z,.04,.91,.82);
        box(bus,glass,side*1.213,2.15,z,.025,.82,.74);
        box(bus,chrome,side*1.23,2.31,z,.02,.024,.76);
      }
      box(bus,glass,side*.55,2.12,-3.15,1.04,.97,.055);
      box(bus,trim,side*1.32,2.35,-3.15,.45,.055,.06);
      box(bus,trim,side*1.52,2.12,-3.15,.19,.48,.14);
      box(bus,white,side*.88,1.25,-4.13,.31,.23,.045);
      box(bus,trim,side*.78,2.03,4.126,.62,.96,.045);
      box(bus,glass,side*.78,2.03,4.15,.54,.87,.025);
      for(const y of [1.02,1.32]) disc(red,side*.93,y,4.155,.105,.06);
      box(bus,trim,0,.59,side*4.13,2.44,.24,.16);
      sign(bus,['SCHOOL BUS'],0,2.78,side>0?4.142:-3.158,1.32,.28,side>0?0:Math.PI);
      sign(bus,['SCHOOL BUS'],side*1.217,1.12,.55,2.55,.35,side*Math.PI/2);
    }
    box(bus,trim,0,1.56,4.126,.87,1.93,.045);
    box(bus,gold,0,1.57,4.155,.81,1.85,.02);
    for(const y of [1.08,2.03]) box(bus,glass,0,y,4.18,.69,.68,.02);
    box(bus,trim,.26,1.53,4.19,.21,.037,.03);
    sign(bus,['STOP WHEN','LIGHTS FLASH'],0,.96,4.2,.74,.29);
    sign(bus,['27'],-.65,.93,4.18,.29,.22);
    for (const side of [-1,1]) for (const amber of [false,true]) {
      const lamp=new T.MeshBasicMaterial(); lamps.push(lamp);
      for (const z of [-3.17,4.15]) {
        const x=side*(amber ? .79 : 1.047);
        disc(trim,x,2.78,z,.132,.085);disc(lamp,x,2.78,z+Math.sign(z)*.05,.11,.03);
      }
    }
    // Hinge opens toward the driver's side. Lettering faces both approaches.
    arm.position.set(-1.26,1.87,-1.65);bus.add(arm);
    box(arm,trim,0,0,.13,.08,.15,.32);
    sign(arm,['STOP'],.012,0,.61,.88,.88,Math.PI/2,true);
    sign(arm,['STOP'],-.012,0,.61,.88,.88,-Math.PI/2,true);
    for(let i=0;i<3;i++) box(bus,chrome,1.22-i*.29,.45+i*.17,-2.07,.32,.062,.97);
    door.position.set(1.27,1.56,-2.57);bus.add(door);
    box(door,trim,0,0,.5,.06,2,1);
    for(const z of [.255,.745]) box(door,glass,0,.08,z,.085,1.7,.4);
    box(pole,chrome,0,1.29,0,.06,2.58,.06);
    box(pole,trim,0,2.35,0,.79,.87,.035);
    sign(pole,['SCHOOL','BUS','STOP'],0,2.35,.025,.73,.81);
  }
  return {
    place(s) {
      if (!bus) build();
      stop=s; bus.visible=pole.visible=true;
      const yaw=Math.atan2(-s.dx,-s.dz);
      bus.rotation.set(s.pitch,yaw,0,'YXZ'); pole.rotation.y=yaw;
      pole.position.set(s.x+s.dx*4.8-s.dz*s.sidewalk,s.y+4.8*Math.tan(s.pitch),s.z+s.dz*4.8+s.dx*s.sidewalk);
    },
    update(time,amber,red,open,roll) {
      const s=stop;
      bus.position.set(s.x+s.dx*roll,s.y+Math.tan(s.pitch)*roll,s.z+s.dz*roll);
      arm.rotation.y=-open*Math.PI/2; door.rotation.y=open*2.8;
      const phase=Math.floor(time*2.4)%2;
      lamps.forEach((lamp,i)=>{
        const on=(i>>1)===phase;
        lamp.color.set(i%2 ? amber&&on?0xffa900:0x714017 : red&&on?0xff1706:0x651214);
        if (on && (i%2?amber:red)) lamp.color.multiplyScalar(4);
      });
    },
    hide() { if (bus) bus.visible=pole.visible=false; },
  };
}
