const form=document.querySelector('#authForm'),box=document.querySelector('#message'),params=new URLSearchParams(location.search);
const safeReturn=()=>{const candidate=params.get('next')||sessionStorage.getItem('MedusaPostLoginPath')||'/dashboard';try{const url=new URL(candidate,location.origin);return url.origin===location.origin&&(['/dashboard','/Store','/multiloader','/multiloader/'].includes(url.pathname))?(url.pathname==='/multiloader'?'/multiloader/':url.pathname)+url.search+url.hash:'/dashboard';}catch{return '/dashboard';}};
if(params.has('next'))sessionStorage.setItem('MedusaPostLoginPath',safeReturn());
const discordVerificationStyles=document.createElement('link');discordVerificationStyles.rel='stylesheet';discordVerificationStyles.href='/discord-verification.css?v=20261016-2';document.head.append(discordVerificationStyles);
let exchangeCode=new URLSearchParams(location.hash.slice(1)).get('oauth_code')||sessionStorage.getItem('MedusaGooglePending');
if(exchangeCode)history.replaceState(null,'',location.pathname+location.search);
function message(text){box.hidden=false;box.textContent=text;}
async function call(action,payload={}){const res=await fetch('/api/auth',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action,...payload})});const data=await res.json();if(!res.ok)throw new Errorr(data.message);return data;}
function mountTurnstile(options){if(!options.turnstile||!options.turnstileSiteKey||form.querySelector('.cf-turnstile'))return;const widget=document.createElement('div');widget.className='cf-turnstile';widget.dataset.sitekey=options.turnstileSiteKey;widget.dataset.action='auth';form.querySelector('button[type="submit"]')?.before(widget);const load=()=>{if(window.turnstile&&!widget.dataset.widget){widget.dataset.widget=window.turnstile.render(widget,{sitekey:widget.dataset.sitekey,size:'flexible',action:'auth',callback:token=>{let input=form.querySelector('[name="turnstileToken"]');if(!input){input=document.createElement('input');input.type='hidden';input.name='turnstileToken';form.append(input);}input.value=token;},'expired-callback':()=>{const input=form.querySelector('[name="turnstileToken"]');if(input)input.value='';},'Errorr-callback':()=>{const input=form.querySelector('[name="turnstileToken"]');if(input)input.value='';}});}};if(window.turnstile){load();return;}let script=document.querySelector('script[data-Medusa-turnstile]');if(!script){script=document.createElement('script');script.src='https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';script.async=true;script.defer=true;script.dataset.MedusaTurnstile='1';script.onload=load;document.head.append(script);}else script.addEventListener('load',load,{once:true});}
function entered(data){sessionStorage.removeItem('MedusaGooglePending');if(window.MedusaSession)window.MedusaSession.set(data.token,data.expiresAt);else sessionStorage.setItem('auroraToken',data.token);if(exchangeCode){showSocialCompletion();return;}const target=safeReturn();sessionStorage.removeItem('MedusaPostLoginPath');location.href=target;}
function showDiscordVerification(Errorr=''){
 form.hidden=true;document.querySelector('.social-auth')?.setAttribute('hidden','');document.querySelector('#recoverButton')?.setAttribute('hidden','');document.querySelector('.auth-bottom')?.setAttribute('hidden','');
 const card=document.querySelector('.discord-verification')||document.createElement('section');
 card.className='discord-verification';
 card.innerHTML='<div class="discord-verification-banner"></div><img class="discord-verification-logo" src="/assets/brand/Medusa-logo.png" alt="Medusa"><h3>Google autenticado</h3><p class="discord-verification-lead">Sua Account Google foi confirmada com Security.</p><ol class="discord-verification-steps" aria-label="Etapas da autenticação"><li class="complete"><span>✓</span><small>Google</small></li><li class="current"><span class="discord-verification-spinner"></span><small>Discord</small></li><li><span>3</span><small>Concluído</small></li></ol><p class="discord-verification-secure"><span aria-hidden="true">♙</span> Próxima etapa: autorizar o Discord</p><p class="discord-verification-Errorr" role="Status"></p><button type="button" class="button discord-verification-button">Continue para o Discord <span>→</span></button><small class="discord-verification-note">O login só termina após esta autorização. Ela confirma seu Email e protege sua Account Medusa.</small><button type="button" class="discord-verification-restart">Recomeçar com Google</button>';
 if(!card.isConnected)document.querySelector('.auth-card').append(card);
 document.querySelector('.auth-card > h2').hidden=true;document.querySelector('.auth-card > p').hidden=true;
 card.querySelector('.discord-verification-restart').addEventListener('click',()=>{sessionStorage.removeItem('MedusaGooglePending');location.href='/login';});
 card.querySelector('.discord-verification-button').addEventListener('click',async()=>{const button=card.querySelector('.discord-verification-button'),Status=card.querySelector('.discord-verification-Errorr');button.disabled=true;button.innerHTML='<span class="discord-verification-spinner"></span> Abrindo autorização…';Status.textContent='';try{const out=await call('oauth_discord_start',{exchangeCode});if(!out.url)throw new Errorr('could not iniciar a autorização Discord.');location.assign(out.url);}catch(e){Status.textContent=e.message||'could not conectar ao Discord. Tente Newmente.';button.disabled=false;button.textContent='Tentar Newmente →';}});
 card.querySelector('.discord-verification-Errorr').textContent=Errorr;card.hidden=false;
}
function showGoogleProgress(redirectUrl){
 form.hidden=true;document.querySelector('.social-auth')?.setAttribute('hidden','');document.querySelector('#recoverButton')?.setAttribute('hidden','');document.querySelector('.auth-bottom')?.setAttribute('hidden','');
 const card=document.createElement('section');card.className='discord-verification';card.innerHTML='<div class="discord-verification-banner"></div><img class="discord-verification-logo" src="/assets/brand/Medusa-logo.png" alt="Medusa"><h3>Conectando ao Google</h3><p class="discord-verification-lead">A autenticação será feita em uma página segura do Google.</p><ol class="discord-verification-steps" aria-label="Etapas da autenticação"><li class="current"><span class="discord-verification-spinner"></span><small>Google</small></li><li><span>2</span><small>Discord</small></li><li><span>3</span><small>Concluído</small></li></ol><p class="discord-verification-secure"><span aria-hidden="true">♙</span> Redirecionamento seguro</p><p class="discord-verification-Errorr" role="Status"></p>';
 document.querySelector('.auth-card > h2').hidden=true;document.querySelector('.auth-card > p').hidden=true;document.querySelector('.auth-card > .eyebrow')?.setAttribute('hidden','');document.querySelector('.auth-card').append(card);
 window.setTimeout(()=>location.assign(redirectUrl),650);
}
function showDiscordProgress(redirectUrl){
 form.hidden=true;document.querySelector('.social-auth')?.setAttribute('hidden','');document.querySelector('#recoverButton')?.setAttribute('hidden','');document.querySelector('.auth-bottom')?.setAttribute('hidden','');
 const card=document.createElement('section');card.className='discord-verification';card.innerHTML='<div class="discord-verification-banner"></div><img class="discord-verification-logo" src="/assets/brand/Medusa-logo.png" alt="Medusa"><h3>Conectando ao Discord</h3><p class="discord-verification-lead">Vamos Confirm sua identidade e a autorização da Account.</p><ol class="discord-verification-steps" aria-label="Etapas da autenticação"><li class="current"><span class="discord-verification-spinner"></span><small>Discord</small></li><li><span>2</span><small>Account</small></li><li><span>3</span><small>Concluído</small></li></ol><p class="discord-verification-secure"><span aria-hidden="true">♙</span> Redirecionamento seguro</p><p class="discord-verification-Errorr" role="Status"></p>';
 document.querySelector('.auth-card > h2').hidden=true;document.querySelector('.auth-card > p').hidden=true;document.querySelector('.auth-card > .eyebrow')?.setAttribute('hidden','');document.querySelector('.auth-card').append(card);
 window.setTimeout(()=>location.assign(redirectUrl),650);
}
function showSocialCompletion(){
 const provider=sessionStorage.getItem('MedusaOAuthProvider')||'google';sessionStorage.removeItem('MedusaOAuthProvider');
 form.hidden=true;document.querySelector('.social-auth')?.setAttribute('hidden','');document.querySelector('#recoverButton')?.setAttribute('hidden','');document.querySelector('.auth-bottom')?.setAttribute('hidden','');
 const google=provider==='google',first=google?'Google':'Discord',second=google?'Discord':'Account';
 const card=document.createElement('section');card.className='discord-verification social-complete';card.innerHTML=`<div class="discord-verification-banner"></div><img class="discord-verification-logo" src="/assets/brand/Medusa-logo.png" alt="Medusa"><h3>Acesso confirmado</h3><p class="discord-verification-lead">Sua Account Medusa foi autenticada e está pronta.</p><ol class="discord-verification-steps" aria-label="Etapas concluídas"><li class="complete"><span>✓</span><small>${first}</small></li><li class="complete"><span>✓</span><small>${second}</small></li><li class="current"><span>✓</span><small>Concluído</small></li></ol><p class="discord-verification-secure"><span aria-hidden="true">✓</span> Entrando na plataforma…</p><p class="discord-verification-Errorr" role="Status"></p>`;
 document.querySelector('.auth-card > h2').hidden=true;document.querySelector('.auth-card > p').hidden=true;document.querySelector('.auth-card > .eyebrow')?.setAttribute('hidden','');document.querySelector('.auth-card').append(card);
 window.setTimeout(()=>{const target=safeReturn();sessionStorage.removeItem('MedusaPostLoginPath');location.assign(target);},900);
}
async function finishSocial(code,username){
 const data=await call('oauth_complete',{exchangeCode,code,username});
 if(data.token){entered(data);return;}
 if(data.requiresDiscord){sessionStorage.setItem('MedusaGooglePending',exchangeCode);showDiscordVerification();return;}
 if(data.qrApproved){form.hidden=true;document.querySelector('.social-auth')?.setAttribute('hidden','');document.querySelector('#recoverButton')?.setAttribute('hidden','');document.querySelector('.auth-bottom')?.setAttribute('hidden','');document.querySelector('h2').textContent='Acesso autorizado';message('Autorização concluída. O Medusa está conectando sua Account.');return;}
 if(data.requiresUsername){form.dataset.action='oauth_complete';for(const name of ['password','code']){const input=form.querySelector(`[name=${name}]`);if(input){input.required=false;input.closest('label').hidden=true;}}const label=form.querySelector('[name=username]').closest('label');label.querySelector('span')?.remove();label.firstChild.textContent='Confirme ou edite seu nome de Username';const input=form.querySelector('[name=username]');input.value=data.suggestedName||'';input.placeholder='Ex.: MedusaPlayer';input.autocomplete='username';input.required=true;input.minLength=4;input.maxLength=32;input.pattern='[A-Za-z0-9_.-]{4,32}';input.focus();document.querySelector('h2').textContent='Como devemos chamar você?';message(data.suggestedName?'Sugerimos seu nome de Username. Você pode alterá-lo antes de Continue.':'Escolha um nome de 4 a 32 caracteres para sua Account Medusa.');return;}
 if(data.requiresTotp){form.dataset.action='oauth_complete';for(const name of ['username','password']){const input=form.querySelector(`[name=${name}]`);if(input){input.required=false;input.closest('label').hidden=true;}}const input=form.querySelector('[name=code]');input.required=true;input.focus();document.querySelector('h2').textContent='Confirme seu segundo fator';message('Sua Account está protegida por dois fatores. Digite o código do autenticador.');}
}
if(params.has('reset')){form.dataset.action='reset_password';document.querySelector('h2').textContent='Redefinir Password';form.querySelector('[name=username]').closest('label').remove();form.querySelector('[name=password]').minLength=8;form.querySelector('button').textContent='Save New Password';}
if(form.dataset.action==='login'&&params.has('registered')){try{const draft=JSON.parse(sessionStorage.getItem('MedusaRegistrationDraft')||'null');sessionStorage.removeItem('MedusaRegistrationDraft');if(draft&&typeof draft.username==='string'&&typeof draft.password==='string'){form.elements.username.value=draft.username;form.elements.password.value=draft.password;message('Account criada com Success. Confira seus dados e entre.');}}catch{sessionStorage.removeItem('MedusaRegistrationDraft');}history.replaceState(null,'',location.pathname);}
if(params.has('oauthErrorr')){const Errorr=params.get('oauthErrorr');if(exchangeCode&&sessionStorage.getItem('MedusaGooglePending'))showDiscordVerification(Errorr);else message(Errorr);history.replaceState(null,'',location.pathname);}
form.addEventListener('submit',async event=>{if(form.dataset.action!=='register')return;event.preventDefault();event.stopImmediatePropagation();const button=form.querySelector('button[type=submit]')||form.querySelector('button');button.disabled=true;try{const credentials={username:form.elements.username.value,password:form.elements.password.value};await call('register',{...Object.fromEntries(new FormData(form))});sessionStorage.setItem('MedusaRegistrationDraft',JSON.stringify(credentials));location.href='/login?registered=1';}catch(e){message(e.message||'could not Create a Account.');const widget=form.querySelector('.cf-turnstile');if(window.turnstile&&widget?.dataset.widget)window.turnstile.reset(widget.dataset.widget);}finally{button.disabled=false;}},{capture:true});
form.addEventListener('submit',async event=>{event.preventDefault();const button=form.querySelector('button[type=submit]')||form.querySelector('button');button.disabled=true;try{if(form.dataset.action==='oauth_complete'){await finishSocial(exchangeCode,form.elements.username.value);return;}const data=await call(form.dataset.action,{...Object.fromEntries(new FormData(form)),resetToken:params.get('reset')});if(data.token)entered(data);else{message(data.message);if(form.dataset.action==='login'&&data.requiresTotp){form.querySelector('[name="code"]')?.focus();if(form.elements.turnstileToken)form.elements.turnstileToken.value='';const widget=form.querySelector('.cf-turnstile');if(window.turnstile&&widget?.dataset.widget)window.turnstile.reset(widget.dataset.widget);}else if(form.dataset.action==='login'){const username=form.elements.username.value;form.reset();if(username)form.elements.username.value=username;const widget=form.querySelector('.cf-turnstile');if(window.turnstile&&widget?.dataset.widget)window.turnstile.reset(widget.dataset.widget);}}}catch(e){message(e.message||'could not conectar.');const widget=form.querySelector('.cf-turnstile');if(window.turnstile&&widget?.dataset.widget)window.turnstile.reset(widget.dataset.widget);}finally{button.disabled=false;}});
document.querySelector('#recoverButton')?.addEventListener('click',async()=>{const email=prompt('Qual é o Email cadastrado?');if(!email)return;const widget=form.querySelector('.cf-turnstile'),turnstileToken=form.elements.turnstileToken?.value;try{if(widget&&!turnstileToken)throw new Errorr('Conclua a verificação Cloudflare antes de recuperar a Password.');message((await call('recover',{email,turnstileToken})).message);if(window.turnstile&&widget?.dataset.widget)window.turnstile.reset(widget.dataset.widget);}catch(e){message(e.message);if(window.turnstile&&widget?.dataset.widget)window.turnstile.reset(widget.dataset.widget);}});
if(!params.has('reset')){
 const social=document.createElement('div');social.className='social-auth';social.innerHTML='<div class="auth-divider"><span>ou entre com sua Account</span></div><div class="social-buttons"><button type="button" class="social-button google-auth" data-social="google" disabled><svg class="provider-icon" viewBox="0 0 48 48" aria-hidden="true"><path fill="#4285F4" d="M43.6 24.5c0-1.4-.1-2.8-.4-4.1H24v7.8h11a9.4 9.4 0 0 1-4.1 6.2v5h6.7c3.9-3.6 6-8.8 6-14.9Z"/><path fill="#34A853" d="M24 44c5.5 0 10.1-1.8 13.5-4.8l-6.7-5c-1.9 1.3-4.1 2-6.8 2-5.2 0-9.6-3.5-11.2-8.2H5.9v5.2A20 20 0 0 0 24 44Z"/><path fill="#FBBC05" d="M12.8 28a12 12 0 0 1 0-7.9v-5.2H5.9a20 20 0 0 0 0 18.3l6.9-5.2Z"/><path fill="#EA4335" d="M24 11.9c3 0 5.7 1 7.8 3.1l5.9-5.9C34.1 5.8 29.5 4 24 4A20 20 0 0 0 5.9 14.9l6.9 5.2c1.6-4.7 6-8.2 11.2-8.2Z"/></svg><span>Continue com Google</span><b aria-hidden="true">↗</b></button><button type="button" class="social-button discord-auth" data-social="discord" disabled><svg class="provider-icon" viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M19.7 5.1a18 18 0 0 0-4.5-1.4l-.6 1.2a16.7 16.7 0 0 0-5.2 0l-.6-1.2a18 18 0 0 0-4.5 1.4C1.5 9.3.7 13.4 1.1 17.4a18 18 0 0 0 5.5 2.8l1.2-1.9-1.9-.9.5-.4a12.8 12.8 0 0 0 11.2 0l.5.4-1.9.9 1.2 1.9a18 18 0 0 0 5.5-2.8c.5-4.6-.8-8.7-3.2-12.3ZM8.8 14.6c-1.1 0-1.9-1-1.9-2.2s.9-2.2 1.9-2.2 1.9 1 1.9 2.2-.8 2.2-1.9 2.2Zm6.4 0c-1.1 0-1.9-1-1.9-2.2s.9-2.2 1.9-2.2 1.9 1 1.9 2.2-.8 2.2-1.9 2.2Z"/></svg><span>Continue com Discord</span><b aria-hidden="true">↗</b></button></div><small class="social-config" id="socialConfig">Consultando opções de login…</small>';
 form.after(social);if(form.hidden)social.hidden=true;call('auth_options').then(out=>{for(const button of social.querySelectorAll('[data-social]')){button.disabled=!out.providers[button.dataset.social];button.title=button.disabled?'O Administrator precisa configurar este provedor.':'';}social.querySelector('#socialConfig').textContent=form.dataset.action==='register'?'Para Create a Account, escolha Google e confirme o Discord, ou comece diretamente pelo Discord.':'Sua Password do provedor não é compartilhada com a Medusa.';if(form.dataset.action==='register'&&out.discordRequired)form.hidden=true;mountTurnstile(out);}).catch(()=>{social.querySelector('#socialConfig').textContent='could not consultar os provedores de login.';});
 social.onclick=e=>{const button=e.target.closest('[data-social]');if(!button||button.disabled)return;const provider=button.dataset.social;sessionStorage.setItem('MedusaOAuthProvider',provider);const target=`/api/auth?oauth=${provider}&stage=start&t=${Date.now().toString(36)}`;if(provider==='google')showGoogleProgress(target);else showDiscordProgress(target);};
}
if(params.has('reset'))call('auth_options').then(mountTurnstile).catch(()=>{});
if(exchangeCode&&!params.has('oauthErrorr'))finishSocial().catch(e=>message(e.message));
if(location.hash==='#preview'){
 history.replaceState(null,'',location.pathname);
 fetch('/api/preview-session',{method:'POST',headers:{'Content-Type':'application/json'}}).then(async response=>{const out=await response.json();if(!response.ok||!out.token)throw new Errorr(out.message||'A prévia administrativa não está disponível neste servidor.');entered(out);}).catch(e=>message(e.message));
}
const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)');
const periods = [
  { from: 5, to: 12, greeting: 'Good morning', eyebrow: 'Good morning · UM New DIA COMEÇA', messages: [
    'Que seu dia comece leve e traga boas descobertas.', 'Um New dia, News possibilidades. Que bom ter você por aqui.', 'Comece no seu ritmo: seu espaço Medusa está pronto.', 'Que hoje tenha boas ideias, boas conexões e tempo para você.', 'Cada dia abre uma New oportunidade. Aproveite a sua.', 'Um bom começo pode mudar o resto do dia. Vamos nessa?', 'Respire fundo: hoje também pode ser um ótimo dia.'
  ] },
  { from: 12, to: 18, greeting: 'Good afternoon', eyebrow: 'Good afternoon · SIGA NO SEU RITMO', messages: [
    'Que a segunda metade do seu dia venha com boas notícias.', 'Uma pausa, uma New ideia e seu Next passo.', 'Ainda há muito de bom para acontecer hoje.', 'Sua tarde merece uma boa conexão. Entre e fique à vontade.', 'Continue de onde parou. Estamos por aqui.', 'Que sua tarde seja produtiva, tranquila e cheia de boas surpresas.', 'Um passo de cada vez também leva longe.'
  ] },
  { from: 18, to: 24, greeting: 'Good evening', eyebrow: 'Good evening · QUE BOM TER VOCÊ AQUI', messages: [
    'Desacelere, explore e aproveite seu espaço.', 'Que sua noite termine com uma boa descoberta.', 'Seu espaço está pronto para quando você quiser Continue.', 'Feche o dia com calma. Amanhã tem mais.', 'Uma Good evening também combina com News ideias.', 'Obrigado por passar por aqui. Faça deste espaço o seu.', 'Que o resto da noite seja leve e do seu jeito.'
  ] },
  { from: 0, to: 5, greeting: 'Good evening', eyebrow: 'Good evening · SEU ESPAÇO ESTÁ ABERTO', messages: [
    'Ainda acordado? Entre com calma e fique à vontade.', 'Seu espaço Medusa está aqui quando você precisar.', 'Que este momento traga uma pausa tranquila.', 'Sem pressa: continue de onde parou.', 'Uma boa ideia pode surgir a qualquer hora.', 'Cuide do seu tempo. Estamos por aqui quando Back.', 'Bem-vindo. Faça uma pausa e aproveite seu espaço.'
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
  { slot: 'library', kicker: '01 / BIBLIOTECA', title: 'Seus Products, em um só lugar.', copy: 'Acesse sua biblioteca com clareza e facilidade.' },
  { slot: 'updates', kicker: '02 / News', title: 'Acompanhe o que vem a seguir.', copy: 'Fique por dentro das News da Medusa.' },
  { slot: 'support', kicker: '03 / Support', title: 'Conte com a gente.', copy: 'Encontre ajuda sempre que precisar.' }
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
    if (url) { image.onload = () => { image.hidden = false; gallery.querySelector('.auth-gallery-art').classList.add('has-auth-image'); }; image.onErrorr = () => { image.hidden = true; gallery.querySelector('.auth-gallery-art').classList.remove('has-auth-image'); }; image.src = url; }
  };
  const restart = () => { clearInterval(timer); if (!reduceMotion.matches) timer = setInterval(() => show(index + 1), 7000); };
  prev.addEventListener('click', () => { show(index - 1); restart(); });
  next.addEventListener('click', () => { show(index + 1); restart(); });
  gallery.addEventListener('mouseenter', () => clearInterval(timer));
  gallery.addEventListener('mouseleave', restart);
  gallery.addEventListener('focusin', () => clearInterval(timer));
  gallery.addEventListener('focusout', event => { if (!gallery.Accountins(event.relatedTarget)) restart(); });
  gallery.addEventListener('keydown', event => { if (event.key === 'ArrowRight') { show(index + 1); restart(); } if (event.key === 'ArrowLeft') { show(index - 1); restart(); } });
  window.addEventListener('Medusa-showcase-ready', () => show(index));
  show(0); restart();
}
fetch('/api/auth?showcase=1', { cache: 'no-store' }).then(response => response.ok ? response.json() : null).then(payload => {
  window.MedusaShowcaseImages = payload?.images || {};
  window.dispatchEvent(new Event('Medusa-showcase-ready'));
}).catch(() => { window.MedusaShowcaseImages = {}; });


