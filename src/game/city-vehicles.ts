import { Box3, CapsuleGeometry, Group, Mesh, MeshStandardMaterial, Object3D, Quaternion, SphereGeometry, Vector3, type WebGPURenderer } from "three/webgpu";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { KTX2Loader } from "three/addons/loaders/KTX2Loader.js";
import { MeshoptDecoder } from "three/addons/libs/meshopt_decoder.module.js";
import { CITY_URL } from "../world/chennai";
import type { VehicleKind } from "./driving";

const axis = new Vector3(1,0,0);

export async function loadCityVehicle(kind:VehicleKind, renderer:WebGPURenderer) {
  const filename=kind==="car"?"hatchback":"sport-motorcycle";
  const ktx = new KTX2Loader().setTranscoderPath(`${CITY_URL}basis/`).setWorkerLimit(1).detectSupport(renderer);
  const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).setKTX2Loader(ktx);
  const {scene}=await loader.loadAsync(`${CITY_URL}${filename}-0.glb`).finally(()=>ktx.dispose());
  // The source models face +Z. The drive simulation faces -Z at zero heading.
  scene.rotation.y=Math.PI;
  scene.position.y=-new Box3().setFromObject(scene).min.y;
  const shell=new Group();
  shell.add(scene);
  const wheels:{node:Object3D;base:Quaternion;front:boolean}[]=[];
  scene.traverse(node=>{
    if(/^wheel_(FL|FR|RL|RR|F|R)$/.test(node.name)) wheels.push({node,base:node.quaternion.clone(),front:/^wheel_F/.test(node.name)});
  });
  if(kind==="car") {
    const steering=scene.getObjectByName("steering_wheel");
    if(steering) steering.position.x*=-1;
  } else {
    const jacket=new MeshStandardMaterial({color:0x9e754b,roughness:0.91});
    const jeans=new MeshStandardMaterial({color:0x3d4c63,roughness:0.82});
    const shellPaint=new MeshStandardMaterial({color:0x302c34,roughness:0.32});
    const visor=new MeshStandardMaterial({color:0x2f454f,metalness:0.38,roughness:0.18});
    const sphere=new SphereGeometry(1,14,10);
    const shape=(color:MeshStandardMaterial,x:number,y:number,z:number,w:number,h:number,d:number)=>{
      const m=new Mesh(sphere,color);
      m.position.set(x,y,z);
      m.scale.set(w,h,d);
      shell.add(m);
    };
    function limb(color:MeshStandardMaterial,from:Vector3,to:Vector3,radius:number) {
      const direction=to.clone().sub(from);
      const piece=new Mesh(new CapsuleGeometry(radius,Math.max(0.02,direction.length()-radius*2),4,7),color);
      piece.position.copy(from).lerp(to,0.5);
      piece.quaternion.setFromUnitVectors(new Vector3(0,1,0),direction.normalize());
      shell.add(piece);
    }
    const torso=new Mesh(new CapsuleGeometry(0.182,0.31,5,10),jacket);
    torso.position.set(0,1.13,0.18);
    torso.rotation.x=-0.43;
    shell.add(torso);
    shape(shellPaint,0,1.52,0.015,0.17,0.187,0.177);
    shape(visor,0,1.525,-0.106,0.157,0.088,0.087);
    for(const side of [-1,1]) {
      limb(jacket,new Vector3(side*0.15,1.26,0.078),new Vector3(side*0.28,1.08,-0.24),0.072);
      limb(jacket,new Vector3(side*0.28,1.08,-0.24),new Vector3(side*0.32,1.035,-0.47),0.067);
      limb(jeans,new Vector3(side*0.145,0.94,0.265),new Vector3(side*0.24,0.74,-0.08),0.084);
      limb(jeans,new Vector3(side*0.24,0.74,-0.08),new Vector3(side*0.236,0.45,0.14),0.071);
    }
  }
  const group=new Group();
  group.add(shell);
  const spin=new Quaternion(), turn=new Quaternion(), upright=new Vector3(0,1,0);
  return {
    group,
    licensed: true,
    animate(lean:number,wheelAngle:number,steer=0,pitch=0,bounce=0) {
      // Motorcycles lean into a turn. Car bodies roll away from it.
      shell.rotation.z=lean*(kind==="car"?-0.038:0.5*Math.min(1,0.55+Math.abs(lean)*0.45));
      shell.rotation.x=pitch*(kind==="car"?1:0.7);
      shell.position.y=bounce;
      spin.setFromAxisAngle(axis,-wheelAngle);
      turn.setFromAxisAngle(upright,steer*(kind==="car"?1:0.4));
      for(const {node,base,front} of wheels) {
        node.quaternion.copy(base).multiply(spin);
        if(front) node.quaternion.premultiply(turn);
      }
    },
  };
}
