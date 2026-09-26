import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import {fusionProxy} from "./fusion-proxy.mjs";
const root=path.resolve(import.meta.dirname);
const port=Number(process.argv[2]||8793);
if(!Number.isInteger(port)||port<1024||port>65535)throw new Error("Invalid port");
const types={".html":"text/html; charset=utf-8",".js":"text/javascript; charset=utf-8",".css":"text/css; charset=utf-8",".wasm":"application/wasm",".step":"application/octet-stream",".png":"image/png",".svg":"image/svg+xml",".json":"application/json"};
http.createServer((req,res)=>{
  let pathname;
  try{pathname=decodeURIComponent(new URL(req.url,"http://localhost").pathname);}catch{res.writeHead(400).end();return;}
  if(pathname==="/vayu-bridge"||pathname.startsWith("/vayu-bridge/")){
    fusionProxy(req,res).catch(()=>res.writeHead(500).end());return;
  }
  const file=path.resolve(root,"."+pathname,(pathname.endsWith("/")?"index.html":""));
  if(file!==root&&!file.startsWith(root+path.sep)){res.writeHead(403).end();return;}
  fs.stat(file,(err,stat)=>{
    if(err||!stat.isFile()){res.writeHead(404).end();return;}
    res.writeHead(200,{"Content-Type":types[path.extname(file).toLowerCase()]||"application/octet-stream","Cache-Control":"no-store"});
    fs.createReadStream(file).pipe(res);
  });
}).listen(port,"127.0.0.1",()=>console.log(`Vayu Workbench: http://127.0.0.1:${port}/`));
