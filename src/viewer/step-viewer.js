import * as THREE from "three";
import {OrbitControls} from "three/addons/controls/OrbitControls.js";
import occtimportjs from "occt-import-js";

function colorRamp(t){
  t=Math.max(0,Math.min(1,t));
  const stops=[[0,0.1,0.35,1],[0.25,0,0.8,1],[0.5,0.1,0.9,0.2],[0.75,1,0.75,0],[1,1,0.1,0]];
  for(let i=0;i<stops.length-1;i++){
    const a=stops[i],b=stops[i+1];
    if(t>=a[0]&&t<=b[0]){
      const q=(t-a[0])/(b[0]-a[0]);
      return new THREE.Color(a[1]+(b[1]-a[1])*q,a[2]+(b[2]-a[2])*q,a[3]+(b[3]-a[3])*q);
    }
  }
  return new THREE.Color(1,0,0);
}

function cylinderBetween(a,b,r,material){
  const A=new THREE.Vector3(a.x,a.y,a.z),B=new THREE.Vector3(b.x,b.y,b.z);
  const d=B.clone().sub(A),len=d.length();
  const g=new THREE.CylinderGeometry(r,r,len,18,1,false);
  const m=new THREE.Mesh(g,material.clone());
  m.position.copy(A.clone().add(B).multiplyScalar(.5));
  m.quaternion.setFromUnitVectors(new THREE.Vector3(0,1,0),d.clone().normalize());
  return m;
}

function finiteBox(objects){
  const box=new THREE.Box3();
  for(const o of objects) box.expandByObject(o);
  return box;
}

export class StepViewer{
  constructor(container,{onSelect}={}){
    this.container=container;
    this.meshes=[];
    this.previewMeshes=[];
    this.loftMeshes=[];
    this.frameSurfaceMeshes=[];
    this.frameSurfaceMap=new Map();
    this.occt=null;
    this.onSelect=onSelect||(()=>{});
    this.selected=null;
    this.pointerDown=null;
    this.referenceRoot=new THREE.Group();
    this.previewRoot=new THREE.Group();
    this.loftRoot=new THREE.Group();
    this.frameSurfaceRoot=new THREE.Group();
    this.scene=new THREE.Scene();
    this.scene.background=new THREE.Color(0x0b1118);
    this.scene.add(this.referenceRoot,this.previewRoot,this.loftRoot,this.frameSurfaceRoot);

    this.camera=new THREE.PerspectiveCamera(38,1,0.1,100000);
    this.camera.up.set(0,0,1);
    this.renderer=new THREE.WebGLRenderer({antialias:true});
    this.renderer.setPixelRatio(Math.min(devicePixelRatio,2));
    container.appendChild(this.renderer.domElement);

    this.controls=new OrbitControls(this.camera,this.renderer.domElement);
    this.controls.enableDamping=true;
    this.controls.screenSpacePanning=true;

    const hemi=new THREE.HemisphereLight(0xffffff,0x223344,2.1);
    const dir=new THREE.DirectionalLight(0xffffff,2.2);
    dir.position.set(500,-300,900);
    this.scene.add(hemi,dir);

    const grid=new THREE.GridHelper(1800,36,0x334455,0x1d2733);
    grid.rotation.x=Math.PI/2;
    grid.position.z=0;
    this.scene.add(grid);

    const axes=new THREE.AxesHelper(150);
    this.scene.add(axes);

    this.raycaster=new THREE.Raycaster();
    this.mouse=new THREE.Vector2();
    this.renderer.domElement.addEventListener("pointerdown",e=>{this.pointerDown={x:e.clientX,y:e.clientY};});
    this.renderer.domElement.addEventListener("pointerup",e=>{
      if(!this.pointerDown)return;
      const moved=Math.hypot(e.clientX-this.pointerDown.x,e.clientY-this.pointerDown.y);
      this.pointerDown=null;
      if(moved<5)this.pick(e);
    });

    this.resize();
    new ResizeObserver(()=>this.resize()).observe(container);
    this.animate();
  }

  resize(){
    const w=this.container.clientWidth||800,h=this.container.clientHeight||600;
    this.camera.aspect=w/h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w,h,false);
  }

  animate(){
    requestAnimationFrame(()=>this.animate());
    this.controls.update();
    this.renderer.render(this.scene,this.camera);
  }

  clearReference(){
    for(const m of this.meshes){
      this.referenceRoot.remove(m);
      m.geometry.dispose();
      m.material.dispose();
    }
    this.meshes=[];
  }

  clearPreview(){
    for(const m of this.previewMeshes){
      this.previewRoot.remove(m);
      m.geometry.dispose();
      m.material.dispose();
    }
    this.previewMeshes=[];
  }

  clearFrameSurfaces(){
    for(const m of this.frameSurfaceMeshes){
      this.frameSurfaceRoot.remove(m);
      m.geometry?.dispose?.();
      if(Array.isArray(m.material))m.material.forEach(x=>x.dispose?.());
      else m.material?.dispose?.();
    }
    this.frameSurfaceMeshes=[];
    this.frameSurfaceMap.clear();
  }

  updateFrameSurfaces(model,{visible=true,wireframe=false,opacity=.9}={}){
    this.clearFrameSurfaces();
    if(!visible||!model?.surfaces?.length)return;

    for(const surface of model.surfaces){
      const g=new THREE.BufferGeometry();
      g.setAttribute("position",new THREE.Float32BufferAttribute(surface.vertices,3));
      g.setIndex(surface.indices);
      g.computeVertexNormals();
      g.computeBoundingBox();
      g.computeBoundingSphere();

      const isControlled=String(surface.authority||"").includes("CONTROLLED");
      const isFork=surface.id.startsWith("FORK_");
      const baseColor=isControlled?0x27b8ea:(isFork?0x6b8fa5:0x2f789f);
      const mat=new THREE.MeshStandardMaterial({
        color:baseColor,
        metalness:.06,
        roughness:.3,
        transparent:true,
        opacity,
        side:THREE.DoubleSide,
        depthWrite:true
      });
      const mesh=new THREE.Mesh(g,mat);
      mesh.userData={
        name:surface.id,
        kind:"VAEA_FRAME_SURFACE",
        authority:surface.authority,
        surfaceAreaMm2:surface.surfaceAreaMm2
      };
      this.frameSurfaceRoot.add(mesh);
      this.frameSurfaceMeshes.push(mesh);
      this.frameSurfaceMap.set(surface.id,mesh);

      if(wireframe){
        const wg=new THREE.WireframeGeometry(g);
        const wm=new THREE.LineBasicMaterial({color:0x7dd7f5,transparent:true,opacity:.12});
        const lines=new THREE.LineSegments(wg,wm);
        lines.userData={name:surface.id+"_WIREFRAME",kind:"VAEA_FRAME_SURFACE_GUIDE"};
        this.frameSurfaceRoot.add(lines);
        this.frameSurfaceMeshes.push(lines);
      }
    }
  }

  highlightFrameMember(id){
    const mesh=this.frameSurfaceMap.get(id);
    if(mesh)this.select(mesh);
  }

  clearLoft(){
    for(const m of this.loftMeshes){
      this.loftRoot.remove(m);
      m.geometry?.dispose?.();
      if(Array.isArray(m.material))m.material.forEach(x=>x.dispose?.());
      else m.material?.dispose?.();
    }
    this.loftMeshes=[];
  }

  updateLoft(loft,{visible=true,wireframe=true,opacity=.46}={}){
    this.clearLoft();
    if(!visible||!loft?.vertices?.length||!loft?.indices?.length)return;
    const g=new THREE.BufferGeometry();
    g.setAttribute("position",new THREE.Float32BufferAttribute(loft.vertices,3));
    g.setIndex(loft.indices);
    g.computeVertexNormals();
    g.computeBoundingBox();
    g.computeBoundingSphere();

    const mat=new THREE.MeshStandardMaterial({
      color:0x21b7e8,
      metalness:.04,
      roughness:.38,
      transparent:true,
      opacity,
      side:THREE.DoubleSide,
      depthWrite:true
    });
    const surface=new THREE.Mesh(g,mat);
    surface.userData={
      name:"VAEA_MULTI_STATION_LOFT",
      kind:"DEVELOPMENT_LOFT",
      continuity:loft.continuity,
      authorityMatch:loft.authorityMatch
    };
    this.loftRoot.add(surface);
    this.loftMeshes.push(surface);

    if(wireframe){
      const wg=new THREE.WireframeGeometry(g);
      const wm=new THREE.LineBasicMaterial({color:0x82dbf4,transparent:true,opacity:.22});
      const lines=new THREE.LineSegments(wg,wm);
      lines.userData={name:"VAEA_LOFT_WIREFRAME",kind:"DEVELOPMENT_LOFT_GUIDE"};
      this.loftRoot.add(lines);
      this.loftMeshes.push(lines);
    }
  }

  async initOcct(){
    if(!this.occt)this.occt=await occtimportjs({locateFile:p=>p.endsWith(".wasm")?"/vendor/occt-import-js.wasm":p});
    return this.occt;
  }

  determineAxisMap(geometries){
    const box=new THREE.Box3();
    for(const g of geometries){
      const p=g.getAttribute("position");
      if(p)box.union(new THREE.Box3().setFromBufferAttribute(p));
    }
    const span=box.getSize(new THREE.Vector3());
    const spans=[span.x,span.y,span.z];
    const xIdx=spans.indexOf(Math.max(...spans));
    const yIdx=spans.indexOf(Math.min(...spans));
    const zIdx=[0,1,2].find(i=>i!==xIdx&&i!==yIdx);
    return {xIdx,yIdx,zIdx,rawSpan:spans};
  }

  remapToVedmAxes(geometry,{xIdx,yIdx,zIdx}){
    const p=geometry.getAttribute("position");
    if(!p)return;
    const src=[...p.array];
    for(let i=0;i<p.count;i++){
      const v=[src[i*3],src[i*3+1],src[i*3+2]];
      p.setXYZ(i,v[xIdx],v[yIdx],v[zIdx]);
    }
    p.needsUpdate=true;
    const n=geometry.getAttribute("normal");
    if(n){
      const ns=[...n.array];
      for(let i=0;i<n.count;i++){
        const v=[ns[i*3],ns[i*3+1],ns[i*3+2]];
        n.setXYZ(i,v[xIdx],v[yIdx],v[zIdx]);
      }
      n.needsUpdate=true;
    }else geometry.computeVertexNormals();
    geometry.computeBoundingBox();
    geometry.computeBoundingSphere();
  }

  async loadStep(file,{wheelRadius=346}={}){
    this.clearReference();
    const occt=await this.initOcct();
    const bytes=new Uint8Array(await file.arrayBuffer());
    const result=occt.ReadStepFile(bytes,null);
    if(!result?.success)throw new Error("OpenCascade could not read STEP");

    const raw=(result.meshes||[]).map((m,meshIndex)=>{
      const g=new THREE.BufferGeometry();
      const pos=m.attributes.position.array,norm=m.attributes.normal?.array,idx=m.index?.array;
      g.setAttribute("position",new THREE.Float32BufferAttribute(pos,3));
      if(norm)g.setAttribute("normal",new THREE.Float32BufferAttribute(norm,3));
      if(idx)g.setIndex(idx);
      return {m,meshIndex,g};
    });
    const axisMap=this.determineAxisMap(raw.map(x=>x.g));

    for(const {m,meshIndex,g} of raw){
      this.remapToVedmAxes(g,axisMap);
      const mat=new THREE.MeshStandardMaterial({
        color:0x738291,metalness:.06,roughness:.62,side:THREE.DoubleSide,
        transparent:true,opacity:.68,vertexColors:false
      });
      const mesh=new THREE.Mesh(g,mat);
      mesh.userData={meshIndex,name:m.name||("STEP mesh "+meshIndex),kind:"STEP_REFERENCE"};
      this.referenceRoot.add(mesh);
      this.meshes.push(mesh);
    }

    const box=finiteBox(this.meshes);
    const min=box.min.clone();
    this.referenceRoot.position.set(-min.x-wheelRadius,-(box.min.y+box.max.y)/2,-min.z);
    this.setReferenceOpacity(.68);
    this.setView("SIDE");
    return {meshCount:this.meshes.length,axisConvention:"X fore/aft · Y transverse · Z up",axisMap};
  }

  setReferenceOpacity(value){
    for(const m of this.meshes){m.material.opacity=value;m.material.transparent=value<1;m.material.needsUpdate=true;}
  }

  updatePreview(preview,{dirty=true,tyreHeight=35,tyreWidth=35,showSkeleton=false}={}){
    this.clearPreview();
    const cyan=new THREE.MeshStandardMaterial({color:0x35c8ff,metalness:.04,roughness:.5,transparent:true,opacity:showSkeleton?.68:.28});
    const accent=new THREE.MeshStandardMaterial({color:0xffc857,metalness:.05,roughness:.45,transparent:true,opacity:.9});

    if(showSkeleton){
      for(const t of preview.tubes){
        const m=cylinderBetween(t.a,t.b,t.r,cyan);
        m.userData={name:t.id,kind:"LIVE_PREVIEW"};
        this.previewRoot.add(m);
        this.previewMeshes.push(m);
      }
    }

    const tyreR=Math.max(4,Math.min(Number(tyreHeight)||35,Number(tyreWidth)||35)/2);
    const major=Math.max(20,preview.wheelRadius-tyreR);
    for(const [id,node] of [["REAR_TYRE",preview.nodes.rear],["FRONT_TYRE",preview.nodes.front]]){
      const g=new THREE.TorusGeometry(major,tyreR,14,72);
      g.rotateX(Math.PI/2);
      const m=new THREE.Mesh(g,cyan.clone());
      m.position.set(node.x,node.y,node.z);
      m.userData={name:id,kind:"LIVE_PREVIEW"};
      this.previewRoot.add(m);
      this.previewMeshes.push(m);
    }

    const datumMat=new THREE.MeshStandardMaterial({color:0xffc857,metalness:.08,roughness:.35,transparent:true,opacity:.95});
    for(const key of ["rear","front","bb","seatTop","headTop","headBottom","seatstayAttach","forkMid"]){
      const node=preview.nodes[key];
      if(!node)continue;
      const g=new THREE.SphereGeometry(key==="seatstayAttach"?8:6,16,10);
      const m=new THREE.Mesh(g,datumMat.clone());
      m.position.set(node.x,node.y,node.z);
      m.userData={name:"DATUM_"+key.toUpperCase(),kind:"DATUM_POINT",datumKey:key};
      this.previewRoot.add(m);
      this.previewMeshes.push(m);
    }

    const crank=cylinderBetween(preview.nodes.bb,preview.nodes.crankEnd,5,accent);
    crank.userData={name:"CRANK",kind:"LIVE_PREVIEW"};
    this.previewRoot.add(crank);
    this.previewMeshes.push(crank);

    if(showSkeleton){
      const j=new THREE.Mesh(new THREE.SphereGeometry(24,20,12),accent.clone());
      j.position.set(preview.nodes.junction.x,preview.nodes.junction.y,preview.nodes.junction.z);
      j.userData={name:"DT_HT_JUNCTION",kind:"LIVE_PREVIEW"};
      this.previewRoot.add(j);
      this.previewMeshes.push(j);
    }

    this.setReferenceOpacity(dirty?.24:.55);
  }

  pick(e){
    const rect=this.renderer.domElement.getBoundingClientRect();
    this.mouse.x=((e.clientX-rect.left)/rect.width)*2-1;
    this.mouse.y=-((e.clientY-rect.top)/rect.height)*2+1;
    this.raycaster.setFromCamera(this.mouse,this.camera);
    const hits=this.raycaster.intersectObjects([...this.frameSurfaceMeshes,...this.loftMeshes,...this.previewMeshes,...this.meshes],false);
    if(!hits.length)return;
    this.select(hits[0].object);
  }

  select(obj){
    if(this.selected?.material?.emissive)this.selected.material.emissive.setHex(this.selected.userData._oldEmissive||0x000000);
    this.selected=obj;
    if(obj.material?.emissive){
      obj.userData._oldEmissive=obj.material.emissive.getHex();
      obj.material.emissive.setHex(0x16445d);
    }
    this.onSelect({
      name:obj.userData.name||"unnamed",
      kind:obj.userData.kind||"mesh",
      meshIndex:obj.userData.meshIndex??null,
      datumKey:obj.userData.datumKey??null
    });
  }

  sceneBox(){
    const objects=[...this.meshes,...this.previewMeshes,...this.loftMeshes,...this.frameSurfaceMeshes];
    return objects.length?finiteBox(objects):new THREE.Box3(new THREE.Vector3(-500,-100,0),new THREE.Vector3(500,100,700));
  }

  setView(name){
    const box=this.sceneBox(),center=box.getCenter(new THREE.Vector3()),size=box.getSize(new THREE.Vector3());
    const span=Math.max(size.x,size.y,size.z,600);
    this.controls.target.copy(center);
    this.camera.up.set(0,0,1);
    if(name==="SIDE")this.camera.position.set(center.x,center.y-span*1.58,center.z);
    else if(name==="TOP"){this.camera.position.set(center.x,center.y,center.z+span*1.72);this.camera.up.set(0,1,0);}
    else if(name==="FRONT")this.camera.position.set(center.x+span*1.72,center.y,center.z);
    else this.camera.position.set(center.x+span*.95,center.y-span*1.05,center.z+span*.72);
    this.camera.near=Math.max(.1,span/5000);
    this.camera.far=span*20;
    this.camera.updateProjectionMatrix();
    this.controls.update();
  }

  fit(){this.setView("ISO");}

  resetMaterial(){
    for(const m of this.meshes){
      m.geometry.deleteAttribute("color");
      m.material.vertexColors=false;
      m.material.color.set(0x738291);
      m.material.needsUpdate=true;
    }
  }

  applyScalarField(payload){
    const fields=payload?.meshes||[];
    let applied=0;
    const all=fields.flatMap(x=>x.values||[]).filter(Number.isFinite);
    if(!all.length)throw new Error("Result JSON has no numeric mesh scalar values");
    const min=Number.isFinite(payload.min)?payload.min:Math.min(...all);
    const max=Number.isFinite(payload.max)?payload.max:Math.max(...all),den=max-min||1;
    for(const f of fields){
      const mesh=this.meshes.find(m=>m.userData.meshIndex===f.meshIndex);
      if(!mesh)continue;
      const count=mesh.geometry.getAttribute("position").count;
      if(f.values.length!==count)continue;
      const colors=[];
      for(const v of f.values){const c=colorRamp((v-min)/den);colors.push(c.r,c.g,c.b);}
      mesh.geometry.setAttribute("color",new THREE.Float32BufferAttribute(colors,3));
      mesh.material.vertexColors=true;
      mesh.material.color.set(0xffffff);
      mesh.material.opacity=.9;
      mesh.material.needsUpdate=true;
      applied++;
    }
    return {applied,min,max,field:payload.field||"scalar"};
  }
}
