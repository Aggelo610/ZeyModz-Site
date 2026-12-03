import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
const defaultMediaVersions=Object.fromEntries(['smoke-logo.png','smoke-animated.gif'].map(name=>{try{return['/assets/brand/'+name,createHash('sha256').update(readFileSync(new URL('../assets/brand/'+name,import.meta.url))).digest('hex')];}catch{return['/assets/brand/'+name,'missing'];}}));

export const mediaSlots = ['logo','secondaryLogo','loginImage','loadingImage','banner','background','notificationImage','windowIcon','executorLogo'];
export const defaultExeConfig = () => ({
  displayName:'Smoke Projects', welcomeTitle:'BEM-VINDO DE VOLTA,', welcomeSubtitle:'Tudo pronto para continuar.',
  welcomeDescription:'Seus produtos, licenças e novidades sempre atualizados em um só lugar.',
  loginTitle:'Entrar na sua conta', loginSubtitle:'Acesse seus produtos com sua conta Smoke.', loginButton:'Entrar',
  registerTitle:'Criar sua conta', loadingText:'Conectando ao Smoke…', maintenanceMessage:'',
  primaryColor:'#54f53b', backgroundColor:'#0b0e0f', surfaceColor:'#111617', textColor:'#f5f7f7', secondaryColor:'#9ca6a8',
  executorAccentColor:'#63e65a', executorBackgroundColor:'#1a1a1a', executorSurfaceColor:'#252525', executorTextColor:'#dbdbdb',
  fontFamily:'Segoe UI', fontScale:1, borderRadius:10, opacity:1, animations:true,buttonStyle:'accent',textOverrides:{},
  showBanners:true, showRecent:true, showFavorites:true, showCommunity:true, showUpdates:true,
  productOrder:[], categoryOrder:[], tabOrder:[6,0,2,3,4,8,9,10],
  tabNames:{'6':'Início','0':'Catálogo','2':'Atualizações','3':'Licenças','4':'Comunidade','8':'Favoritos','9':'Histórico','10':'Configurações'},
  media:{logo:'/assets/brand/smoke-logo.png',secondaryLogo:'/assets/brand/smoke-logo.png',loginImage:'/assets/brand/smoke-logo.png',executorLogo:'/assets/brand/smoke-logo.png'}
});
const bad = message => { throw Object.assign(new Error(message),{status:400}); };
export function validateExeConfig(input, state) {
  if(!input || typeof input!=='object' || Array.isArray(input))bad('Configuração inválida.');
  const config=defaultExeConfig();
  if(input.buttonStyle!==undefined){if(!['accent','white'].includes(input.buttonStyle))bad('Estilo de botão inválido.');config.buttonStyle=input.buttonStyle;}
  if(input.textOverrides!==undefined){if(!input.textOverrides||typeof input.textOverrides!=='object'||Array.isArray(input.textOverrides)||Object.keys(input.textOverrides).length>100)bad('Textos adicionais inválidos.');for(const [key,value] of Object.entries(input.textOverrides)){if(!key||key.length>180||typeof value!=='string'||!value.trim()||value.length>500)bad('Texto adicional inválido.');config.textOverrides[key]=value;}}
  for(const key of ['displayName','welcomeTitle','welcomeSubtitle','welcomeDescription','loginTitle','loginSubtitle','loginButton','registerTitle','loadingText','maintenanceMessage']) {
    if(input[key]!==undefined){if(typeof input[key]!=='string'||input[key].length> (key.endsWith('Description')?500:180))bad(`Texto inválido: ${key}.`);config[key]=input[key].trim();}
  }
  for(const key of ['primaryColor','backgroundColor','surfaceColor','textColor','secondaryColor','executorAccentColor','executorBackgroundColor','executorSurfaceColor','executorTextColor'])if(input[key]!==undefined){if(!/^#[a-f0-9]{6}$/i.test(input[key]))bad(`Cor inválida: ${key}.`);config[key]=input[key].toLowerCase();}
  for(const [key,min,max] of [['fontScale',.85,1.15],['borderRadius',0,20],['opacity',.8,1]])if(input[key]!==undefined){const value=Number(input[key]);if(!Number.isFinite(value)||value<min||value>max)bad(`Valor fora do limite: ${key}.`);config[key]=value;}
  if(input.fontFamily!==undefined){if(!['Segoe UI','Arial','Tahoma','Verdana'].includes(input.fontFamily))bad('Fonte indisponível.');config.fontFamily=input.fontFamily;}
  for(const key of ['animations','showBanners','showRecent','showFavorites','showCommunity','showUpdates'])if(input[key]!==undefined){if(typeof input[key]!=='boolean')bad(`Opção inválida: ${key}.`);config[key]=input[key];}
  for(const key of ['productOrder','categoryOrder'])if(input[key]!==undefined){if(!Array.isArray(input[key])||input[key].length>500||input[key].some(v=>typeof v!=='string'||v.length>120)||new Set(input[key]).size!==input[key].length)bad(`Ordem inválida: ${key}.`);config[key]=input[key];}
  if(input.tabOrder!==undefined){if(!Array.isArray(input.tabOrder)||input.tabOrder.length!==8||new Set(input.tabOrder).size!==8||input.tabOrder.some(v=>!config.tabOrder.includes(v)))bad('A ordem das abas deve conter todas as oito abas.');config.tabOrder=input.tabOrder;}
  if(input.tabNames)for(const id of config.tabOrder){const value=input.tabNames[id];if(value!==undefined){if(typeof value!=='string'||!value.trim()||value.length>25)bad('Nome de aba inválido.');config.tabNames[id]=value.trim();}}
  if(input.media!==undefined){config.media={};for(const slot of mediaSlots){const path=input.media[slot];if(!path)continue;if(typeof path!=='string')bad('Referência de mídia inválida.');if(['/assets/brand/smoke-logo.png','/assets/brand/smoke-animated.gif'].includes(path)){if(slot==='executorLogo'&&path.endsWith('.gif'))bad('Use PNG ou JPG no logo do executor.');config.media[slot]=path;continue;}const match=/^\/api\/auth\?hosted_file=([a-f0-9-]+)$/i.exec(path);const file=match&&(state.hostedFiles||[]).find(f=>f.id===match[1]&&f.visibility==='public'&&f.type.startsWith('image/'));if(!file)bad(`Selecione uma imagem pública da biblioteca para ${slot}.`);if(slot==='executorLogo'&&!['image/png','image/jpeg'].includes(file.type))bad('Use PNG ou JPG no logo do executor.');config.media[slot]=path;}}
  return config;
}
export function publicExeConfig(state) {
  const config={...defaultExeConfig(),...(state.exeConfig||{})};
  config.media={...defaultExeConfig().media,...(config.media||{})};
  // Older saved configurations may still point at the former animated brand GIF.
  for(const slot of mediaSlots)if(config.media?.[slot]==='/assets/brand/smoke-animated.gif')config.media[slot]='/assets/brand/smoke-logo.png';
  const media=Object.fromEntries(Object.entries(config.media).map(([slot,path])=>{const file=(state.hostedFiles||[]).find(f=>path===`/api/auth?hosted_file=${f.id}`);return[slot,{url:path,version:file?.sha256||defaultMediaVersions[path]||'missing',size:file?.size||null}];}));
  const version=createHash('sha256').update(JSON.stringify({config,media})).digest('hex');
  return {config,media,version,publishedAt:state.exePublishedAt||null,protocol:1,pollSeconds:20};
}
