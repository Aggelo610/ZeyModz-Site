import sharp from 'sharp';
import { readFile } from 'node:fs/promises';

export const avatarPresets = [
  {id:'leaf',name:'Folha',category:'Padrão',color:'#75b981',symbol:'L'},
  {id:'fox',name:'Raposa',category:'Personagens',color:'#d78345',symbol:'F'},
  {id:'cat',name:'Gato',category:'Personagens',color:'#bca3d8',symbol:'C'},
  {id:'wolf',name:'Lobo',category:'Gamer',color:'#8197af',symbol:'W'},
  {id:'star',name:'Estrela',category:'Minimalista',color:'#d6b762',symbol:'S'},
  {id:'moon',name:'Lua',category:'Minimalista',color:'#8896d9',symbol:'M'},
  {id:'fire',name:'Fogo',category:'Gamer',color:'#de795e',symbol:'F'},
  {id:'wave',name:'Onda',category:'Padrão',color:'#6baabf',symbol:'W'}
];
export async function normalizeAvatar(bytes) {
  try {
  const image=sharp(bytes,{limitInputPixels:16777216,failOn:'error'}),metadata=await image.metadata();
  if(!['png','jpeg','webp'].includes(metadata.format)||!metadata.width||!metadata.height)throw Object.assign(new Error('Use PNG, JPG ou WEBP válidos.'),{status:400});
  return await image.rotate().resize(256,256,{fit:'cover'}).png({compressionLevel:9}).toBuffer();
  }catch(error){throw Object.assign(new Error('A imagem não pôde ser decodificada. Envie um PNG, JPG ou WEBP válido.'),{status:400});}
}
export async function nativeImage(bytes){return sharp(bytes,{limitInputPixels:16777216,failOn:'error'}).rotate().resize({width:1024,height:1024,fit:'inside',withoutEnlargement:true}).png().toBuffer();}
export async function inspectLibraryImage(bytes,type){
 const metadata=await sharp(bytes,{limitInputPixels:16777216,failOn:'error'}).metadata();
 if(!['png','jpeg','webp','gif'].includes(metadata.format))throw Object.assign(new Error('Formato de imagem inválido.'),{status:400});
 if(type==='image/gif'&&(metadata.pages||1)>300)throw Object.assign(new Error('GIF limitado a 300 quadros.'),{status:400});
 const animated=type==='image/gif';
 const pipeline=sharp(bytes,{animated,limitInputPixels:67108864,failOn:'error'}).rotate().resize({width:animated?512:1600,height:animated?512:1600,fit:'inside',withoutEnlargement:true});
 const optimized=await (animated?pipeline.gif():type==='image/png'?pipeline.png({compressionLevel:9}):type==='image/jpeg'?pipeline.jpeg({quality:88}):pipeline.webp({quality:88})).toBuffer();
 const size=await sharp(optimized).metadata();return{bytes:optimized,width:size.width,height:size.pageHeight||size.height,frames:size.pages||1};
}
const presetCache=new Map();
export async function withAvatarFrame(bytes,frame){const colors={white:'#ffffff',green:'#78d16c',violet:'#b6a0ee'};if(!colors[frame])return bytes;const svg=Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="256" height="256"><circle cx="128" cy="128" r="122" fill="none" stroke="${colors[frame]}" stroke-width="10"/></svg>`);return sharp(bytes).resize(256,256).composite([{input:svg}]).png().toBuffer();}
export async function presetImage(id) {
  if(presetCache.has(id))return presetCache.get(id);
  const preset=avatarPresets.find(p=>p.id===id);if(!preset)return null;
  const source=await readFile(new URL(`../assets/avatars/${preset.id}.png`,import.meta.url));
  const bytes=await sharp(source,{limitInputPixels:16777216,failOn:'error'}).resize(256,256,{fit:'cover'}).png({compressionLevel:9}).toBuffer();presetCache.set(id,bytes);return bytes;
}
