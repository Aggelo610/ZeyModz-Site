import { readFile, writeFile } from 'node:fs/promises';
const file=new URL('../dashboard.js',import.meta.url);let source=await readFile(file,'utf8');
source=source.replace("['support','✧','Suporte']","['chat','⌁','Comunidade'],['support','✧','Suporte ao vivo']");
source=source.replace("['licenses','⌘','Keys e licenças']","['licenses','⌘','Gerador de keys']");
source=source.replace("const fresh = await api('sync'); data = fresh;","let fresh = await api('sync'); if (['owner','admin'].includes(fresh.user.role) && !fresh.catalogInitialized) { await api('catalog_bootstrap'); fresh = await api('sync'); } data = fresh;");
source=source.replace("view = location.hash.slice(1) || 'overview'; nav();","view = location.hash.slice(1) || 'overview'; if (!['chat','support'].includes(view)) window.SmokeChat?.leave(); nav();");
source=source.replace("else if (view === 'support') {","else if (view === 'chat' || view === 'support') { await window.SmokeChat.mount(content, api, data.user, view); }\n  else if (view === 'legacy-support') {");
source=source.replace("if (action === 'product_new') editProduct();",String.raw`if (action === 'oauth_link') modal('Vincular conta', form('oauth_link_start', '<input type="hidden" name="provider" value="'+esc(id)+'">'+(data.user.twoFactor ? field('Código de dois fatores','code','','text','required pattern="[0-9]{6}"') : '<p class="full">Você será levado ao provedor para autorizar a vinculação.</p>')));
  else if (action === 'product_new') editProduct();`);
source=source.replace('const out=await api(f.dataset.form,payload);','const out=await api(f.dataset.form,payload);if(out.url){location.href=out.url;return;}');
source=source.replace("esc(p.version || '1.0')","esc(p.version || '—')");
source=source.replace("for (const article of content.querySelectorAll('.product-card'))",String.raw`if (view === 'profile') content.insertAdjacentHTML('beforeend', '<div class="panel"><span class="eyebrow">CONTAS CONECTADAS</span><h3>Entre do seu jeito.</h3><p>Vincule uma identidade à sua conta atual para preservar seus produtos e licenças.</p><div class="row-actions">'+['google','discord'].map(provider => (data.user.providers || []).includes(provider) ? '<span class="badge">'+provider+' vinculado</span>' : btn('Vincular '+provider,'oauth_link',provider)).join('')+'</div></div>');
  for (const article of content.querySelectorAll('.product-card'))`);
await writeFile(file,source);
const dashboard=new URL('../dashboard.html',import.meta.url);source=await readFile(dashboard,'utf8');source=source.replace('<script src="dashboard.js" defer></script>','<script src="/assets/ably.min.js" defer></script><script src="chat.js" defer></script><script src="dashboard.js" defer></script>').replaceAll('AURORA / DIGITAL WORKSPACE','SMOKE / DIGITAL WORKSPACE');await writeFile(dashboard,source);
for(const name of ['login.html','register.html']){const file=new URL('../'+name,import.meta.url);source=await readFile(file,'utf8');source=source.replace('<div class="auth-orb" aria-hidden="true"></div>','<div class="auth-mascot"><img src="/assets/brand/smoke-logo.png" alt="Mascote Smoke" width="240" height="240"></div>');await writeFile(file,source);}
