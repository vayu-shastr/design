import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";

const commands=new Set(["set_mode","run_r539_ek75_candidate","ek75_cad_audit_v061","export_step"]);
const maxBody=256*1024;

function reply(res,status,data){
  res.writeHead(status,{"Content-Type":"application/json; charset=utf-8","Cache-Control":"no-store"});
  res.end(JSON.stringify(data));
}

function localRequest(req){
  const host=String(req.headers.host||"");
  if(!/^(127\.0\.0\.1|localhost):\d{2,5}$/.test(host))return false;
  const origin=req.headers.origin;
  if(origin&&origin!==`http://${host}`)return false;
  return true;
}

async function bridgeConfig(){
  const base=process.env.LOCALAPPDATA||path.join(os.homedir(),"AppData","Local");
  const file=process.env.VAYU_BRIDGE_CONFIG||path.join(base,"VAYU","EngineeringCopilot_v061","bridge_config.json");
  const cfg=JSON.parse(await fs.readFile(file,"utf8"));
  const host=process.env.VAYU_BRIDGE_HOST||cfg.host||"127.0.0.1";
  if(host!=="127.0.0.1"&&host!=="localhost")throw new Error("Bridge must listen on the local computer");
  const port=Number(process.env.VAYU_BRIDGE_PORT||cfg.port||8792);
  if(!Number.isInteger(port)||port<1||port>65535)throw new Error("Invalid Fusion bridge port");
  const token=process.env.VAYU_BRIDGE_TOKEN||cfg.token;
  if(typeof token!=="string"||!token)throw new Error("Fusion bridge token missing");
  return {url:`http://${host}:${port}`,token};
}

async function readBody(req){
  let total=0;
  const chunks=[];
  for await(const chunk of req){
    total+=chunk.length;
    if(total>maxBody)throw new Error("CAD request exceeds 256 KiB");
    chunks.push(chunk);
  }
  return JSON.parse(Buffer.concat(chunks).toString("utf8"));
}

export async function fusionProxy(req,res){
  if(!localRequest(req)){reply(res,403,{ok:false,error:"Local workbench origin required"});return;}
  const endpoint=new URL(req.url,"http://localhost").pathname.slice("/vayu-bridge".length);
  if(!((req.method==="GET"&&["/health","/status"].includes(endpoint))||(req.method==="POST"&&endpoint==="/command"))){
    reply(res,404,{ok:false,error:"Unknown CAD bridge endpoint"});return;
  }
  let body;
  if(req.method==="POST"){
    try{
      body=await readBody(req);
      if(!commands.has(body?.command)||!body.args||typeof body.args!=="object"||Array.isArray(body.args))throw new Error("Unsupported CAD bridge command");
    }catch(err){reply(res,400,{ok:false,error:err.message});return;}
  }
  let cfg;
  try{cfg=await bridgeConfig();}
  catch(err){reply(res,503,{ok:false,error:"Fusion add-in configuration unavailable: "+err.message});return;}
  try{
    const response=await fetch(cfg.url+endpoint,{
      method:req.method,
      headers:{"Authorization":"Bearer "+cfg.token,"Content-Type":"application/json"},
      ...(body?{body:JSON.stringify(body)}:{}),
      signal:AbortSignal.timeout(endpoint==="/command"?300000:10000)
    });
    const output=await response.json();
    if(output&&typeof output==="object"){
      delete output.token;
      delete output.authorization;
    }
    reply(res,response.status,output);
  }catch{
    reply(res,502,{ok:false,error:"Fusion add-in did not respond on its configured local port"});
  }
}
