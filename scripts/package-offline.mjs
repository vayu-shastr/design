import fs from "node:fs";
import path from "node:path";
const source=path.resolve("launcher"),target=path.resolve("offline-package");
fs.rmSync(target,{recursive:true,force:true});
fs.cpSync(path.resolve("dist"),target,{recursive:true});
for(const file of fs.readdirSync(source))fs.copyFileSync(path.join(source,file),path.join(target,file));
const hasStep=fs.existsSync(path.join(target,"cad","VELOXIS_R539_EK75_M_R4_POLISHED_VISUAL_FRAMESET.step"));
fs.writeFileSync(path.join(target,"README.txt"),`VĀYÚ ENGINEERING WORKBENCH — OFFLINE\n\nWindows: extract this complete folder to a permanent location, then double-click "Install Desktop Icon.vbs" once. Thereafter open with the desktop icon. You may double-click "Vayu Workbench.vbs" directly. Node.js or Python 3 must be installed; no PowerShell command is needed. Keep the folder intact because the icon points here.\n\nmacOS/Linux: run sh START_MAC_LINUX.sh from this folder.\n\n${hasStep?"The included Size-M STEP is an E-K75 visual reference.":"No controlled STEP is bundled. Place the approved Size-M STEP in cad/ to auto-load it, or use Load STEP in the toolbar."} Other sizes are development meshes. FEA/CFD/NDT and physical release gates require separate measured evidence. Analysis Studio accepts traceable ply stresses and approved material allowables; its values are screening only.\n`);
console.log(`Offline workbench assembled at ${target}`);
