import http from "node:http";
import {mkdir,readFile,writeFile} from "node:fs/promises";
import {spawn} from "node:child_process";
import {resolve} from "node:path";
import crypto from "node:crypto";

const host="127.0.0.1";
const port=Number(process.env.VYNDI_SIMCENTER_PORT||8794);
const token=String(process.env.VYNDI_SIMCENTER_TOKEN||"").trim();
const runner=String(process.env.VYNDI_SIMCENTER_RUNNER||"").trim();
const root=resolve(process.cwd(),".vyndi","simcenter","cases");
await mkdir(root,{recursive:true});

function headers(origin){
  const allowed=new Set(["http://127.0.0.1:8793","http://localhost:8793"]);
  return {
    "content-type":"application/json; charset=utf-8",
    "cache-control":"no-store",
    ...(allowed.has(origin)?{
      "access-control-allow-origin":origin,
      "access-control-allow-headers":"content-type,authorization",
      "access-control-allow-methods":"GET,POST,OPTIONS",
      "vary":"origin"
    }:{})
  };
}
function send(res,status,body,origin){res.writeHead(status,headers(origin));res.end(JSON.stringify(body));}
async function body(req){
  const chunks=[];for await(const chunk of req)chunks.push(chunk);
  const text=Buffer.concat(chunks).toString("utf8");return text?JSON.parse(text):{};
}
function authorised(req){
  if(!token)return true;
  return req.headers.authorization===`Bearer ${token}`;
}
function cleanId(value){return String(value||"").replace(/[^A-Za-z0-9_.-]/g,"_").slice(0,120);}
function casePaths(id){
  const safe=cleanId(id);
  return {dir:resolve(root,safe),caseFile:resolve(root,safe,"case.json"),resultFile:resolve(root,safe,"result.json"),runFile:resolve(root,safe,"run.json")};
}
async function runNative(caseId){
  if(!runner)return {ok:false,error:"runner_not_configured",message:"Set VYNDI_SIMCENTER_RUNNER to the approved native Simcenter/NX automation entry point."};
  const p=casePaths(caseId);await mkdir(p.dir,{recursive:true});
  const startedAt=new Date().toISOString();
  await writeFile(p.runFile,JSON.stringify({caseId,status:"RUNNING",startedAt,runner},null,2));
  return new Promise((resolvePromise)=>{
    const child=spawn(runner,[p.caseFile,p.resultFile],{cwd:p.dir,windowsHide:true,shell:false,stdio:["ignore","pipe","pipe"]});
    let stdout="",stderr="";
    child.stdout.on("data",d=>stdout+=d.toString());
    child.stderr.on("data",d=>stderr+=d.toString());
    child.on("error",async error=>{
      const row={caseId,status:"FAILED_TO_START",startedAt,finishedAt:new Date().toISOString(),error:error.message};
      await writeFile(p.runFile,JSON.stringify(row,null,2));resolvePromise({ok:false,...row});
    });
    child.on("close",async code=>{
      const row={caseId,status:code===0?"COMPLETE":"FAILED",startedAt,finishedAt:new Date().toISOString(),exitCode:code,stdout:stdout.slice(-12000),stderr:stderr.slice(-12000)};
      await writeFile(p.runFile,JSON.stringify(row,null,2));resolvePromise({ok:code===0,...row});
    });
  });
}

const server=http.createServer(async(req,res)=>{
  const origin=String(req.headers.origin||"");
  if(req.method==="OPTIONS"){res.writeHead(204,headers(origin));res.end();return;}
  if(!authorised(req)){send(res,401,{ok:false,error:"unauthorized"},origin);return;}
  const url=new URL(req.url||"/",`http://${host}:${port}`);
  try{
    if(req.method==="GET"&&url.pathname==="/health"){
      send(res,200,{ok:true,service:"vyndi-simcenter-bridge",runnerConfigured:Boolean(runner),port,authority:"LOCAL_ENGINEERING_WORKSTATION"},origin);return;
    }
    if(req.method==="POST"&&url.pathname==="/cases"){
      const manifest=await body(req);
      if(!manifest?.configurationId||!manifest?.schema){send(res,400,{ok:false,error:"invalid_case_manifest"},origin);return;}
      const id=cleanId(`${manifest.configurationId}-${Date.now()}-${crypto.randomUUID().slice(0,8)}`);
      const p=casePaths(id);await mkdir(p.dir,{recursive:true});
      await writeFile(p.caseFile,JSON.stringify({...manifest,bridgeCaseId:id,receivedAt:new Date().toISOString()},null,2));
      send(res,201,{ok:true,caseId:id,status:"PREPARED",caseFile:p.caseFile},origin);return;
    }
    const runMatch=url.pathname.match(/^\/cases\/([^/]+)\/run$/);
    if(req.method==="POST"&&runMatch){
      const id=cleanId(decodeURIComponent(runMatch[1])),p=casePaths(id);
      await readFile(p.caseFile,"utf8");
      const result=await runNative(id);
      send(res,result.ok?202:409,result,origin);return;
    }
    const resultMatch=url.pathname.match(/^\/cases\/([^/]+)\/result$/);
    if(req.method==="GET"&&resultMatch){
      const id=cleanId(decodeURIComponent(resultMatch[1])),p=casePaths(id);
      try{const result=JSON.parse(await readFile(p.resultFile,"utf8"));send(res,200,{ok:true,caseId:id,result},origin);}
      catch{send(res,404,{ok:false,error:"result_not_available",caseId:id},origin);}
      return;
    }
    send(res,404,{ok:false,error:"not_found"},origin);
  }catch(error){send(res,500,{ok:false,error:error instanceof Error?error.message:String(error)},origin);}
});
server.listen(port,host,()=>console.log(`VYNDI Simcenter bridge: http://${host}:${port} · runner ${runner?"configured":"NOT configured"}`));
