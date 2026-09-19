import * as THREE from "three";
import {OrbitControls} from "three/addons/controls/OrbitControls.js";
import occtimportjs from "occt-import-js";

function colorRamp(t){
  t=Math.max(0,Math.min(1,t));
  const stops=[[0,0.1,0.35,1],[0.25,0,0.8,1],[0.5,0.1,0.9,0.2],[0.75,1,0.75,0],[1,1,0.1,0]];
  for(let i=0;i<stops.length-1;i++){
    const a=stops[i],b=stops[i+1]; if(t>=a[0]&&t<=b[0]){
      const q=(t-a[0])/(b[0]-a[0]); return new THREE.Color(a[1]+(b[1]-a[1])*q,a[2]+(b[2]-a[2])*q,a[3]+(b[3]-a[3])*q);
    }
  }
  return new THREE.Color(1,0,0);
}
export class StepViewer{
  constructor(container){
    this.container=container; this.meshes=[]; this.occt=null;
    this.scene=new THREE.Scene(); this.scene.background=new THREE.Color(0x0b1118);
    this.camera=new THREE.PerspectiveCamera(38,1,0.1,100000); this.camera.position.set(850,-900,550);
    this.renderer=new THREE.WebGLRenderer({antialias:true}); this.renderer.setPixelRatio(Math.min(devicePixelRatio,2)); container.appendChild(this.renderer.domElement);
    this.controls=new OrbitControls(this.camera,this.renderer.domElement); this.controls.enableDamping=true;
    const hemi=new THREE.HemisphereLight(0xffffff,0x223344,2.1),dir=new THREE.DirectionalLight(0xffffff,2.2); dir.position.set(500,-300,900);
    this.scene.add(hemi,dir,new THREE.GridHelper(1800,36,0x334455,0x1d2733));
    this.resize(); new ResizeObserver(()=>this.resize()).observe(container); this.animate();
  }
  resize(){const w=this.container.clientWidth||800,h=this.container.clientHeight||600;this.camera.aspect=w/h;this.camera.updateProjectionMatrix();this.renderer.setSize(w,h,false);}
  animate(){requestAnimationFrame(()=>this.animate());this.controls.update();this.renderer.render(this.scene,this.camera);}
  clear(){for(const m of this.meshes){this.scene.remove(m);m.geometry.dispose();m.material.dispose();}this.meshes=[];}
  async initOcct(){if(!this.occt)this.occt=await occtimportjs({locateFile:p=>p.endsWith(".wasm")?"/vendor/occt-import-js.wasm":p});return this.occt;}
  async loadStep(file){
    this.clear(); const occt=await this.initOcct(),bytes=new Uint8Array(await file.arrayBuffer());
    const result=occt.ReadStepFile(bytes,null); if(!result?.success) throw new Error("OpenCascade could not read STEP");
    for(const [meshIndex,m] of (result.meshes||[]).entries()){
      const g=new THREE.BufferGeometry(),pos=m.attributes.position.array,norm=m.attributes.normal?.array,idx=m.index?.array;
      g.setAttribute("position",new THREE.Float32BufferAttribute(pos,3)); if(norm)g.setAttribute("normal",new THREE.Float32BufferAttribute(norm,3)); else g.computeVertexNormals();
      if(idx)g.setIndex(idx);
      const mat=new THREE.MeshStandardMaterial({color:0x667786,metalness:0.08,roughness:0.58,side:THREE.DoubleSide,vertexColors:false});
      const mesh=new THREE.Mesh(g,mat); mesh.userData={meshIndex,name:m.name||("mesh-"+meshIndex)}; this.scene.add(mesh); this.meshes.push(mesh);
    }
    this.fit(); return {meshCount:this.meshes.length};
  }
  fit(){
    if(!this.meshes.length)return; const box=new THREE.Box3();this.meshes.forEach(m=>box.expandByObject(m));
    const size=box.getSize(new THREE.Vector3()),center=box.getCenter(new THREE.Vector3()),span=Math.max(size.x,size.y,size.z)||1;
    this.controls.target.copy(center); this.camera.position.copy(center.clone().add(new THREE.Vector3(span*1.25,-span*1.4,span*.8))); this.camera.near=span/1000;this.camera.far=span*20;this.camera.updateProjectionMatrix();
  }
  resetMaterial(){for(const m of this.meshes){m.geometry.deleteAttribute("color");m.material.vertexColors=false;m.material.color.set(0x667786);m.material.needsUpdate=true;}}
  applyScalarField(payload){
    const fields=payload?.meshes||[]; let applied=0; const all=fields.flatMap(x=>x.values||[]).filter(Number.isFinite);
    if(!all.length) throw new Error("Result JSON has no numeric mesh scalar values");
    const min=Number.isFinite(payload.min)?payload.min:Math.min(...all),max=Number.isFinite(payload.max)?payload.max:Math.max(...all),den=max-min||1;
    for(const f of fields){
      const mesh=this.meshes.find(m=>m.userData.meshIndex===f.meshIndex); if(!mesh)continue;
      const count=mesh.geometry.getAttribute("position").count;if(f.values.length!==count)continue;
      const colors=[];for(const v of f.values){const c=colorRamp((v-min)/den);colors.push(c.r,c.g,c.b);}
      mesh.geometry.setAttribute("color",new THREE.Float32BufferAttribute(colors,3));mesh.material.vertexColors=true;mesh.material.color.set(0xffffff);mesh.material.needsUpdate=true;applied++;
    }
    return {applied,min,max,field:payload.field||"scalar"};
  }
}
