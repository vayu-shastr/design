import * as THREE from "three";
import {OrbitControls} from "three/addons/controls/OrbitControls.js";
import occtimportjs from "occt-import-js";
import {canonicalMemberId} from "../engines/member-profiles.js";
import {detectWheelCentreDatums} from "../engines/step-datum.js";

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

function percentile(values,q){
  if(!values.length)return 0;
  const sorted=[...values].sort((a,b)=>a-b);
  return sorted[Math.max(0,Math.min(sorted.length-1,Math.round((sorted.length-1)*q)))];
}

function triangleOrdinalsFromBrepFaces(brepFaces,faceIndices){
  const out=[];
  for(const faceIndex of faceIndices||[]){
    const face=brepFaces?.[Number(faceIndex)];
    if(!face||!Number.isInteger(Number(face.first))||!Number.isInteger(Number(face.last)))continue;
    for(let t=Number(face.first);t<=Number(face.last);t++)out.push(t);
  }
  return out;
}

function subsetGeometryByTriangles(geometry,triangleIndices){
  const baseIndex=geometry.index?.array||null;
  const vertexCount=geometry.getAttribute("position")?.count||0;
  const triangleCount=baseIndex?Math.floor(baseIndex.length/3):Math.floor(vertexCount/3);
  const valid=[...new Set((triangleIndices||[]).map(Number).filter(t=>Number.isInteger(t)&&t>=0&&t<triangleCount))];
  if(!valid.length)return null;
  const indices=[];
  for(const triangle of valid){
    if(baseIndex){
      indices.push(Number(baseIndex[triangle*3]),Number(baseIndex[triangle*3+1]),Number(baseIndex[triangle*3+2]));
    }else indices.push(triangle*3,triangle*3+1,triangle*3+2);
  }
  const g=geometry.clone();
  g.setIndex(indices);
  g.computeBoundingBox();g.computeBoundingSphere();
  return g;
}

function stepAssemblyDatum(geometries){
  const box=new THREE.Box3();
  const points=[];
  for(const geometry of geometries){
    const position=geometry.getAttribute("position");
    if(!position)continue;
    box.union(new THREE.Box3().setFromBufferAttribute(position));
    for(let i=0;i<position.count;i++)points.push({
      x:position.getX(i),y:position.getY(i),z:position.getZ(i)
    });
  }
  const span=Math.max(1,box.max.x-box.min.x);
  const band=Math.max(8,span*.045);
  const rear=points.filter(p=>p.x<=box.min.x+band);
  const front=points.filter(p=>p.x>=box.max.x-band);
  return {
    box,
    rear:{x:box.min.x,y:percentile(rear.map(p=>p.y),.5),z:percentile(rear.map(p=>p.z),.12)},
    front:{x:box.max.x,y:percentile(front.map(p=>p.y),.5),z:percentile(front.map(p=>p.z),.12)}
  };
}

function componentClass(name){
  const value=String(name||"").toLowerCase();
  if(/seat[ _-]*post/.test(value))return "SEATPOST";
  if(/fork|blade|crown/.test(value))return "FORK";
  if(/frame|tube|stay|shell/.test(value))return "FRAME";
  return "ASSEMBLY";
}

export class StepViewer{
  constructor(container,{onSelect}={}){
    this.container=container;
    this.meshes=[];
    this.previewMeshes=[];
    this.assemblyMeshes=[];
    this.revisionGhostMeshes=[];
    this.toeMeshes=[];
    this.loftMeshes=[];
    this.frameSurfaceMeshes=[];
    this.frameSurfaceMap=new Map();
    this.frameWireMeshes=[];
    this.mappingHighlightMeshes=[];
    this.activeFrameMember="DOWN_TUBE";
    this.frameWireframeEnabled=false;
    this.stepMeta=null;
    this.referenceMode="GHOST";
    this.occt=null;
    this.onSelect=onSelect||(()=>{});
    this.selected=null;
    this.pointerDown=null;
    this.referenceRoot=new THREE.Group();
    this.previewRoot=new THREE.Group();
    this.assemblyRoot=new THREE.Group();
    this.revisionGhostRoot=new THREE.Group();
    this.toeRoot=new THREE.Group();
    this.loftRoot=new THREE.Group();
    this.frameSurfaceRoot=new THREE.Group();
    this.mappingHighlightRoot=new THREE.Group();
    this.scene=new THREE.Scene();
    this.scene.background=new THREE.Color(0x0b1118);
    this.scene.add(this.referenceRoot,this.previewRoot,this.assemblyRoot,this.revisionGhostRoot,this.toeRoot,this.loftRoot,this.frameSurfaceRoot,this.mappingHighlightRoot);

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
    this.clearMappingHighlight();
    for(const m of this.meshes){
      this.referenceRoot.remove(m);
      m.geometry.dispose();
      m.material.dispose();
    }
    this.meshes=[];
    this.stepMeta=null;
    this.referenceRoot.position.set(0,0,0);
  }

  clearPreview(){
    for(const m of this.previewMeshes){
      this.previewRoot.remove(m);
      m.geometry.dispose();
      m.material.dispose();
    }
    this.previewMeshes=[];
  }

  clearAssembly(){
    for(const m of this.assemblyMeshes){
      this.assemblyRoot.remove(m);
      m.geometry?.dispose?.();
      if(Array.isArray(m.material))m.material.forEach(x=>x.dispose?.());
      else m.material?.dispose?.();
    }
    this.assemblyMeshes=[];
  }

  updateAssembly(assembly,{visible=true,opacity=.72,showServiceEnvelopes=false}={}){
    this.clearAssembly();
    if(!visible||!assembly?.components?.length)return;
    const baseMaterial=(kind)=>new THREE.MeshStandardMaterial({
      color:kind==="service_envelope"?0xffb84d:
        kind==="wheel"?0x17252f:
        kind==="rim"?0x637888:
        kind==="brake"?0x98a7b1:
        kind==="drivetrain"?0x5e6f78:
        kind==="saddle"?0x222d34:
        kind==="cockpit"?0x6d7f89:
        kind==="routing"||kind==="laminate_reinforcement"?0x48bfe8:
        kind==="interface"?0x7b9fb4:0x81939f,
      metalness:kind==="brake"||kind==="drivetrain"?.42:.12,
      roughness:kind==="wheel"?.68:.38,transparent:true,
      opacity:kind==="service_envelope"?.16:kind==="routing"?.5:opacity,
      depthWrite:kind!=="service_envelope"
    });
    for(const item of assembly.components){
      if(item.kind==="service_envelope"&&!showServiceEnvelopes)continue;
      const d=item.dimensions||{},mat=baseMaterial(item.kind);
      let mesh=null;
      if(item.shape==="torus"){
        const g=new THREE.TorusGeometry(Number(d.majorRadiusMm||1),Number(d.tubeRadiusMm||1),12,64);
        g.rotateX(Math.PI/2);mesh=new THREE.Mesh(g,mat);
      }else if(item.shape==="disc"){
        const g=new THREE.CylinderGeometry(Number(d.radiusMm||1),Number(d.radiusMm||1),Number(d.thicknessMm||2),32);
        mesh=new THREE.Mesh(g,mat);
      }else if(item.shape==="cylinder"){
        const g=new THREE.CylinderGeometry(Number(d.radiusMm||1),Number(d.radiusMm||1),Number(d.lengthMm||1),24);
        mesh=new THREE.Mesh(g,mat);
        if(d.axis!=="Y")mesh.rotation.x=Math.PI/2;
      }else if(item.shape==="segment"){
        mesh=cylinderBetween(d.a||item.center,d.b||item.center,Number(d.radiusMm||4),mat);
      }else{
        const g=new THREE.BoxGeometry(Number(d.x||10),Number(d.y||10),Number(d.z||10));
        mesh=new THREE.Mesh(g,mat);
      }
      if(item.shape!=="segment")mesh.position.set(item.center.x,item.center.y,item.center.z);
      mesh.userData={name:item.id,kind:"PARAMETRIC_ASSEMBLY",componentKind:item.kind,meta:item.meta||{}};
      this.assemblyRoot.add(mesh);this.assemblyMeshes.push(mesh);
    }
  }

  clearRevisionGhost(){
    for(const m of this.revisionGhostMeshes){
      this.revisionGhostRoot.remove(m);
      m.geometry?.dispose?.();m.material?.dispose?.();
    }
    this.revisionGhostMeshes=[];
  }

  updateRevisionGhost(preview,{visible=true,opacity=.34}={}){
    this.clearRevisionGhost();
    if(!visible||!preview?.tubes?.length)return;
    const mat=new THREE.MeshStandardMaterial({color:0xf05ad7,metalness:.02,roughness:.55,transparent:true,opacity,depthWrite:false});
    for(const t of preview.tubes){
      const m=cylinderBetween(t.a,t.b,Math.max(3,Number(t.r||6)*.8),mat);
      m.userData={name:"REV_GHOST_"+t.id,kind:"REVISION_GHOST"};
      this.revisionGhostRoot.add(m);this.revisionGhostMeshes.push(m);
    }
  }

  clearToeOverlap(){
    for(const m of this.toeMeshes){
      this.toeRoot.remove(m);
      m.geometry?.dispose?.();m.material?.dispose?.();
    }
    this.toeMeshes=[];
  }

  updateToeOverlap(result,{visible=true}={}){
    this.clearToeOverlap();
    if(!visible||!result?.governing?.toe||!result?.inputs?.frontAxle)return;
    const toe=result.governing.toe,ax=result.inputs.frontAxle;
    const bad=result.status==="OVERLAP";
    const mat=new THREE.MeshStandardMaterial({
      color:bad?0xff4e62:0xffc857,emissive:bad?0x441018:0x382a08,
      metalness:.02,roughness:.38,transparent:true,opacity:.95
    });
    const sphere=new THREE.Mesh(new THREE.SphereGeometry(12,20,12),mat);
    sphere.position.set(toe.x,toe.y,toe.z);
    sphere.userData={name:"TOE_OVERLAP_GOVERNING_POINT",kind:"TOE_OVERLAP",status:result.status,clearanceMm:result.governing.clearanceMm};
    this.toeRoot.add(sphere);this.toeMeshes.push(sphere);
    const lineMat=new THREE.LineBasicMaterial({color:bad?0xff7080:0xffd770,transparent:true,opacity:.9});
    const lineGeom=new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(ax.x,ax.y,ax.z),new THREE.Vector3(toe.x,toe.y,toe.z)]);
    const line=new THREE.Line(lineGeom,lineMat);
    line.userData={name:"TOE_OVERLAP_GOVERNING_VECTOR",kind:"TOE_OVERLAP"};
    this.toeRoot.add(line);this.toeMeshes.push(line);
  }

  clearFrameSurfaces(){
    for(const m of this.frameSurfaceMeshes){
      this.frameSurfaceRoot.remove(m);
      m.geometry?.dispose?.();
      if(Array.isArray(m.material))m.material.forEach(x=>x.dispose?.());
      else m.material?.dispose?.();
    }
    this.frameSurfaceMeshes=[];
    this.frameWireMeshes=[];
    this.frameSurfaceMap.clear();
  }

  updateFrameSurfaces(model,{visible=true,wireframe=false,opacity=.9}={}){
    this.clearFrameSurfaces();
    this.frameWireframeEnabled=Boolean(wireframe);
    if(!visible||!model?.surfaces?.length)return;

    for(const surface of model.surfaces){
      const g=new THREE.BufferGeometry();
      g.setAttribute("position",new THREE.Float32BufferAttribute(surface.vertices,3));
      g.setIndex(surface.indices);
      g.computeVertexNormals();
      g.computeBoundingBox();
      g.computeBoundingSphere();

      const group=canonicalMemberId(surface.memberGroup||surface.id);
      const isControlled=String(surface.authority||"").includes("CONTROLLED");
      const isBlend=surface.role==="JUNCTION_BLEND"||surface.role==="JUNCTION_STRUCTURE";
      const baseColor=isControlled?0x24bce8:(isBlend?0x245870:0x2c7698);
      const mat=new THREE.MeshPhysicalMaterial({
        color:baseColor,
        metalness:.02,
        roughness:.34,
        clearcoat:.35,
        clearcoatRoughness:.48,
        transparent:true,
        opacity,
        side:THREE.DoubleSide,
        depthWrite:true
      });
      const mesh=new THREE.Mesh(g,mat);
      mesh.userData={
        name:surface.id,
        memberGroup:group,
        role:surface.role||"MEMBER_SURFACE",
        relatedMembers:(surface.relatedMembers||[]).map(canonicalMemberId),
        kind:"VAEA_FRAME_SURFACE",
        authority:surface.authority,
        surfaceAreaMm2:surface.surfaceAreaMm2,
        baseColor
      };
      this.frameSurfaceRoot.add(mesh);
      this.frameSurfaceMeshes.push(mesh);
      if(!this.frameSurfaceMap.has(group))this.frameSurfaceMap.set(group,[]);
      this.frameSurfaceMap.get(group).push(mesh);

      const wg=new THREE.WireframeGeometry(g);
      const wm=new THREE.LineBasicMaterial({color:0x9ceaff,transparent:true,opacity:.3});
      const lines=new THREE.LineSegments(wg,wm);
      lines.visible=false;
      lines.userData={
        name:surface.id+"_WIREFRAME",
        memberGroup:group,
        guideFor:group,
        role:surface.role||"MEMBER_SURFACE",
        kind:"VAEA_FRAME_SURFACE_GUIDE"
      };
      this.frameSurfaceRoot.add(lines);
      this.frameSurfaceMeshes.push(lines);
      this.frameWireMeshes.push(lines);
    }
    this.highlightFrameMember(this.activeFrameMember,{notify:false});
  }

  highlightFrameMember(id,{notify=true}={}){
    const group=canonicalMemberId(id);
    this.activeFrameMember=group;
    const hasStep=this.meshes.length>0&&this.referenceMode==="PRIMARY";
    let primary=null;
    for(const object of this.frameSurfaceMeshes){
      if(object.isLineSegments){
        object.visible=this.frameWireframeEnabled&&object.userData.guideFor===group&&object.userData.role==="MEMBER_SURFACE";
        continue;
      }
      const selected=object.userData.memberGroup===group;
      const related=object.userData.relatedMembers?.includes(group);
      if(selected&&!primary)primary=object;
      object.material.opacity=selected?.98:related?(hasStep?.24:.86):(hasStep?.07:.74);
      object.material.transparent=object.material.opacity<1;
      object.material.depthWrite=!hasStep||selected||related;
      object.material.color.setHex(selected?0x35d4ff:object.userData.baseColor);
      object.material.emissive.setHex(selected?0x0d3444:0x000000);
      object.material.needsUpdate=true;
    }
    if(notify&&primary){
      this.selected=primary;
      this.onSelect({
        name:primary.userData.name,
        memberGroup:group,
        kind:primary.userData.kind,
        meshIndex:null,
        datumKey:null
      });
    }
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
    if(!this.occt)this.occt=await occtimportjs({locateFile:p=>p.endsWith(".wasm")?(import.meta.env?.BASE_URL||"/")+"vendor/occt-import-js.wasm":p});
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

  async loadStepUrl(url,options={}){
    const response=await fetch(url);
    if(!response.ok)throw new Error("STEP asset unavailable: "+response.status);
    const blob=await response.blob();
    const file=new File([blob],url.split("/").at(-1)||"frameset.step",{type:"model/step"});
    return this.loadStep(file,options);
  }

  async loadStep(file,{wheelRadius=346,preview=null}={}){
    this.clearReference();
    const occt=await this.initOcct();
    const bytes=new Uint8Array(await file.arrayBuffer());
    const digest=await crypto.subtle.digest("SHA-256",bytes);
    const geometryFingerprint=Array.from(new Uint8Array(digest),b=>b.toString(16).padStart(2,"0")).join("");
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
    if(!raw.length)throw new Error("STEP contains no tessellated bodies");
    const axisMap=this.determineAxisMap(raw.map(x=>x.g));
    for(const item of raw)this.remapToVedmAxes(item.g,axisMap);
    const datum=stepAssemblyDatum(raw.map(x=>x.g));
    const wheelDatum=detectWheelCentreDatums(raw.map(x=>{
      x.g.computeBoundingBox();
      const b=x.g.boundingBox;
      return {min:{x:b.min.x,y:b.min.y,z:b.min.z},max:{x:b.max.x,y:b.max.y,z:b.max.z}};
    }));
    const targetRear=preview?.nodes?.rear||{x:0,y:0,z:wheelRadius};
    const sourceRear=wheelDatum.status==="DETECTED"?wheelDatum.rear:datum.rear;
    const sourceFront=wheelDatum.status==="DETECTED"?wheelDatum.front:datum.front;
    const targetFront=preview?.nodes?.front||{x:sourceFront.x-sourceRear.x,y:0,z:wheelRadius};
    const dxRear=targetRear.x-sourceRear.x,dxFront=targetFront.x-sourceFront.x;
    const dzRear=targetRear.z-sourceRear.z,dzFront=targetFront.z-sourceFront.z;
    const sourceAxleY=(sourceRear.y+sourceFront.y)/2;
    const targetAxleY=(targetRear.y+targetFront.y)/2;
    this.referenceRoot.position.set(
      (dxRear+dxFront)/2,
      targetAxleY-sourceAxleY,
      (dzRear+dzFront)/2
    );

    const componentClasses=new Set();
    for(const {m,meshIndex,g} of raw){
      const component=componentClass(m.name);
      componentClasses.add(component);
      const mat=new THREE.MeshPhysicalMaterial({
        color:0x667887,
        metalness:.08,
        roughness:.42,
        clearcoat:.25,
        clearcoatRoughness:.55,
        side:THREE.DoubleSide,
        transparent:true,
        opacity:.92,
        vertexColors:false
      });
      const mesh=new THREE.Mesh(g,mat);
      mesh.userData={
        meshIndex,
        name:m.name||("STEP mesh "+meshIndex),
        component,
        sourceFile:file.name,
        kind:"STEP_REFERENCE",
        brepFaces:Array.isArray(m.brep_faces)?m.brep_faces.map(face=>({first:Number(face.first),last:Number(face.last)})):[]
      };
      this.referenceRoot.add(mesh);
      this.meshes.push(mesh);
    }

    const sizeMatch=file.name.match(/(?:^|[_-])(XS|S|M|L|XL)(?:[_-]|\.)/i);
    this.stepMeta={
      fileName:file.name,
      geometryFingerprint,
      size:sizeMatch?.[1]?.toUpperCase()||null,
      componentClasses:[...componentClasses],
      axisMap,
      sourceWheelDatums:wheelDatum.status==="DETECTED"?{
        rear:{...wheelDatum.rear},front:{...wheelDatum.front},wheelbaseMm:wheelDatum.wheelbaseMm
      }:null,
      alignment:{
        mode:preview&&wheelDatum.status==="DETECTED"?"WHEEL_CENTRE_TO_LIVE_PREVIEW":preview?"AXLE_DATUM_TO_LIVE_PREVIEW":"AXLE_DATUM",
        translation:this.referenceRoot.position.toArray()
      }
    };
    this.setReferenceMode("GHOST");
    this.highlightFrameMember(this.activeFrameMember,{notify:false});
    this.setView("SIDE");
    return {
      meshCount:this.meshes.length,
      fileName:file.name,
      geometryFingerprint,
      size:this.stepMeta.size,
      componentClasses:this.stepMeta.componentClasses,
      axisConvention:"X fore/aft · Y transverse · Z up",
      axisMap,
      alignment:this.stepMeta.alignment
    };
  }

  clearMappingHighlight(){
    for(const m of this.mappingHighlightMeshes){
      this.mappingHighlightRoot.remove(m);
      m.geometry?.dispose?.();m.material?.dispose?.();
    }
    this.mappingHighlightMeshes=[];
  }

  highlightStepTargets(targets,{label="VERIFIED CAD PATCH",color=0xffc857,opacity=.94}={}){
    this.clearMappingHighlight();
    const applied=[];
    for(const target of targets||[]){
      const source=this.meshes.find(m=>m.userData.meshIndex===Number(target.meshIndex));
      if(!source)continue;
      const fromFaces=triangleOrdinalsFromBrepFaces(source.userData.brepFaces,target.brepFaceIndices||[]);
      const triangles=[...new Set([...(target.triangleIndices||[]).map(Number),...fromFaces])];
      const geometry=subsetGeometryByTriangles(source.geometry,triangles);
      if(!geometry)continue;
      const material=new THREE.MeshPhysicalMaterial({
        color,emissive:0x4b3000,emissiveIntensity:.45,metalness:.02,roughness:.25,
        transparent:true,opacity,side:THREE.DoubleSide,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-2
      });
      const mesh=new THREE.Mesh(geometry,material);
      mesh.userData={name:label,kind:"VERIFIED_CAD_PATCH_HIGHLIGHT",meshIndex:Number(target.meshIndex),triangleIndices:triangles};
      mesh.position.copy(source.position);mesh.quaternion.copy(source.quaternion);mesh.scale.copy(source.scale);
      this.mappingHighlightRoot.add(mesh);this.mappingHighlightMeshes.push(mesh);
      applied.push({meshIndex:Number(target.meshIndex),triangleCount:triangles.length});
    }
    return {applied:applied.length,targets:applied};
  }

  highlightFeaElementTargets(targets,{label="VERIFIED FEA ELEMENTS",color=0xff5f6d,opacity=.96}={}){
    this.clearMappingHighlight();
    const byMesh=new Map();
    for(const target of targets||[]){
      const meshIndex=Number(target.meshIndex);
      if(!byMesh.has(meshIndex))byMesh.set(meshIndex,{triangles:[],elementIds:[]});
      const row=byMesh.get(meshIndex);
      row.triangles.push(...(target.triangleIndices||[]).map(Number));
      row.elementIds.push(String(target.elementId||""));
    }
    const applied=[];
    for(const [meshIndex,row] of byMesh){
      const source=this.meshes.find(m=>m.userData.meshIndex===meshIndex);if(!source)continue;
      const triangles=[...new Set(row.triangles)];
      const geometry=subsetGeometryByTriangles(source.geometry,triangles);if(!geometry)continue;
      const material=new THREE.MeshPhysicalMaterial({
        color,emissive:0x4a0d14,emissiveIntensity:.5,metalness:.01,roughness:.22,
        transparent:true,opacity,side:THREE.DoubleSide,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-3
      });
      const mesh=new THREE.Mesh(geometry,material);
      mesh.userData={name:label,kind:"VERIFIED_FEA_ELEMENT_HIGHLIGHT",meshIndex,elementIds:row.elementIds,triangleIndices:triangles};
      mesh.position.copy(source.position);mesh.quaternion.copy(source.quaternion);mesh.scale.copy(source.scale);
      this.mappingHighlightRoot.add(mesh);this.mappingHighlightMeshes.push(mesh);
      applied.push({meshIndex,triangleCount:triangles.length,elementIds:row.elementIds});
    }
    return {applied:applied.length,targets:applied};
  }

  getReferenceTopology(){
    return this.meshes.map(mesh=>({
      meshIndex:mesh.userData.meshIndex,
      name:mesh.userData.name,
      component:mesh.userData.component,
      triangleCount:Math.floor((mesh.geometry.index?.count||mesh.geometry.getAttribute("position")?.count||0)/3),
      brepFaceCount:mesh.userData.brepFaces?.length||0,
      brepFaces:(mesh.userData.brepFaces||[]).map((face,index)=>({index,first:face.first,last:face.last}))
    }));
  }

  setReferenceOpacity(value){
    for(const m of this.meshes){
      m.material.opacity=value;
      m.material.transparent=value<1;
      m.material.depthWrite=value>.35;
      m.material.needsUpdate=true;
    }
  }

  setReferenceMode(mode="GHOST"){
    this.referenceMode=mode==="PRIMARY"?"PRIMARY":"GHOST";
    for(const m of this.meshes){
      if(this.referenceMode==="PRIMARY"){
        m.visible=true;
        m.material.opacity=.88;
        m.material.transparent=true;
        m.material.depthWrite=true;
      }else{
        const cls=m.userData.component;
        const structural=cls==="FRAME"||cls==="FORK"||cls==="SEATPOST";
        m.visible=structural;
        m.material.opacity=structural?.055:0;
        m.material.transparent=true;
        m.material.depthWrite=false;
      }
      m.material.needsUpdate=true;
    }
    this.highlightFrameMember(this.activeFrameMember,{notify:false});
  }

  updatePreview(preview,{dirty=true,tyreHeight=35,tyreWidth=35,showSkeleton=false,showDatums=false}={}){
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

    if(showDatums){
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

    if(this.stepMeta&&this.referenceMode==="PRIMARY"){
      this.setReferenceOpacity(dirty?.58:.9);
    }
  }

  pick(e){
    const rect=this.renderer.domElement.getBoundingClientRect();
    this.mouse.x=((e.clientX-rect.left)/rect.width)*2-1;
    this.mouse.y=-((e.clientY-rect.top)/rect.height)*2+1;
    this.raycaster.setFromCamera(this.mouse,this.camera);
    const hits=this.raycaster.intersectObjects([...this.frameSurfaceMeshes,...this.loftMeshes,...this.assemblyMeshes,...this.revisionGhostMeshes,...this.toeMeshes,...this.previewMeshes,...this.meshes],false);
    if(!hits.length)return;
    this.select(hits[0].object,hits[0]);
  }

  select(obj,hit=null){
    if(this.selected?.material?.emissive)this.selected.material.emissive.setHex(this.selected.userData._oldEmissive||0x000000);
    this.selected=obj;
    if(obj.material?.emissive){
      obj.userData._oldEmissive=obj.material.emissive.getHex();
      obj.material.emissive.setHex(0x16445d);
    }
    const triangleIndex=Number.isInteger(hit?.faceIndex)?Number(hit.faceIndex):null;
    const brepFaceIndex=triangleIndex==null?null:(obj.userData.brepFaces||[]).findIndex(face=>triangleIndex>=Number(face.first)&&triangleIndex<=Number(face.last));
    this.onSelect({
      name:obj.userData.name||"unnamed",
      memberGroup:obj.userData.memberGroup??null,
      kind:obj.userData.kind||"mesh",
      meshIndex:obj.userData.meshIndex??null,
      triangleIndex,
      brepFaceIndex:brepFaceIndex>=0?brepFaceIndex:null,
      datumKey:obj.userData.datumKey??null
    });
  }

  sceneBox(){
    const referenceObjects=this.referenceMode==="PRIMARY"?this.meshes:[];
    const objects=[...referenceObjects,...this.previewMeshes,...this.assemblyMeshes,...this.revisionGhostMeshes,...this.toeMeshes,...this.loftMeshes,...this.frameSurfaceMeshes,...this.mappingHighlightMeshes];
    return objects.length?finiteBox(objects):new THREE.Box3(new THREE.Vector3(-500,-100,0),new THREE.Vector3(500,100,700));
  }

  setView(name){
    const box=this.sceneBox(),center=box.getCenter(new THREE.Vector3()),size=box.getSize(new THREE.Vector3());
    const span=Math.max(size.x,size.y,size.z,600);
    const vFov=THREE.MathUtils.degToRad(this.camera.fov);
    const hFov=2*Math.atan(Math.tan(vFov/2)*Math.max(this.camera.aspect,.25));
    const fitDistance=(width,height,margin=1.08)=>Math.max(
      (Math.max(height,1)/2)/Math.tan(vFov/2),
      (Math.max(width,1)/2)/Math.tan(hFov/2)
    )*margin;
    this.controls.target.copy(center);
    this.camera.up.set(0,0,1);

    if(name==="SIDE"){
      const d=fitDistance(size.x,size.z,1.06);
      this.camera.position.set(center.x,center.y-d,center.z);
    }else if(name==="TOP"){
      const d=fitDistance(size.x,size.y,1.08);
      this.camera.position.set(center.x,center.y,center.z+d);
      this.camera.up.set(0,1,0);
    }else if(name==="FRONT"){
      const d=fitDistance(size.y,size.z,1.10);
      this.camera.position.set(center.x+d,center.y,center.z);
    }else{
      const d=fitDistance(Math.hypot(size.x,size.y),size.z,1.18);
      this.camera.position.set(center.x+d*.62,center.y-d*.72,center.z+d*.48);
    }
    const distance=this.camera.position.distanceTo(center);
    this.camera.near=Math.max(.1,distance/5000);
    this.camera.far=Math.max(span*20,distance*10);
    this.camera.updateProjectionMatrix();
    this.controls.update();
  }

  fit(){this.setView("ISO");}

  setResultMode(active){
    const on=Boolean(active);
    this.previewRoot.visible=!on;
    this.assemblyRoot.visible=!on;
    this.revisionGhostRoot.visible=!on;
    this.toeRoot.visible=!on;
    this.loftRoot.visible=!on;
    this.frameSurfaceRoot.visible=!on;
    this.mappingHighlightRoot.visible=true;
    this.referenceRoot.visible=true;
    if(on)this.setReferenceMode("PRIMARY");
  }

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
    const min=Number.isFinite(payload.min)?payload.min:all.reduce((a,b)=>Math.min(a,b),Infinity);
    const max=Number.isFinite(payload.max)?payload.max:all.reduce((a,b)=>Math.max(a,b),-Infinity),den=max-min||1;
    if(max<min||fields.some(f=>{
      const mesh=this.meshes.find(m=>m.userData.meshIndex===f.meshIndex);
      return !mesh||!Array.isArray(f.values)||f.values.length!==mesh.geometry.getAttribute("position").count||f.values.some(v=>!Number.isFinite(v));
    }))throw new Error("Scalar field does not match the loaded STEP meshes");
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
      mesh.material.opacity=.98;
      mesh.material.transparent=false;
      mesh.material.depthWrite=true;
      mesh.material.needsUpdate=true;
      applied++;
    }
    return {applied,min,max,field:payload.field||"scalar"};
  }
}
