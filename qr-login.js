(() => {
  const params=new URLSearchParams(location.search),pairFromQr=params.get('qr'),form=document.querySelector('#authForm'),box=document.querySelector('#message');
  const say=text=>{if(box){box.hidden=false;box.textContent=text;}};
  if(pairFromQr&&pairFromQr!=='1'){
    if(!/^[a-f0-9]{32}$/i.test(pairFromQr)){say('This login QR code is invalid. Ask for a new one to be generated.');return;}
    if(form)form.hidden=true;document.querySelector('.social-auth')?.setAttribute('hidden','');document.querySelector('#recoverButton')?.setAttribute('hidden','');document.querySelector('.auth-bottom')?.setAttribute('hidden','');
    const provider=params.get('provider')==='discord'?'discord':'google',providerName=provider==='google'?'Google':'Discord';
    document.querySelector('h2').textContent=`Sign in with ${providerName}`;say(`Opening secure ${providerName} authentication…`);
    location.replace(`/api/auth?oauth=${provider}&stage=qr_start&pair=${encodeURIComponent(pairFromQr)}`);return;
  }
  const social=document.querySelector('.social-auth');
  if(!social||params.has('reset'))return;
  const section=document.createElement('section');section.className='qr-login';section.innerHTML='<button type="button" class="qr-login-toggle" id="qrLoginToggle" aria-expanded="false"><span class="qr-login-icon" aria-hidden="true">▦</span><span><strong>Sign in with QR code</strong><small>Use your Google account on mobile</small></span><span class="qr-chevron" aria-hidden="true">⌄</span></button><div class="qr-login-panel" id="qrLoginPanel" hidden><div class="qr-frame" id="qrFrame"></div><div class="qr-copy"><span class="eyebrow">SECURE LOGIN</span><h3>Scan to continue</h3><p>Open your phone camera, scan the code and sign in with your Google account. The code expires in 3 minutes.</p><div class="qr-status" id="qrStatus" role="status">The code will be generated when you open this option.</div><button type="button" class="link-button" id="qrCancel">Cancel</button></div></div>';
  social.append(section);
  let flow=null,timer=null,enabled=false;
  const toggle=section.querySelector('#qrLoginToggle'),panel=section.querySelector('#qrLoginPanel'),frame=section.querySelector('#qrFrame'),status=section.querySelector('#qrStatus');
  async function api(action,payload={}){const response=await fetch('/api/auth',{method:'POST',headers:{'Content-Type':'application/json'},cache:'no-store',body:JSON.stringify({action,...payload})});let data;try{data=await response.json();}catch{throw new Error('The server did not respond. Please try again.');}if(!response.ok)throw new Error(data.message||'Could not continue.');return data;}
  async function poll(){if(!flow)return;try{const result=await api('qr_login_poll',flow);if(result.status==='approved'&&result.token){clearTimeout(timer);flow=null;if(window.MedusaSession)window.MedusaSession.set(result.token,result.expiresAt);else sessionStorage.setItem('auroraToken',result.token);location.href='/dashboard';return;}if(result.status==='expired'){clearTimeout(timer);flow=null;frame.innerHTML='<div class="qr-expired"><span>⌛</span><strong>QR expired</strong><small>Close and reopen to generate a new one.</small></div>';status.textContent='For security, each QR is valid for only 3 minutes.';return;}}catch(error){status.textContent=error.message||'Waiting for connection…';}timer=setTimeout(poll,2000);}
  async function start(){if(!enabled){status.textContent='Google login is not configured at the moment.';return;}toggle.disabled=true;status.textContent='Preparing your code…';try{const result=await api('qr_login_start');flow={pairId:result.pairId,pollSecret:result.pollSecret};frame.innerHTML=window.MedusaQR.svg(result.qrUrl);frame.setAttribute('aria-label','Temporary code for Google login');status.textContent='Waiting for confirmation on mobile…';poll();}catch(error){status.textContent=error.message||'Could not generate the QR code.';frame.innerHTML='<div class="qr-expired"><span>!</span><small>Could not generate the code right now.</small></div>';}finally{toggle.disabled=false;}}
  toggle.addEventListener('click',async()=>{const open=panel.hidden;panel.hidden=!open;toggle.setAttribute('aria-expanded',String(open));if(open&&!flow)await start();});
  section.querySelector('#qrCancel').addEventListener('click',async()=>{const old=flow;clearTimeout(timer);flow=null;if(old)try{await api('qr_login_cancel',old);}catch{}panel.hidden=true;toggle.setAttribute('aria-expanded','false');});
  fetch('/api/auth',{method:'POST',headers:{'Content-Type':'application/json'},cache:'no-store',body:JSON.stringify({action:'auth_options'})}).then(r=>r.json()).then(data=>{enabled=!!data.providers?.google;toggle.title=enabled?'':'The administrator needs to configure Google OAuth.';if(!enabled){section.classList.add('qr-disabled');section.querySelector('small').textContent='Google login unavailable';}}).catch(()=>{toggle.title='Could not query the provider.';});
})();




