const form=document.querySelector('#authForm'),box=document.querySelector('#message'),params=new URLSearchParams(location.search);
const safeReturn=()=>{const candidate=params.get('next')||sessionStorage.getItem('MedusaPostLoginPath')||'/dashboard';try{const url=new URL(candidate,location.origin);return url.origin===location.origin&&(['/dashboard','/Store','/multiloader','/multiloader/'].includes(url.pathname))?(url.pathname==='/multiloader'?'/multiloader/':url.pathname)+url.search+url.hash:'/dashboard';}catch{return '/dashboard';}};
if(params.has('next'))sessionStorage.setItem('MedusaPostLoginPath',safeReturn());
const discordVerificationStyles=document.createElement('link');discordVerificationStyles.rel='stylesheet';discordVerificationStyles.href='/discord-verification.css?v=20261016-2';document.head.append(discordVerificationStyles);
let exchangeCode=new URLSearchParams(location.hash.slice(1)).get('oauth_code')||sessionStorage.getItem('MedusaGooglePending');
if(exchangeCode)history.replaceState(null,'',location.pathname+location.search);
function message(text){box.hidden=false;box.textContent=text;}
async function call(action,payload={}){const res=await fetch('/api/auth',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action,...payload})});const data=await res.json();if(!res.ok)throw new Error(data.message);return data;}
function mountTurnstile(options){if(!options.turnstile||!options.turnstileSiteKey||form.querySelector('.cf-turnstile'))return;const widget=document.createElement('div');widget.className='cf-turnstile';widget.dataset.sitekey=options.turnstileSiteKey;widget.dataset.action='auth';form.querySelector('button[type="submit"]')?.before(widget);const load=()=>{if(window.turnstile&&!widget.dataset.widget){widget.dataset.widget=window.turnstile.render(widget,{sitekey:widget.dataset.sitekey,size:'flexible',action:'auth',callback:token=>{let input=form.querySelector('[name="turnstileToken"]');if(!input){input=document.createElement('input');input.type='hidden';input.name='turnstileToken';form.append(input);}input.value=token;},'expired-callback':()=>{const input=form.querySelector('[name="turnstileToken"]');if(input)input.value='';},'error-callback':()=>{const input=form.querySelector('[name="turnstileToken"]');if(input)input.value='';}});}};if(window.turnstile){load();return;}let script=document.querySelector('script[data-Medusa-turnstile]');if(!script){script=document.createElement('script');script.src='https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';script.async=true;script.defer=true;script.dataset.MedusaTurnstile='1';script.onload=load;document.head.append(script);}else script.addEventListener('load',load,{once:true});}
function entered(data){sessionStorage.removeItem('MedusaGooglePending');if(window.MedusaSession)window.MedusaSession.set(data.token,data.expiresAt);else sessionStorage.setItem('auroraToken',data.token);if(exchangeCode){showSocialCompletion();return;}const target=safeReturn();sessionStorage.removeItem('MedusaPostLoginPath');location.href=target;}
function showDiscordVerification(error=''){
 form.hidden=true;document.querySelector('.social-auth')?.setAttribute('hidden','');document.querySelector('#recoverButton')?.setAttribute('hidden','');document.querySelector('.auth-bottom')?.setAttribute('hidden','');
 const card=document.querySelector('.discord-verification')||document.createElement('section');
 card.className='discord-verification';
 card.innerHTML='<div class="discord-verification-banner"></div><img class="discord-verification-logo" src="/assets/brand/Medusa-logo.png" alt="Medusa"><h3>Google authenticated</h3><p class="discord-verification-lead">Your Google account has been confirmed securely.</p><ol class="discord-verification-steps" aria-label="Authentication steps"><li class="complete"><span>✓</span><small>Google</small></li><li class="current"><span class="discord-verification-spinner"></span><small>Discord</small></li><li><span>3</span><small>Done</small></li></ol><p class="discord-verification-secure"><span aria-hidden="true">♙</span> Next step: authorize Discord</p><p class="discord-verification-error" role="status"></p><button type="button" class="button discord-verification-button">Continue to Discord <span>→</span></button><small class="discord-verification-note">Login only finishes after this authorization. It confirms your email and protects your Medusa account.</small><button type="button" class="discord-verification-restart">Restart with Google</button>';
 if(!card.isConnected)document.querySelector('.auth-card').append(card);
 document.querySelector('.auth-card > h2').hidden=true;document.querySelector('.auth-card > p').hidden=true;
 card.querySelector('.discord-verification-restart').addEventListener('click',()=>{sessionStorage.removeItem('MedusaGooglePending');location.href='/login';});
 card.querySelector('.discord-verification-button').addEventListener('click',async()=>{const button=card.querySelector('.discord-verification-button'),status=card.querySelector('.discord-verification-error');button.disabled=true;button.innerHTML='<span class="discord-verification-spinner"></span> Opening authorization…';status.textContent='';try{const out=await call('oauth_discord_start',{exchangeCode});if(!out.url)throw new Error('Could not start Discord authorization.');location.assign(out.url);}catch(e){status.textContent=e.message||'Could not connect to Discord. Please try again.';button.disabled=false;button.textContent='Try again →';}});
 card.querySelector('.discord-verification-error').textContent=error;card.hidden=false;
}
function showGoogleProgress(redirectUrl){
 form.hidden=true;document.querySelector('.social-auth')?.setAttribute('hidden','');document.querySelector('#recoverButton')?.setAttribute('hidden','');document.querySelector('.auth-bottom')?.setAttribute('hidden','');
 const card=document.createElement('section');card.className='discord-verification';card.innerHTML='<div class="discord-verification-banner"></div><img class="discord-verification-logo" src="/assets/brand/Medusa-logo.png" alt="Medusa"><h3>Connecting to Google</h3><p class="discord-verification-lead">Authentication will be done on a secure Google page.</p><ol class="discord-verification-steps" aria-label="Authentication steps"><li class="current"><span class="discord-verification-spinner"></span><small>Google</small></li><li><span>2</span><small>Discord</small></li><li><span>3</span><small>Done</small></li></ol><p class="discord-verification-secure"><span aria-hidden="true">♙</span> Secure redirect</p><p class="discord-verification-error" role="status"></p>';
 document.querySelector('.auth-card > h2').hidden=true;document.querySelector('.auth-card > p').hidden=true;document.querySelector('.auth-card > .eyebrow')?.setAttribute('hidden','');document.querySelector('.auth-card').append(card);
 window.setTimeout(()=>location.assign(redirectUrl),650);
}
function showDiscordProgress(redirectUrl){
 form.hidden=true;document.querySelector('.social-auth')?.setAttribute('hidden','');document.querySelector('#recoverButton')?.setAttribute('hidden','');document.querySelector('.auth-bottom')?.setAttribute('hidden','');
 const card=document.createElement('section');card.className='discord-verification';card.innerHTML='<div class="discord-verification-banner"></div><img class="discord-verification-logo" src="/assets/brand/Medusa-logo.png" alt="Medusa"><h3>Connecting to Discord</h3><p class="discord-verification-lead">We will confirm your identity and account authorization.</p><ol class="discord-verification-steps" aria-label="Authentication steps"><li class="current"><span class="discord-verification-spinner"></span><small>Discord</small></li><li><span>2</span><small>Account</small></li><li><span>3</span><small>Done</small></li></ol><p class="discord-verification-secure"><span aria-hidden="true">♙</span> Secure redirect</p><p class="discord-verification-error" role="status"></p>';
 document.querySelector('.auth-card > h2').hidden=true;document.querySelector('.auth-card > p').hidden=true;document.querySelector('.auth-card > .eyebrow')?.setAttribute('hidden','');document.querySelector('.auth-card').append(card);
 window.setTimeout(()=>location.assign(redirectUrl),650);
}
function showSocialCompletion(){
 const provider=sessionStorage.getItem('MedusaOAuthProvider')||'google';sessionStorage.removeItem('MedusaOAuthProvider');
 form.hidden=true;document.querySelector('.social-auth')?.setAttribute('hidden','');document.querySelector('#recoverButton')?.setAttribute('hidden','');document.querySelector('.auth-bottom')?.setAttribute('hidden','');
 const google=provider==='google',first=google?'Google':'Discord',second=google?'Discord':'Account';
 const card=document.createElement('section');card.className='discord-verification social-complete';card.innerHTML=`<div class="discord-verification-banner"></div><img class="discord-verification-logo" src="/assets/brand/Medusa-logo.png" alt="Medusa"><h3>Access confirmed</h3><p class="discord-verification-lead">Your Medusa account has been authenticated and is ready.</p><ol class="discord-verification-steps" aria-label="Completed steps"><li class="complete"><span>✓</span><small>${first}</small></li><li class="complete"><span>✓</span><small>${second}</small></li><li class="current"><span>✓</span><small>Done</small></li></ol><p class="discord-verification-secure"><span aria-hidden="true">✓</span> Signing in to the platform…</p><p class="discord-verification-error" role="status"></p>`;
 document.querySelector('.auth-card > h2').hidden=true;document.querySelector('.auth-card > p').hidden=true;document.querySelector('.auth-card > .eyebrow')?.setAttribute('hidden','');document.querySelector('.auth-card').append(card);
 window.setTimeout(()=>{const target=safeReturn();sessionStorage.removeItem('MedusaPostLoginPath');location.assign(target);},900);
}
async function finishSocial(code,username){
 const data=await call('oauth_complete',{exchangeCode,code,username});
 if(data.token){entered(data);return;}
 if(data.requiresDiscord){sessionStorage.setItem('MedusaGooglePending',exchangeCode);showDiscordVerification();return;}
 if(data.qrApproved){form.hidden=true;document.querySelector('.social-auth')?.setAttribute('hidden','');document.querySelector('#recoverButton')?.setAttribute('hidden','');document.querySelector('.auth-bottom')?.setAttribute('hidden','');document.querySelector('h2').textContent='Access authorized';message('Authorization complete. Medusa is connecting your account.');return;}
 if(data.requiresUsername){form.dataset.action='oauth_complete';for(const name of ['password','code']){const input=form.querySelector(`[name=${name}]`);if(input){input.required=false;input.closest('label').hidden=true;}}const label=form.querySelector('[name=username]').closest('label');label.querySelector('span')?.remove();label.firstChild.textContent='Confirm or edit your username';const input=form.querySelector('[name=username]');input.value=data.suggestedName||'';input.placeholder='e.g. MedusaPlayer';input.autocomplete='username';input.required=true;input.minLength=4;input.maxLength=32;input.pattern='[A-Za-z0-9_.-]{4,32}';input.focus();document.querySelector('h2').textContent='What should we call you?';message(data.suggestedName?'We suggested your username. You can change it before continuing.':'Choose a name between 4 and 32 characters for your Medusa account.');return;}
 if(data.requiresTotp){form.dataset.action='oauth_complete';for(const name of ['username','password']){const input=form.querySelector(`[name=${name}]`);if(input){input.required=false;input.closest('label').hidden=true;}}const input=form.querySelector('[name=code]');input.required=true;input.focus();document.querySelector('h2').textContent='Confirm your second factor';message('Your account is protected by two-factor authentication. Enter the authenticator code.');}
}
if(params.has('reset')){form.dataset.action='reset_password';document.querySelector('h2').textContent='Reset password';form.querySelector('[name=username]').closest('label').remove();form.querySelector('[name=password]').minLength=8;form.querySelector('button').textContent='Save new password';}
if(form.dataset.action==='login'&&params.has('registered')){try{const draft=JSON.parse(sessionStorage.getItem('MedusaRegistrationDraft')||'null');sessionStorage.removeItem('MedusaRegistrationDraft');if(draft&&typeof draft.username==='string'&&typeof draft.password==='string'){form.elements.username.value=draft.username;form.elements.password.value=draft.password;message('Account created successfully. Check your details and sign in.');}}catch{sessionStorage.removeItem('MedusaRegistrationDraft');}history.replaceState(null,'',location.pathname);}
if(params.has('oauthErrorr')){const error=params.get('oauthErrorr');if(exchangeCode&&sessionStorage.getItem('MedusaGooglePending'))showDiscordVerification(error);else message(error);history.replaceState(null,'',location.pathname);}
form.addEventListener('submit',async event=>{if(form.dataset.action!=='register')return;event.preventDefault();event.stopImmediatePropagation();const button=form.querySelector('button[type=submit]')||form.querySelector('button');button.disabled=true;try{const credentials={username:form.elements.username.value,password:form.elements.password.value};await call('register',{...Object.fromEntries(new FormData(form))});sessionStorage.setItem('MedusaRegistrationDraft',JSON.stringify(credentials));location.href='/login?registered=1';}catch(e){message(e.message||'Could not create the account.');const widget=form.querySelector('.cf-turnstile');if(window.turnstile&&widget?.dataset.widget)window.turnstile.reset(widget.dataset.widget);}finally{button.disabled=false;}},{capture:true});
form.addEventListener('submit',async event=>{event.preventDefault();const button=form.querySelector('button[type=submit]')||form.querySelector('button');button.disabled=true;try{if(form.dataset.action==='oauth_complete'){await finishSocial(exchangeCode,form.elements.username.value);return;}const data=await call(form.dataset.action,{...Object.fromEntries(new FormData(form)),resetToken:params.get('reset')});if(data.token)entered(data);else{message(data.message);if(form.dataset.action==='login'&&data.requiresTotp){form.querySelector('[name="code"]')?.focus();if(form.elements.turnstileToken)form.elements.turnstileToken.value='';const widget=form.querySelector('.cf-turnstile');if(window.turnstile&&widget?.dataset.widget)window.turnstile.reset(widget.dataset.widget);}else if(form.dataset.action==='login'){const username=form.elements.username.value;form.reset();if(username)form.elements.username.value=username;const widget=form.querySelector('.cf-turnstile');if(window.turnstile&&widget?.dataset.widget)window.turnstile.reset(widget.dataset.widget);}}}catch(e){message(e.message||'Could not connect.');const widget=form.querySelector('.cf-turnstile');if(window.turnstile&&widget?.dataset.widget)window.turnstile.reset(widget.dataset.widget);}finally{button.disabled=false;}});
document.querySelector('#recoverButton')?.addEventListener('click',async()=>{const email=prompt('What is your registered email?');if(!email)return;const widget=form.querySelector('.cf-turnstile'),turnstileToken=form.elements.turnstileToken?.value;try{if(widget&&!turnstileToken)throw new Error('Complete the Cloudflare verification before recovering your password.');message((await call('recover',{email,turnstileToken})).message);if(window.turnstile&&widget?.dataset.widget)window.turnstile.reset(widget.dataset.widget);}catch(e){message(e.message);if(window.turnstile&&widget?.dataset.widget)window.turnstile.reset(widget.dataset.widget);}});
if(!params.has('reset')){
 const social=document.createElement('div');social.className='social-auth';social.innerHTML='<div class="auth-divider"><span>or sign in with your account</span></div><div class="social-buttons"><button type="button" class="social-button google-auth" data-social="google" disabled><svg class="provider-icon" viewBox="0 0 48 48" aria-hidden="true"><path fill="#4285F4" d="M43.6 24.5c0-1.4-.1-2.8-.4-4.1H24v7.8h11a9.4 9.4 0 0 1-4.1 6.2v5h6.7c3.9-3.6 6-8.8 6-14.9Z"/><path fill="#34A853" d="M24 44c5.5 0 10.1-1.8 13.5-4.8l-6.7-5c-1.9 1.3-4.1 2-6.8 2-5.2 0-9.6-3.5-11.2-8.2H5.9v5.2A20 20 0 0 0 24 44Z"/><path fill="#FBBC05" d="M12.8 28a12 12 0 0 1 0-7.9v-5.2H5.9a20 20 0 0 0 0 18.3l6.9-5.2Z"/><path fill="#EA4335" d="M24 11.9c3 0 5.7 1 7.8 3.1l5.9-5.9C34.1 5.8 29.5 4 24 4A20 20 0 0 0 5.9 14.9l6.9 5.2c1.6-4.7 6-8.2 11.2-8.2Z"/></svg><span>Continue with Google</span><b aria-hidden="true">↗</b></button><button type="button" class="social-button discord-auth" data-social="discord" disabled><svg class="provider-icon" viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M19.7 5.1a18 18 0 0 0-4.5-1.4l-.6 1.2a16.7 16.7 0 0 0-5.2 0l-.6-1.2a18 18 0 0 0-4.5 1.4C1.5 9.3.7 13.4 1.1 17.4a18 18 0 0 0 5.5 2.8l1.2-1.9-1.9-.9.5-.4a12.8 12.8 0 0 0 11.2 0l.5.4-1.9.9 1.2 1.9a18 18 0 0 0 5.5-2.8c.5-4.6-.8-8.7-3.2-12.3ZM8.8 14.6c-1.1 0-1.9-1-1.9-2.2s.9-2.2 1.9-2.2 1.9 1 1.9 2.2-.8 2.2-1.9 2.2Zm6.4 0c-1.1 0-1.9-1-1.9-2.2s.9-2.2 1.9-2.2 1.9 1 1.9 2.2-.8 2.2-1.9 2.2Z"/></svg><span>Continue with Discord</span><b aria-hidden="true">↗</b></button></div><small class="social-config" id="socialConfig">Checking login options…</small>';
 form.after(social);if(form.hidden)social.hidden=true;call('auth_options').then(out=>{for(const button of social.querySelectorAll('[data-social]')){button.disabled=!out.providers[button.dataset.social];button.title=button.disabled?'The administrator needs to configure this provider.':'';}social.querySelector('#socialConfig').textContent=form.dataset.action==='register'?'To create an account, choose Google and confirm Discord, or start directly via Discord.':'Your provider password is not shared with Medusa.';if(form.dataset.action==='register'&&out.discordRequired)form.hidden=true;mountTurnstile(out);}).catch(()=>{social.querySelector('#socialConfig').textContent='Could not query login providers.';});
 social.onclick=e=>{const button=e.target.closest('[data-social]');if(!button||button.disabled)return;const provider=button.dataset.social;sessionStorage.setItem('MedusaOAuthProvider',provider);const target=`/api/auth?oauth=${provider}&stage=start&t=${Date.now().toString(36)}`;if(provider==='google')showGoogleProgress(target);else showDiscordProgress(target);};
}
if(params.has('reset'))call('auth_options').then(mountTurnstile).catch(()=>{});
if(exchangeCode&&!params.has('oauthErrorr'))finishSocial().catch(e=>message(e.message));
if(location.hash==='#preview'){
 history.replaceState(null,'',location.pathname);
 fetch('/api/preview-session',{method:'POST',headers:{'Content-Type':'application/json'}}).then(async response=>{const out=await response.json();if(!response.ok||!out.token)throw new Error(out.message||'Admin preview is not available on this server.');entered(out);}).catch(e=>message(e.message));
}
const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)');
const periods = [
  { from: 5, to: 12, greeting: 'Good morning', eyebrow: 'GOOD MORNING · A NEW DAY BEGINS', messages: [
    'May your day start light and bring good discoveries.', 'A new day, new possibilities. Great to have you here.', 'Start at your own pace: your Medusa space is ready.', 'May today bring great ideas, great connections, and time for yourself.', 'Each day opens a new opportunity. Make the most of yours.', 'A good start can change the rest of the day. Let\'s go?', 'Take a deep breath: today can be a great day too.'
  ] },
  { from: 12, to: 18, greeting: 'Good afternoon', eyebrow: 'GOOD AFTERNOON · KEEP YOUR PACE', messages: [
    'May the second half of your day bring good news.', 'A pause, a new idea and your next step.', 'There is still plenty of good things to happen today.', 'Your afternoon deserves a good connection. Come in and make yourself at home.', 'Pick up where you left off. We\'re here.', 'May your afternoon be productive, calm, and full of good surprises.', 'One step at a time still goes a long way.'
  ] },
  { from: 18, to: 24, greeting: 'Good evening', eyebrow: 'GOOD EVENING · GREAT TO HAVE YOU HERE', messages: [
    'Slow down, explore and enjoy your space.', 'May your evening end with a good discovery.', 'Your space is ready whenever you want to continue.', 'Close the day calmly. More tomorrow.', 'A good evening also goes well with new ideas.', 'Thanks for stopping by. Make this space your own.', 'May the rest of the evening be light and your way.'
  ] },
  { from: 0, to: 5, greeting: 'Good evening', eyebrow: 'GOOD EVENING · YOUR SPACE IS OPEN', messages: [
    'Still up? Come in calmly and make yourself at home.', 'Your Medusa space is here whenever you need it.', 'May this moment bring a quiet pause.', 'No rush: pick up where you left off.', 'A good idea can come at any time.', 'Take care of your time. We\'re here when you\'re back.', 'Welcome. Take a break and enjoy your space.'
  ] }
];
const updateDailyWelcome = () => {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Sao_Paulo', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', hourCycle: 'h23'
  }).formatToParts(new Date());
  const part = type => Number(parts.find(item => item.type === type)?.value || 0);
  const hour = part('hour'), year = part('year'), month = part('month'), day = part('day');
  const dayOfYear = Math.floor((Date.UTC(year, month - 1, day) - Date.UTC(year, 0, 0)) / 86400000);
  const period = periods.find(item => hour >= item.from && hour < item.to) || periods[3];
  document.querySelectorAll('[data-auth-greeting]').forEach(node => node.textContent = period.eyebrow);
  document.querySelectorAll('[data-auth-title]').forEach(node => node.textContent = period.greeting);
  document.querySelectorAll('[data-auth-daily]').forEach(node => node.textContent = period.messages[dayOfYear % period.messages.length]);
};
updateDailyWelcome();
setInterval(updateDailyWelcome, 60_000);

const slides = [
  { slot: 'library', kicker: '01 / LIBRARY', title: 'Your products, all in one place.', copy: 'Access your library with clarity and ease.' },
  { slot: 'updates', kicker: '02 / UPDATES', title: 'Follow what\'s coming next.', copy: 'Stay up to date with Medusa news.' },
  { slot: 'support', kicker: '03 / SUPPORT', title: 'Count on us.', copy: 'Find help whenever you need it.' }
];
for (const gallery of document.querySelectorAll('[data-auth-gallery]')) {
  const image = gallery.querySelector('[data-auth-gallery-image]');
  const kicker = gallery.querySelector('[data-auth-gallery-kicker]');
  const title = gallery.querySelector('[data-auth-gallery-title]');
  const copy = gallery.querySelector('[data-auth-gallery-copy]');
  const count = gallery.querySelector('[data-auth-count]');
  const prev = gallery.querySelector('[data-auth-prev]');
  const next = gallery.querySelector('[data-auth-next]');
  let index = 0, timer = 0;
  const show = value => {
    index = (value + slides.length) % slides.length;
    const slide = slides[index];
    kicker.textContent = slide.kicker; title.textContent = slide.title; copy.textContent = slide.copy;
    count.textContent = `${String(index + 1).padStart(2, '0')} / ${String(slides.length).padStart(2, '0')}`;
    image.hidden = true; image.removeAttribute('src'); gallery.querySelector('.auth-gallery-art').classList.remove('has-auth-image');
    const url = window.MedusaShowcaseImages?.[slide.slot];
    if (url) { image.onload = () => { image.hidden = false; gallery.querySelector('.auth-gallery-art').classList.add('has-auth-image'); }; image.onerror = () => { image.hidden = true; gallery.querySelector('.auth-gallery-art').classList.remove('has-auth-image'); }; image.src = url; }
  };
  const restart = () => { clearInterval(timer); if (!reduceMotion.matches) timer = setInterval(() => show(index + 1), 7000); };
  prev.addEventListener('click', () => { show(index - 1); restart(); });
  next.addEventListener('click', () => { show(index + 1); restart(); });
  gallery.addEventListener('mouseenter', () => clearInterval(timer));
  gallery.addEventListener('mouseleave', restart);
  gallery.addEventListener('focusin', () => clearInterval(timer));
  gallery.addEventListener('focusout', event => { if (!gallery.contains(event.relatedTarget)) restart(); });
  gallery.addEventListener('keydown', event => { if (event.key === 'ArrowRight') { show(index + 1); restart(); } if (event.key === 'ArrowLeft') { show(index - 1); restart(); } });
  window.addEventListener('Medusa-showcase-ready', () => show(index));
  show(0); restart();
}
fetch('/api/auth?showcase=1', { cache: 'no-store' }).then(response => response.ok ? response.json() : null).then(payload => {
  window.MedusaShowcaseImages = payload?.images || {};
  window.dispatchEvent(new Event('Medusa-showcase-ready'));
}).catch(() => { window.MedusaShowcaseImages = {}; });


