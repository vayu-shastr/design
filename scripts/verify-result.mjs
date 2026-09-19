import fs from "node:fs";
const file=process.argv[2];
if(!file||!fs.existsSync(file)){console.error("Usage: npm run verify:result -- <result.json>");process.exit(2);}
const x=JSON.parse(fs.readFileSync(file,"utf8"));
const missing=["field","source","meshes"].filter(k=>x[k]==null);
if(missing.length){console.error("FAIL missing:",missing.join(", "));process.exit(1);}
const sourceMissing=["configuration","geometry_fingerprint","mesh_fingerprint","load_case","material_revision"].filter(k=>!x.source?.[k]);
if(sourceMissing.length){console.error("FAIL source lineage missing:",sourceMissing.join(", "));process.exit(1);}
if(x.source.configuration!=="R539-EK75"){console.error("FAIL configuration is not R539-EK75");process.exit(1);}
if(!Array.isArray(x.meshes)||!x.meshes.length){console.error("FAIL no mesh scalar data");process.exit(1);}
for(const [i,m] of x.meshes.entries()){
  if(!Number.isInteger(m.meshIndex)||!Array.isArray(m.values)||!m.values.length||m.values.some(v=>!Number.isFinite(v))){
    console.error("FAIL invalid mesh result at index",i);process.exit(1);
  }
}
console.log(JSON.stringify({status:"PASS",field:x.field,configuration:x.source.configuration,load_case:x.source.load_case,mesh_sets:x.meshes.length},null,2));
