import test from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import fs from "node:fs/promises";
import {fusionProxy} from "../launcher/fusion-proxy.mjs";

function listen(server){
  return new Promise(resolve=>server.listen(0,"127.0.0.1",()=>resolve(server.address().port)));
}
function close(server){return new Promise(resolve=>server.close(resolve));}

test("offline desktop bridge forwards approved CAD commands using local config without exposing the token",async()=>{
  const original=process.env.VAYU_BRIDGE_CONFIG;
  const dir=await fs.mkdtemp(path.join(os.tmpdir(),"vayu-fusion-test-"));
  let calls=0;
  const upstream=http.createServer(async(req,res)=>{
    calls++;
    assert.equal(req.headers.authorization,"Bearer local-test-secret");
    const chunks=[];
    for await(const part of req)chunks.push(part);
    const body=chunks.length?JSON.parse(Buffer.concat(chunks).toString()):null;
    res.writeHead(200,{"Content-Type":"application/json"});
    res.end(JSON.stringify({ok:true,path:req.url,command:body?.command??null}));
  });
  const proxy=http.createServer((req,res)=>fusionProxy(req,res));
  try{
    const upstreamPort=await listen(upstream);
    const configPath=path.join(dir,"bridge_config.json");
    await fs.writeFile(configPath,JSON.stringify({host:"127.0.0.1",port:upstreamPort,token:"local-test-secret"}));
    process.env.VAYU_BRIDGE_CONFIG=configPath;
    const proxyPort=await listen(proxy);
    const base=`http://127.0.0.1:${proxyPort}`;
    const health=await fetch(base+"/vayu-bridge/health");
    assert.equal(health.status,200);
    assert.deepEqual(await health.json(),{ok:true,path:"/health",command:null});
    const cmd=await fetch(base+"/vayu-bridge/command",{
      method:"POST",headers:{"Content-Type":"application/json","Origin":base},
      body:JSON.stringify({command:"ek75_cad_audit_v061",args:{}})
    });
    const reply=await cmd.text();
    assert.equal(cmd.status,200);
    assert.equal(JSON.parse(reply).command,"ek75_cad_audit_v061");
    assert.ok(!reply.includes("local-test-secret"));
    const blocked=await fetch(base+"/vayu-bridge/command",{
      method:"POST",headers:{"Content-Type":"application/json","Origin":"http://elsewhere.test"},
      body:JSON.stringify({command:"export_step",args:{}})
    });
    assert.equal(blocked.status,403);
    const unknown=await fetch(base+"/vayu-bridge/command",{
      method:"POST",headers:{"Content-Type":"application/json","Origin":base},
      body:JSON.stringify({command:"arbitrary_action",args:{}})
    });
    assert.equal(unknown.status,400);
    assert.equal(calls,2);
  }finally{
    await close(proxy).catch(()=>{});
    await close(upstream).catch(()=>{});
    if(original===undefined)delete process.env.VAYU_BRIDGE_CONFIG;
    else process.env.VAYU_BRIDGE_CONFIG=original;
    await fs.rm(dir,{recursive:true,force:true});
  }
});
