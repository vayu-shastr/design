import {mkdir,copyFile} from "node:fs/promises";
import {dirname,resolve} from "node:path";
const src=resolve("node_modules/occt-import-js/dist/occt-import-js.wasm");
const dst=resolve("public/vendor/occt-import-js.wasm");
await mkdir(dirname(dst),{recursive:true});
await copyFile(src,dst);
console.log("OCCT WASM copied:",dst);
