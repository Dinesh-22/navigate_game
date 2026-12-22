import {
  BufferGeometry, CanvasTexture, Color, CylinderGeometry, DirectionalLight, DoubleSide, Float32BufferAttribute, Fog, Group, InstancedMesh, Object3D,
  HemisphereLight, Mesh, MeshBasicMaterial, MeshStandardMaterial, PlaneGeometry, ShapeUtils,
  SphereGeometry, SRGBColorSpace, TextureLoader, Texture, NearestFilter, MeshStandardNodeMaterial, Vector2, type Material, type Scene,
} from "three/webgpu";
import { color, float, mix, positionWorld, texture as sampleTexture, time, uniform, uv, vec3 } from "three/tsl";
import { CITY_URL, type City, type Point, type Tile } from "../world/chennai";
import { grainMaterial, skyMaterial, SUN_DIRECTION } from "./surfaces";

type Vertex = [number, number, number];
type Buffer = { positions: number[]; colors: number[] };
const buffer = (): Buffer => ({ positions: [], colors: [] });
const shades = [0xb89d80, 0xcab296, 0xac8b75, 0xddd0b6, 0x9da7a0, 0xd0b7a0, 0xb99583, 0xe1c3a0];

function triangle(target: Buffer, a: Vertex, b: Vertex, c: Vertex, paint: Color) {
  target.positions.push(...a, ...b, ...c);
  for (let i = 0; i < 3; i++) target.colors.push(paint.r, paint.g, paint.b);
}

function quad(target: Buffer, a: Vertex, b: Vertex, c: Vertex, d: Vertex, paint: Color) {
  triangle(target, a, b, c, paint);
  triangle(target, a, c, d, paint);
}

function ribbon(target: Buffer, a: Point, b: Point, width: number, y: number, paint: Color, endY = y) {
  const dx = b[0] - a[0], dz = b[1] - a[1];
  const length = Math.hypot(dx, dz);
  if (length < 0.01) return;
  const x = -dz / length * width / 2, z = dx / length * width / 2;
  quad(target, [a[0]-x,y,a[1]-z], [a[0]+x,y,a[1]+z], [b[0]+x,endY,b[1]+z], [b[0]-x,endY,b[1]-z], paint);
}

function mesh(target: Buffer, material: Material) {
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new Float32BufferAttribute(target.positions, 3));
  geometry.setAttribute("color", new Float32BufferAttribute(target.colors, 3));
  geometry.computeVertexNormals();
  return new Mesh(geometry, material);
}

export async function createCityView(scene: Scene, city: City) {
  const [left, top, right, bottom] = city.bounds;
  const loader = new TextureLoader();
  const mask = new Image();
  mask.src = `${CITY_URL}cover.png`;
  const [texture] = await Promise.all([loader.loadAsync(`${CITY_URL}terrain.webp`), mask.decode().catch(() => undefined)]);
  const cartographicMask = document.createElement("canvas");
  cartographicMask.width = mask.naturalWidth;
  cartographicMask.height = mask.naturalHeight;
  const context = cartographicMask.getContext("2d", { willReadFrequently: true });
  let land: Uint8ClampedArray | undefined;
  if (mask.naturalWidth && context) {
    context.drawImage(mask,0,0);
    land = context.getImageData(0,0,mask.naturalWidth,mask.naturalHeight).data;
  }
  texture.colorSpace = SRGBColorSpace;
  texture.anisotropy = 4;
  function coverAt(x:number,z:number) {
    if(!land) return 50;
    const w=mask.naturalWidth,h=mask.naturalHeight;
    const px=Math.floor((x-left)/(right-left)*w), pz=Math.floor((z-top)/(bottom-top)*h);
    if(px<0||pz<0||px>=w||pz>=h) return 0;
    return land[(pz*w+px)*4];
  }
  const treesGeo = new SphereGeometry(1,8,5);
  const trunkGeo = new CylinderGeometry(0.55,1,1,5);
  const treeMaterial = new MeshStandardMaterial({ color:0xffffff, roughness:1 });
  const trunkMaterial = new MeshStandardMaterial({ color:0x66553f, roughness:1 });
  const treesColor = new Color();
  const placement = new Object3D();
  const surface = new MeshStandardNodeMaterial({roughness:0.94});
  if (mask.naturalWidth) {
    const classes=new Texture(mask);
    classes.magFilter=NearestFilter;
    classes.minFilter=NearestFilter;
    classes.generateMipmaps=false;
    classes.needsUpdate=true;
    const waterCode=sampleTexture(classes,uv()).r;
    const sea=waterCode.sub(80/255).abs().smoothstep(0.001,0.004).oneMinus()
      .max(waterCode.smoothstep(0.001,0.008).oneMinus());
    const position=positionWorld;
    const ripple=position.x.mul(1.8).add(position.z.mul(0.13).sin().mul(1.7))
      .sub(time.mul(0.86)).sin().mul(0.16);
    const wave=position.z.mul(0.65).add(position.x.mul(0.41)).add(time.mul(1.02)).sin()
      .mul(0.15).add(ripple).add(0.4).clamp();
    const seaColor=mix(color(0x407d88),color(0x9fc0b2),wave);
    surface.colorNode=mix(sampleTexture(texture,uv()).rgb,seaColor,sea);
    surface.roughnessNode=mix(float(0.98),float(0.41),sea);
    surface.emissiveNode=seaColor.mul(sea).mul(vec3(0.06,0.07,0.08));
    surface.userData.ownedTextures=[texture,classes];
  } else {
    surface.map=texture;
  }
  const ground = new Mesh(new PlaneGeometry(right-left,bottom-top),surface);
  ground.rotation.x = -Math.PI/2;
  ground.position.set((left+right)/2,-0.10,(top+bottom)/2);
  const fog = new Fog(0xc6b5a5, 150, 710);
  scene.fog = fog;
  const sun = new DirectionalLight(0xffd4ae, 2.1);
  sun.position.copy(SUN_DIRECTION).multiplyScalar(100);
  const ambient = new HemisphereLight(0xc2dbe7, 0xc7a183, 1.48);
  const dusk = uniform(0);
  const sky = new Mesh(new SphereGeometry(750, 40, 20), skyMaterial(dusk));
  sky.renderOrder = -10;
  scene.add(ground, sun, ambient, sky);
  const roadMaterial = grainMaterial(0x494b49, 0x565953);
  roadMaterial.side = DoubleSide;
  const painted = new MeshStandardMaterial({ vertexColors: true, side: DoubleSide, roughness: 0.9 });
  const lights = new MeshBasicMaterial({ color: 0xffdc9b, side: DoubleSide });
  let evening = false;
  const dayFog = new Color(0xc6b5a5), nightFog = new Color(0x565f77);

  return {
    sky,
    isLand(x:number,z:number) {
      for(let dz=-1;dz<=1;dz++) for(let dx=-1;dx<=1;dx++) {
        const layer=coverAt(x+dx*9,z+dz*9);
        if(layer!==0&&layer!==80) return true;
      }
      return false;
    },
    setEvening(value: boolean) { evening = value; },
    animate(dt: number) {
      const blend = 1 - Math.exp(-dt * 2.8);
      sun.intensity += ((evening ? 0.42 : 2.1) - sun.intensity) * blend;
      ambient.intensity += ((evening ? 0.84 : 1.48) - ambient.intensity) * blend;
      dusk.value += ((evening ? 1 : 0)-dusk.value)*blend;
      fog.color.copy(dayFog).lerp(nightFog,dusk.value);
    },
    showSign(label: string, tamil: string, x: number,z: number, heading: number) {
      const canvas=document.createElement("canvas");
      canvas.width=768;canvas.height=300;
      const ink=canvas.getContext("2d");
      if (!ink) return;
      ink.fillStyle="#154c42";ink.fillRect(0,0,768,300);
      ink.strokeStyle="#e5dbc0";ink.lineWidth=8;ink.strokeRect(12,12,744,276);
      ink.textAlign="center";ink.fillStyle="#f9e9c9";
      ink.font='600 61px "Noto Sans Tamil",sans-serif';ink.fillText(tamil,384,110,695);
      ink.font="bold 64px Arial";ink.fillText(label.toUpperCase(),384,198,690);
      ink.font="31px monospace";ink.fillText("சென்னை  ·  CHENNAI",384,255,670);
      const tex=new CanvasTexture(canvas);tex.colorSpace=SRGBColorSpace;
      const sign=new Mesh(new PlaneGeometry(4.5,1.76),new MeshBasicMaterial({map:tex}));
      const distance=37, shoulder=-8.5;
      sign.position.set(x-Math.sin(heading)*distance+Math.cos(heading)*shoulder,2.8,
        z-Math.cos(heading)*distance-Math.sin(heading)*shoulder);
      sign.rotation.y=heading;
      scene.add(sign);
      const poles=new Group();
      const pole=new CylinderGeometry(0.055,0.07,2.85,8);
      const polePaint=new MeshStandardMaterial({color:0x566161,roughness:0.82});
      for(const side of [-1,1]) {
        const post=new Mesh(pole,polePaint);
        post.position.set(sign.position.x+Math.cos(heading)*side*1.55,1.4,
          sign.position.z-Math.sin(heading)*side*1.55);
        poles.add(post);
      }
      scene.add(poles);
      return ()=>{
        sign.removeFromParent();
        poles.removeFromParent();
        pole.dispose();
        polePaint.dispose();
        sign.geometry.dispose();
        sign.material.dispose();
        tex.dispose();
      };
    },
    makeTile(tile: Tile) {
      const [roads, buildings, grounds] = tile;
      const group = new Group();
      const asphalt = buffer(), details = buffer(), buildingsMesh = buffer(), lightMesh = buffer();
      const grey = new Color(0x9e9584);
      const white = new Color(0xcfc7b1);
      const yellow = new Color(0xc9aa6c);
      const glass = new Color(0x40545a);
      const cap = new Color(0xe2bb85);
      const dark = new Color(0x515752);
      const walls: number[] = [];
      const wallIndices: number[] = [];
      const trees: {x:number;z:number;radius:number;h:number;tint:number}[] = [];
      const treeSlots = new Set<string>();
      for (const [x,z,nx,nz,width,type,oneWay,bridge,ay=0,by=0] of roads) {
        const height = ay;
        const endHeight = by;
        const a: Point = [x,z], b: Point = [nx,nz];
        const dx = nx-x, dz = nz-z, length = Math.hypot(dx,dz);
        if (length < 0.3) continue;
        if (type <= 4) ribbon(details,a,b,width+2.5,height-0.026,grey,endHeight-0.026);
        ribbon(asphalt,a,b,width,height,grey,endHeight);
        if (width >= 6.3 && type <= 5) {
          const inset = width/2-0.22;
          for (const side of [-1,1]) {
            const ox = dz/length*inset*side, oz = -dx/length*inset*side;
            ribbon(details,[x+ox,z+oz],[nx+ox,nz+oz],0.11,height+0.014,white,endHeight+0.014);
          }
          if (!oneWay) {
            for (let t = 0.4; t + 2.3 < length; t += 5.5) {
              ribbon(details,[x+dx*t/length,z+dz*t/length],
                [x+dx*(t+2.25)/length,z+dz*(t+2.25)/length],0.13,height+0.014+(endHeight-height)*t/length,type <= 3 ? yellow : white,
                height+0.014+(endHeight-height)*(t+2.25)/length);
            }
          }
        }
        if (length < 18 || type > 4) continue;
        const offset = width * 0.5 + 1.15;
        const lx = (x+nx)/2 - dz/length * offset, lz = (z+nz)/2 + dx/length * offset;
        if (bridge) {
          if (Math.min(height,endHeight)<2.7) continue;
          // The surveyed alignment is retained, with an inferred deck and concrete supports.
          quad(details,[x+dz/length*width/2,height-0.65,z-dx/length*width/2],
            [nx+dz/length*width/2,endHeight-0.65,nz-dx/length*width/2],
            [nx+dz/length*width/2,endHeight+0.12,nz-dx/length*width/2],
            [x+dz/length*width/2,height+0.12,z-dx/length*width/2],grey);
          const vx = (x+nx)/2,vz = (z+nz)/2;
          quad(details,[vx-0.6,0,vz],[vx+0.6,0,vz],[vx+0.6,height,vz],[vx-0.6,height,vz],grey);
          quad(details,[vx,0,vz-0.6],[vx,0,vz+0.6],[vx,height,vz+0.6],[vx,height,vz-0.6],grey);
          const base = walls.length / 3;
          walls.push(vx-0.5,0,vz-0.5,vx+0.5,0,vz-0.5,vx+0.5,height,vz-0.5,vx-0.5,height,vz-0.5,
            vx-0.5,0,vz+0.5,vx+0.5,0,vz+0.5,vx+0.5,height,vz+0.5,vx-0.5,height,vz+0.5);
          for (const index of [0,1,2,0,2,3,1,5,6,1,6,2,5,4,7,5,7,6,4,0,3,4,3,7]) wallIndices.push(base+index);
        } else {
          if (trees.length<95) for(const side of [-1,1]) {
            const ox=side*dz/length*(offset+2.5), oz=-side*dx/length*(offset+2.5);
            const tx=(x+nx)/2+ox,tz=(z+nz)/2+oz;
            const cover=coverAt(tx,tz);
            const slot=`${Math.round(tx/12)},${Math.round(tz/12)}`;
            if (treeSlots.has(slot) || (cover!==10 && cover!==30 && cover!==90)) continue;
            const sample=Math.abs(Math.sin(tx*0.74+tz*0.53));
            treeSlots.add(slot);
            trees.push({x:tx,z:tz,radius:1.5+sample*1.65,h:4.8+sample*2.4,tint:sample});
          }
          quad(details,[lx-0.055,0,lz],[lx+0.055,0,lz],[lx+0.055,6.4,lz],[lx-0.055,6.4,lz],dark);
          quad(details,[lx,0,lz-0.055],[lx,0,lz+0.055],[lx,6.4,lz+0.055],[lx,6.4,lz-0.055],dark);
          quad(lightMesh,[lx-0.28,6.35,lz-0.11],[lx+0.28,6.35,lz-0.11],
            [lx+0.28,6.35,lz+0.11],[lx-0.28,6.35,lz+0.11],cap);
        }
      }
      for (const [height, palette, outline] of buildings) {
        const baseColor = new Color(shades[palette % shades.length]);
        const roof = baseColor.clone().multiplyScalar(0.68);
        const shape = outline.map(([x,z]) => new Vector2(x,z));
        for (const [a,b,c] of ShapeUtils.triangulateShape(shape, [])) {
          triangle(buildingsMesh,[shape[a].x,height,shape[a].y],[shape[b].x,height,shape[b].y],[shape[c].x,height,shape[c].y],roof);
        }
        for (let i=0;i<outline.length;i++) {
          const [x,z] = outline[i], [nx,nz] = outline[(i+1)%outline.length];
          const dx=nx-x, dz=nz-z, length=Math.hypot(dx,dz);
          if (length<0.13) continue;
          const wallColor = baseColor.clone().multiplyScalar(0.80+0.24*Math.abs(dx/length));
          quad(buildingsMesh,[x,0,z],[nx,0,nz],[nx,height,nz],[x,height,z],wallColor);
          const base = walls.length / 3;
          walls.push(x,0,z,nx,0,nz,nx,height,nz,x,height,z);
          wallIndices.push(base,base+1,base+2,base,base+2,base+3);
          const windows = Math.min(13, Math.floor(length / 3.25));
          const floors = Math.min(8, Math.floor((height-0.6)/3));
          if (!windows || !floors) continue;
          const tx = dx/length, tz=dz/length;
          // OSM outer rings use winding direction to place the inset glazing just outside the wall.
          const offsetX = -tz*0.028, offsetZ=tx*0.028;
          for (let floor=0;floor<floors;floor++) {
            const y = floor*3+1.1, upper = y+1.24;
            for (let j=0;j<windows;j++) {
              const start = length*(j+0.5)/windows-0.61, end=start+1.22;
              const x0=x+tx*start+offsetX, z0=z+tz*start+offsetZ;
              const x1=x+tx*end+offsetX, z1=z+tz*end+offsetZ;
              quad(buildingsMesh,[x0,y,z0],[x1,y,z1],[x1,upper,z1],[x0,upper,z0],glass);
            }
          }
        }
      }
      for (const [style, outline] of grounds) {
        const color = new Color(style === 1 ? 0xcdb391 : 0x788459);
        const polygon = outline.map(([x,z])=>new Vector2(x,z));
        for (const [a,b,c] of ShapeUtils.triangulateShape(polygon,[])) {
          triangle(details,[polygon[a].x,-0.058,polygon[a].y],[polygon[b].x,-0.058,polygon[b].y],[polygon[c].x,-0.058,polygon[c].y],color);
        }
      }
      for (const [data, material] of [[asphalt,roadMaterial],[details,painted],[buildingsMesh,painted],[lightMesh,lights]] as const) {
        if (data.positions.length) group.add(mesh(data,material));
      }
      const crowns=new InstancedMesh(treesGeo,treeMaterial,trees.length*2);
      const trunks=new InstancedMesh(trunkGeo,trunkMaterial,trees.length);
      trees.forEach(({x,z,radius,h,tint},i)=>{
        placement.rotation.set(0,0,0);
        placement.position.set(x,h*0.29,z);placement.scale.set(0.18,h*0.61,0.18);placement.updateMatrix();
        trunks.setMatrixAt(i,placement.matrix);
        for(const branch of [0,1]) {
          placement.position.set(x+(branch-0.5)*radius,h*0.72+branch*0.43,z+branch*0.28);
          placement.scale.set(radius,radius*0.72,radius);placement.updateMatrix();
          crowns.setMatrixAt(i*2+branch,placement.matrix);
          treesColor.setHex(branch===0?0x576849:0x62794d).multiplyScalar(0.8+tint*0.26);
          crowns.setColorAt(i*2+branch,treesColor);
        }
      });
      if(trees.length) group.add(crowns,trunks);
      else { crowns.dispose(); trunks.dispose(); }
      scene.add(group);
      return {
        group,
        walls: new Float32Array(walls),
        indices: new Uint32Array(wallIndices),
        dispose() {
          group.removeFromParent();
          for (const obj of group.children) {
            if (obj instanceof InstancedMesh) obj.dispose();
            else if (obj instanceof Mesh) obj.geometry.dispose();
          }
          group.clear();
        },
      };
    },
    dispose() {
      roadMaterial.dispose();
      painted.dispose();
      lights.dispose();
      treesGeo.dispose();
      trunkGeo.dispose();
      treeMaterial.dispose();
      trunkMaterial.dispose();
      for(const resource of (surface.userData.ownedTextures as Texture[] | undefined) ?? []) resource.dispose();
    },
  };
}
