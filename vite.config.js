import {defineConfig} from "vite";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

function bridgeTarget(){
  if(process.env.VAYU_BRIDGE_URL) return process.env.VAYU_BRIDGE_URL;
  try{
    const base=process.env.LOCALAPPDATA || path.join(os.homedir(),"AppData","Local");
    const cfg=JSON.parse(fs.readFileSync(path.join(base,"VAYU","EngineeringCopilot_v061","bridge_config.json"),"utf8"));
    return `http://${cfg.host||"127.0.0.1"}:${Number(cfg.port||8792)}`;
  }catch{
    return "http://127.0.0.1:8792";
  }
}
export default defineConfig({
  server:{
    host:"127.0.0.1",
    port:8793,
    strictPort:true,
    proxy:{
      "/vayu-bridge":{
        target:bridgeTarget(),
        changeOrigin:false,
        rewrite:p=>p.replace(/^\/vayu-bridge/,"")
      }
    }
  }
});
