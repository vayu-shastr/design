import {defineConfig} from "vite";
export default defineConfig({
  server:{
    host:"127.0.0.1",
    port:8793,
    strictPort:true,
    proxy:{
      "/vayu-bridge":{
        target:"http://127.0.0.1:8792",
        changeOrigin:false,
        rewrite:p=>p.replace(/^\/vayu-bridge/,"")
      }
    }
  }
});
