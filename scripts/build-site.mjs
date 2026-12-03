import { copyFile, mkdir, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
const root = fileURLToPath(new URL('../', import.meta.url)), publicDir = resolve(root, 'public');
if (dirname(publicDir) !== resolve(root)) throw new Error('Destino inválido');
const files = ['index.html','404.html','store.html','store.css','store.js','design-tokens.css','foundation.css','workspace.css','interface.css','interface.js','discord-verification.css','discord-admin.css','streams.css','stream-picker.css','site.js','dashboard.html','dashboard.js','brand-admin.js','login.html','register.html','auth.js','auth-flow.js','qr-login.js','qrcode.js','status.html','chat-format.js','chat.js','streams.js','support.js'];
const requiredInputs = [...files, 'exe-editor.js', 'exe-editor.css', 'session.js', 'assets/brand/smoke-logo.png', 'assets/brand/smoke-animated.gif', 'assets/brand/google-icon.png', 'assets/brand/discord-icon.png', 'assets/ably.min.js', 'assets/ably-LICENSE.txt', 'assets/downloads/Smoke-Multiloader-Windows.zip'];
const missingInputs=[];
for (const file of requiredInputs) {
  try { await readFile(resolve(root, file)); }
  catch { missingInputs.push(file); }
}
if (missingInputs.length) {
  const prebuiltFiles=['index.html','dashboard.html','exe-editor.js','assets/brand/smoke-logo.png','downloads/Smoke-Multiloader-Windows.bin','multiloader/index.html'];
  const missingPrebuilt=[];
  for (const file of prebuiltFiles) {
    try { await readFile(resolve(publicDir, file)); }
    catch { missingPrebuilt.push(file); }
  }
  if (missingPrebuilt.length) throw new Error(`Pacote incompleto: faltam fontes (${missingInputs.join(', ')}) e arquivos de public/ (${missingPrebuilt.join(', ')}).`);
  console.log(`Smoke: public/ pré-gerado validado; fontes opcionais ausentes: ${missingInputs.join(', ')}.`);
  process.exit(0);
}
await rm(publicDir, { recursive: true, force: true }); await mkdir(publicDir, { recursive: true });
for (const file of files) await copyFile(resolve(root, file), resolve(publicDir, file));
const publicRouteRewrites=[['/index.html','/'],['index.html',''],['/login.html','/login'],['login.html','login'],['/register.html','/registro'],['register.html','registro'],['/dashboard.html','/dashboard'],['dashboard.html','/dashboard'],['/status.html','/status'],['status.html','status']];
for(const file of files.filter(file=>/\.(html|js)$/.test(file))){const path=resolve(publicDir,file);let html=await readFile(path,'utf8');for(const [from,to] of publicRouteRewrites)html=html.replaceAll(from,to);await writeFile(path,html);}
for (const file of ['exe-editor.js','exe-editor.css']) await copyFile(resolve(root,file),resolve(publicDir,file));
await copyFile(resolve(root, 'session.js'), resolve(publicDir, 'session.js'));
for (const file of ['login.html', 'register.html', 'dashboard.html']) {
  const path = resolve(publicDir, file), html = await readFile(path, 'utf8');
  await writeFile(path, html.replace('<head>', '<head><script src="/session.js?v=1" defer></script>'));
}
const dashboardPath=resolve(publicDir,'dashboard.html'),dashboardHtml=await readFile(dashboardPath,'utf8');
await writeFile(dashboardPath,dashboardHtml.replaceAll('20261016-streams2',`20261016-${Date.now().toString(36)}`));
// Version all local UI assets together so production never mixes old and new themes.
const assetVersion=Date.now().toString(36);
for(const file of await readdir(publicDir)){if(!file.endsWith('.html'))continue;const path=resolve(publicDir,file),html=await readFile(path,'utf8');await writeFile(path,html.replace(/((?:href|src)="\/?(?:design-tokens|foundation|workspace|interface|store|dashboard|chat-format|chat|support|streams|exe-editor|brand-admin|discord-admin|discord-verification|stream-picker)\.(?:css|js))(?:\?[^"\s]*)?"/g,`$1?v=${assetVersion}"`));}
await mkdir(resolve(publicDir,'assets/brand'),{recursive:true});
await copyFile(resolve(root,'assets/brand/smoke-logo.png'),resolve(publicDir,'assets/brand/smoke-logo.png'));
await copyFile(resolve(root,'assets/brand/smoke-animated.gif'),resolve(publicDir,'assets/brand/smoke-animated.gif'));
await copyFile(resolve(root,'assets/brand/google-icon.png'),resolve(publicDir,'assets/brand/google-icon.png'));
await copyFile(resolve(root,'assets/brand/discord-icon.png'),resolve(publicDir,'assets/brand/discord-icon.png'));
await copyFile(resolve(root,'assets/ably.min.js'),resolve(publicDir,'assets/ably.min.js'));
await copyFile(resolve(root,'assets/ably-LICENSE.txt'),resolve(publicDir,'assets/ably-LICENSE.txt'));
await mkdir(resolve(publicDir,'downloads'),{recursive:true});
await copyFile(resolve(root,'assets/downloads/Smoke-Multiloader-Windows.zip'),resolve(publicDir,'downloads/Smoke-Multiloader-Windows.zip'));
const multiloaderSource=resolve(root,'multiloader'),multiloaderOutput=resolve(publicDir,'multiloader');
await mkdir(multiloaderOutput,{recursive:true});
for(const file of await readdir(multiloaderSource)){if(!file.endsWith('.html')&&!file.endsWith('.css')&&!file.endsWith('.js'))continue;await copyFile(resolve(multiloaderSource,file),resolve(multiloaderOutput,file));}
console.log(`Smoke: ${files.length} páginas/scripts em public/ + mídia compartilhada, SDK do chat e módulo Multiloader em /multiloader/. Código e segredos não são publicados.`);
