import fs from "node:fs";
import path from "node:path";
import occtFactory from "occt-import-js";

const file=process.argv[2];
if(!file){console.error("Usage: npm run verify:step -- <file.step>");process.exit(2);}
if(!fs.existsSync(file)){console.error("STEP file not found:",file);process.exit(2);}
const ext=path.extname(file).toLowerCase();
if(![".step",".stp"].includes(ext)){console.error("Expected .step or .stp file.");process.exit(2);}
const occt=await occtFactory();
const result=occt.ReadStepFile(fs.readFileSync(file),null);
if(!result?.success){console.error("FAIL: OpenCascade could not import STEP.");process.exit(1);}
let meshes=0,vertices=0,triangles=0;
const bounds={min:[Infinity,Infinity,Infinity],max:[-Infinity,-Infinity,-Infinity]};
for(const m of result.meshes||[]){
  meshes++;
  const a=m.attributes?.position?.array||[];
  vertices+=Math.floor(a.length/3);
  const idx=m.index?.array||[];
  triangles+=idx.length?Math.floor(idx.length/3):Math.floor(a.length/9);
  for(let i=0;i<a.length;i+=3){
    for(let j=0;j<3;j++){
      const v=Number(a[i+j]);
      if(v<bounds.min[j]) bounds.min[j]=v;
      if(v>bounds.max[j]) bounds.max[j]=v;
    }
  }
}
if(meshes===0||vertices===0||triangles===0){console.error("FAIL: STEP imported but produced no usable tessellated geometry.");process.exit(1);}
const span=bounds.max.map((v,i)=>v-bounds.min[i]);
console.log(JSON.stringify({status:"PASS",file:path.resolve(file),meshes,vertices,triangles,bounds_mm:bounds,span_mm:span},null,2));
