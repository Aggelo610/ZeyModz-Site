import { mkdir, writeFile, readFile } from 'node:fs/promises';
import { resolve, join } from 'node:path';
import { getStore } from '@netlify/blobs';
import { createHash } from 'node:crypto';
import { checkedFetch } from '../netlify/functions/auth.mjs';
const [mode,folder]=process.argv.slice(2),sha=v=>createHash('sha256').update(v).digest('hex');
if(!['export','restore'].includes(mode)||!folder||!process.env.NETLIFY_SITE_ID||!process.env.NETLIFY_AUTH_TOKEN||!process.env.AURORA_STORE)throw new Error('Uso: backup.mjs export|restore diretório; configure NETLIFY_SITE_ID, NETLIFY_AUTH_TOKEN, AURORA_STORE.');
const store=getStore({name:process.env.AURORA_STORE,siteID:process.env.NETLIFY_SITE_ID,token:process.env.NETLIFY_AUTH_TOKEN,consistency:'strong',fetch:checkedFetch}),directory=resolve(folder);
if(mode==='export'){
 await mkdir(directory,{recursive:true});const before=await store.getMetadata('state/v1'),{blobs}=await store.list(),entries=[];
 for(let i=0;i<blobs.length;i++){const blob=blobs[i],data=await store.get(blob.key,{type:'arrayBuffer'});if(!data)throw new Error('Objeto ausente durante backup');const bytes=Buffer.from(data),filename=`${i}.blob`;await writeFile(join(directory,filename),bytes,{mode:0o600});entries.push({key:blob.key,file:filename,sha256:sha(bytes)});}
 const after=await store.getMetadata('state/v1');if(before?.etag!==after?.etag)throw new Error('O estado mudou durante a cópia. Pause escritas e repita em outro diretório. Backup não finalizado.');
 await writeFile(join(directory,'manifest.json'),JSON.stringify({schema:1,store:process.env.AURORA_STORE,at:new Date().toISOString(),entries},null,2),{mode:0o600});console.log(`Backup de ${entries.length} objetos. Preserve AUTH_SECRET separadamente.`);
}else{
 const {blobs}=await store.list();if(blobs.length)throw new Error('Restauração permitida somente em store vazio.');const manifest=JSON.parse(await readFile(join(directory,'manifest.json'),'utf8')),entries=[];
 if(manifest.schema!==1||!Array.isArray(manifest.entries))throw new Error('Manifesto inválido');
 for(const e of manifest.entries){if(!/^\d+\.blob$/.test(e.file)||!/^state\/v1$|^file\/[a-f0-9-]{36}$/.test(e.key))throw new Error('Manifesto inválido');const bytes=await readFile(join(directory,e.file));if(sha(bytes)!==e.sha256)throw new Error('Integridade do backup inválida');entries.push({...e,bytes});}
 // Link the authoritative state last so a partially restored store cannot expose incomplete records.
 entries.sort((a,b)=>Number(a.key==='state/v1')-Number(b.key==='state/v1'));
 for(const e of entries){const result=await store.set(e.key,e.bytes,{onlyIfNew:true});if(!result.modified)throw new Error('Conflito na restauração');}
 console.log(`Restaurados ${entries.length} objetos no store ${process.env.AURORA_STORE}. Valide em site privado.`);
}
