import { createRequire } from 'node:module';
import { writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import assert from 'node:assert/strict';
export async function verifyWeb(origin,fixture,output){
 const require=createRequire(import.meta.url),{chromium}=require(process.env.SMOKE_PLAYWRIGHT_MODULE||'playwright');
 const browser=await chromium.launch({channel:'chrome',headless:true});
 try{
  const context=await browser.newContext({viewport:{width:1440,height:1000}});
  await context.addInitScript(token=>{localStorage.setItem('auroraToken',token);localStorage.setItem('auroraTokenExpiresAt',String(Date.now()+3600000));},fixture.tokens.admin);
  const page=await context.newPage(),errors=[];page.on('pageerror',error=>errors.push(error.message));
  await page.goto(origin+'/dashboard.html#exe');try{await page.locator('[data-exe-field="displayName"]').waitFor({timeout:10000});}catch(error){console.log({errors,body:await page.locator('body').innerText()});await page.screenshot({path:resolve(output,'web-failure.png')});throw error;}
  const old=(await(await fixture.post('exe_config_admin')).json()).config.displayName;
  await page.locator('[data-exe-field="displayName"]').fill('Smoke publicado no navegador');
  await page.locator('[data-exe-draft]').click();await page.locator('[data-exe-status]').filter({hasText:'Rascunho salvo.'}).waitFor();
  assert.equal((await(await fixture.post('exe_config_admin')).json()).config.displayName,old);
  await page.locator('[data-exe-publish]').click();await page.locator('[data-exe-status]').filter({hasText:'Publicado.'}).waitFor();
  assert.equal((await(await fixture.post('exe_config_admin')).json()).config.displayName,'Smoke publicado no navegador');
  await page.screenshot({path:resolve(output,'web-exe-editor.png'),fullPage:true});
  assert.equal(await page.locator('[data-exe-library]').count(),0,'A biblioteca não deve ficar embutida na personalização do EXE');
  await page.goto(origin+'/dashboard.html#exe-media');
  await page.getByRole('heading',{name:'Arquivos hospedados do EXE.'}).waitFor();
  await page.getByRole('button',{name:'＋ Hospedar imagem'}).waitFor();
  assert.equal(await page.locator('#hostedFileSearch').count(),1);
  await page.screenshot({path:resolve(output,'web-exe-hosted-files.png'),fullPage:true});
  await page.goto(origin+'/dashboard.html#exe');await page.locator('[data-exe-field="displayName"]').waitFor();
  await page.locator('#editAvatar').click();await page.locator('#modal[open]').waitFor();
  await page.locator('[data-avatar-modal-preset="cat"]').click();
  assert.equal((await(await fixture.post('profile_version')).json()).user.avatar,null);
  await page.screenshot({path:resolve(output,'web-avatar-modal.png')});
  await page.locator('[data-avatar-save]').click();await page.locator('#modal').waitFor({state:'hidden'});
  assert.equal((await(await fixture.post('profile_version')).json()).user.avatar.preset,'cat');
  await page.goto(origin+'/dashboard.html#profile');await page.locator('[data-avatar-open]').first().waitFor();
  await page.locator('[data-avatar-open]').first().click();await page.locator('[data-avatar-tab="upload"]').click();
  const responsePromise=page.waitForResponse(response=>response.url().includes('/api/auth')&&response.request().postDataJSON()?.action==='avatar_update');
  const sharp=(await import('sharp')).default;const avatar=await sharp({create:{width:512,height:512,channels:4,background:'#658ca3'}}).png().toBuffer();
  await page.locator('#avatarUpload').setInputFiles({name:'browser-avatar.png',mimeType:'image/png',buffer:avatar});
  await page.locator('#avatarCropSave').waitFor({state:'visible'});await page.locator('#avatarCropZoom').fill('120');await page.locator('#avatarCropSave').click();
  assert.equal((await responsePromise).status(),200);await page.locator('#modal').waitFor({state:'hidden'});
  assert.equal((await(await fixture.post('profile_version')).json()).user.avatar.kind,'upload');
  await page.screenshot({path:resolve(output,'web-profile.png'),fullPage:true});
  assert.deepEqual(errors,[]);
  const report={success:true,editorPublish:true,draftIsolation:true,avatarModalSave:true,cropUpload:true,pageErrors:errors};await writeFile(resolve(output,'web-report.json'),JSON.stringify(report,null,2));console.log(JSON.stringify(report));
 }finally{await browser.close();}
}
