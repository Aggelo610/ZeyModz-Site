(() => {
  const $ = (selector, root = document) => root.querySelector(selector);
  const $$ = (selector, root = document) => [...root.querySelectorAll(selector)];
  const icons = {
    home:'<path d="m3 10 9-7 9 7v10a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z"/>',
    grid:'<rect x="4" y="4" width="6" height="6" rx="1"/><rect x="14" y="4" width="6" height="6" rx="1"/><rect x="4" y="14" width="6" height="6" rx="1"/><rect x="14" y="14" width="6" height="6" rx="1"/>',
    license:'<rect x="3" y="5" width="18" height="14" rx="2"/><path d="M7 10h10M7 14h5"/>',clock:'<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
    chat:'<path d="M20 11.5a7.5 7.5 0 0 1-7.5 7.5H6l-3 2v-7a7.5 7.5 0 1 1 17-2.5Z"/>',
    heart:'<path d="M20.8 8.8c0 5.3-8.8 10.2-8.8 10.2S3.2 14.1 3.2 8.8a4.5 4.5 0 0 1 8.8-1.3 4.5 4.5 0 0 1 8.8 1.3Z"/>',
    history:'<path d="M3 12a9 9 0 1 0 2.6-6.4L3 8"/><path d="M3 3v5h5M12 7v5l3 2"/>',
    settings:'<circle cx="12" cy="12" r="3"/><path d="m19.4 15 .1.1 1.4 1.1-1.5 2.6-1.7-.7a8 8 0 0 1-1.8 1l-.3 1.9h-3l-.3-1.9a8 8 0 0 1-1.8-1l-1.7.7-1.5-2.6 1.4-1.1a8 8 0 0 1 0-2l-1.4-1.1 1.5-2.6 1.7.7a8 8 0 0 1 1.8-1l.3-1.9h3l.3 1.9a8 8 0 0 1 1.8 1l1.7-.7 1.5 2.6-1.4 1.1a8 8 0 0 1 0 2Z"/>',
    logout:'<path d="M10 17l5-5-5-5M15 12H3"/><path d="M12 3h6a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-6"/>',
    search:'<circle cx="10.8" cy="10.8" r="6.8"/><path d="m16 16 4.5 4.5"/>',bell:'<path d="M18 9a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9M10 21h4"/>',menu:'<path d="M4 6h16M4 12h16M4 18h16"/>',
    cube:'<path d="m12 3 9 5-9 5-9-5 9-5Z"/><path d="M3 8v9l9 5 9-5V8M12 13v9"/>',
    download:'<path d="M12 3v12m-5-5 5 5 5-5"/><path d="M4 17v3h16v-3"/>',external:'<path d="M14 4h6v6M20 4l-9 9"/><path d="M18 13v6a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h6"/>',
    file:'<path d="M13 3H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V10z"/><path d="M13 3v7h7M8 14h8M8 17h6"/>'
  };
  $$('[data-icon]').forEach(node => { const name = node.dataset.icon; node.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true">${icons[name] || ''}</svg>`; });

  const state = { token:'', user:null, data:null, notifications:[], releases:[], verificationKey:null, activity:[], config:null, view:'home', query:'', imageCache:new Map(), avatarObjectUrl:'', polling:null, lastSync:0 };
  const api = async (action, values = {}, { method = 'POST', auth = true } = {}) => {
    const headers = { 'Content-Type':'application/json' };
    if (auth && state.token) headers.Authorization = `Bearer ${state.token}`;
    const url = method === 'GET' ? `/api/auth?${new URLSearchParams({[action]: '1'})}` : '/api/auth';
    const response = await fetch(url, { method, headers, cache:'no-store', ...(method === 'POST' ? {body:JSON.stringify({action,...values})} : {}) });
    const type = response.headers.get('content-type') || '';
    const result = type.includes('application/json') ? await response.json() : {};
    if (response.status === 401 && auth) { signOut(false); throw new Error('Sua sessão expirou. Entre novamente.'); }
    if (!response.ok) throw new Error(result.message || `Falha de comunicação (${response.status}).`);
    return result;
  };
  const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const date = value => value ? new Intl.DateTimeFormat('pt-BR',{day:'2-digit',month:'short',year:'numeric'}).format(new Date(value)) : 'Sem data';
  const toast = message => { const el=$('#toast');el.textContent=message;el.hidden=false;clearTimeout(toast.timer);toast.timer=setTimeout(()=>el.hidden=true,3500); };
  const fallback = (error, keepContent = true) => { const notice=$('#connectionNotice');notice.textContent=`Sem conexão com Smoke Digital. ${error?.message||'Tente novamente.'}`;notice.hidden=false;if(!keepContent)$('#workspace').innerHTML=`<section class="view-page"><h1>Não foi possível carregar</h1><p class="error-copy">${esc(error?.message||'Falha de conexão com o servidor.')}</p><button class="button primary-button" id="retryButton">Tentar novamente</button></section>`;const retry=$('#retryButton');if(retry)retry.onclick=()=>refreshAll(); };
  const showLogin = () => { $('#appShell').hidden=true;$('#loginScreen').hidden=false; };
  const signOut = (notify = true) => { window.SmokeSession?.clear();localStorage.removeItem('smoke.multiloader.cache');state.token='';state.user=null;clearInterval(state.polling);showLogin();if(notify)toast('Você saiu da conta.'); };
  const authToken = () => window.SmokeSession?.get() || localStorage.getItem('auroraToken') || sessionStorage.getItem('auroraToken') || '';
  const currentProducts = () => state.data?.products || [];
  const owned = product => (state.data?.licenses||[]).some(license => license.valid && license.status==='active' && (license.productIds||[]).includes(product.id));
  const activeLicenses = () => (state.data?.licenses||[]).filter(x=>x.valid&&x.status==='active');
  const mediaUrl = slot => {const c=state.config?.config||{},path=c.media?.[slot],version=state.config?.media?.[slot]?.version;return path&&version?`${path}${path.includes('?')?'&':'?'}v=${encodeURIComponent(version)}`:path||'';};
  const applyConfig = config => {
    state.config=config||{};const c=state.config.config||state.config;
    if(c.primaryColor)document.documentElement.style.setProperty('--green',c.primaryColor);
    if(c.backgroundColor)document.documentElement.style.setProperty('--bg',c.backgroundColor);
    if(c.surfaceColor)document.documentElement.style.setProperty('--panel',c.surfaceColor);
    if(c.textColor)document.documentElement.style.setProperty('--text',c.textColor);
    if(c.fontFamily)document.documentElement.style.fontFamily=`"${c.fontFamily}","Segoe UI",sans-serif`;
    if(c.fontScale)document.documentElement.style.setProperty('font-size',`${Math.max(.85,Math.min(1.15,Number(c.fontScale)))*100}%`);
    if(c.borderRadius!==undefined)document.documentElement.style.setProperty('--card-radius',`${Math.max(0,Math.min(20,Number(c.borderRadius)))}px`);
    document.body.classList.toggle('hide-banners',c.showBanners===false);document.body.classList.toggle('hide-recent',c.showRecent===false);
    const community=$('[data-view="community"]'),updates=$('[data-view="updates"]'),favorites=$('[data-view="favorites"]');if(community)community.hidden=c.showCommunity===false;if(updates)updates.hidden=c.showUpdates===false;if(favorites)favorites.hidden=c.showFavorites===false;
    const tabIds={home:'6',catalog:'0',updates:'2',licenses:'3',community:'4',favorites:'8',history:'9',settings:'10'};
    for(const [view,id] of Object.entries(tabIds)){const item=$(`[data-view="${view}"]`);if(item&&c.tabNames?.[id])item.querySelector('span').textContent=c.tabNames[id];}
    if(Array.isArray(c.tabOrder)){const nav=$('.side-nav');const rank=new Map(c.tabOrder.map((id,index)=>[String(id),index]));$$('.side-nav [data-view]').sort((a,b)=>(rank.get(tabIds[a.dataset.view])??99)-(rank.get(tabIds[b.dataset.view])??99)).forEach(item=>nav.append(item));}
    const logo=mediaUrl('logo'),loginImage=mediaUrl('loginImage'),loadingImage=mediaUrl('loadingImage'),windowIcon=mediaUrl('windowIcon');if(logo)$('#brandLogo').src=logo;if(loginImage)$('#loginLogo').src=loginImage;if(loadingImage){const loading=$('.loading-state');if(loading)loading.innerHTML=`<img class="loading-art" src="${esc(loadingImage)}" alt=""><span>Conectando à sua conta Smoke…</span>`;}if(windowIcon){let icon=$('link[rel="icon"]');if(!icon){icon=document.createElement('link');icon.rel='icon';document.head.append(icon);}icon.href=windowIcon;}
    if(c.displayName)document.title=`${c.displayName} · Smoke`;
  };
  const setUser = async user => {
    state.user=user;const name=user?.displayName||user?.username||'Smoke';$('#sidebarName').textContent=name;$('#topName').textContent=name;
    if(user?.avatar){try{const isPreset=user.avatar.kind==='preset',urlPath=isPreset?`/api/auth?avatar_preset=${encodeURIComponent(user.avatar.preset)}`:'/api/auth?avatar_image=1',response=await fetch(urlPath,{...(isPreset?{}:{headers:{Authorization:`Bearer ${state.token}`}}),cache:'no-store'});if(!response.ok)throw new Error();if(state.avatarObjectUrl)URL.revokeObjectURL(state.avatarObjectUrl);state.avatarObjectUrl=URL.createObjectURL(await response.blob());for(const id of ['sidebarAvatar','topAvatar']){const holder=$(`#${id}`);const img=document.createElement('img');img.alt='';img.src=state.avatarObjectUrl;holder.replaceChildren(img);}}catch{}}
    else {const initial=(name.trim()[0]||'S').toUpperCase();$('#sidebarAvatar').textContent=initial;$('#topAvatar').textContent=initial;}
  };
  const hydrateProductImages = root => {
    for(const image of $$('[data-product-image]',root)){const p=currentProducts().find(x=>x.id===image.dataset.productImage);if(p?.bannerFileId)image.innerHTML=`<img src="/api/auth?media_image=${encodeURIComponent(p.bannerFileId)}&v=${encodeURIComponent(p.updatedAt||p.version||'') }" alt="Imagem de ${esc(p.name)}" loading="lazy">`;}
  };
  const productCard = p => {
    const favorite=(state.data?.favorites||[]).includes(p.id),licensed=owned(p),status=p.status==='maintenance'?'Em manutenção':p.status==='unavailable'?'Indisponível':p.status==='discontinued'?'Encerrado':'Disponível';
    return `<article class="product-card"><div class="product-cover" data-product-image="${esc(p.id)}"><span class="cover-placeholder">${icons.cube?`<svg viewBox="0 0 24 24" aria-hidden="true">${icons.cube}</svg>`:'◇'}</span></div><h3>${esc(p.name)}</h3><span class="product-status ${p.status==='active'?'':'muted'}">${esc(status)}${p.version?` · ${esc(p.version)}`:''}</span><div class="product-actions"><button class="button ${licensed?'primary-button':''}" data-product-open="${esc(p.id)}">${licensed?'Acessar':'Ver detalhes'} <span aria-hidden="true">↗</span></button><button class="favorite-button ${favorite?'selected':''}" data-favorite="${esc(p.id)}" aria-label="${favorite?'Remover dos':'Adicionar aos'} favoritos" aria-pressed="${favorite}">♡</button></div></article>`;
  };
  const feedItem = (item, kind) => {const noticeImage=mediaUrl('notificationImage');return `<article class="feed-item"><span class="feed-icon ${kind==='product'?'product':''}">${noticeImage?`<img src="${esc(noticeImage)}" alt="">`:`<svg viewBox="0 0 24 24" aria-hidden="true">${kind==='product'?icons.cube:icons.bell}</svg>`}</span><div class="feed-copy"><div class="feed-title"><span>${esc(item.title||item.name||'Atualização')}</span><time class="feed-time">${item.createdAt?'Agora':esc(item.version||'')}</time></div><p>${esc(item.message||item.body||item.description||'')}</p></div></article>`;};
  const renderHome = () => {
    const c=state.config?.config||{}, products=currentProducts(), favorites=state.data?.favorites||[], licensed=products.filter(owned), posts=(state.data?.posts||[]).slice().sort((a,b)=>Number(b.pinned)-Number(a.pinned)||b.updatedAt-a.updatedAt), notes=state.notifications.slice(0,2), updates=posts.slice(0,2);
    const heroSlot=c.media?.banner?'banner':'background',heroMedia=mediaUrl(heroSlot);
    $('#workspace').innerHTML=`<div class="home-grid"><section class="main-column"><section class="welcome-banner ${heroMedia?'remote-image':''}">${heroMedia?`<img class="welcome-art" src="${esc(heroMedia)}" alt="" aria-hidden="true">`:''}<div class="welcome-copy"><span class="eyebrow">${esc(c.welcomeTitle||'BEM-VINDO DE VOLTA,')}</span><h1>${esc(c.displayName||'Smoke')}</h1><p class="subtitle">${esc(c.welcomeSubtitle||'Tudo pronto para continuar.')}</p><p class="description">${esc(c.welcomeDescription||'Seus produtos, licenças e novidades sempre atualizados em um só lugar.')}</p>${c.maintenanceMessage?`<p class="description error-copy">${esc(c.maintenanceMessage)}</p>`:''}<div class="welcome-actions"><button class="button primary-button" data-navigate="catalog"><svg viewBox="0 0 24 24" width="19" height="19">${icons.grid}</svg>Explorar catálogo</button><button class="button" data-navigate="updates"><svg viewBox="0 0 24 24" width="19" height="19">${icons.file}</svg>Ver atualizações</button></div></div></section><section class="stats"><article class="stat-card"><span class="stat-icon">${icons.license}</span><strong>${licensed.length}</strong><span>Licenças ativas</span></article><article class="stat-card"><span class="stat-icon purple">${icons.cube}</span><strong>${products.length}</strong><span>Itens no catálogo</span></article><article class="stat-card"><span class="stat-icon blue">${icons.bell}</span><strong>${state.notifications.filter(n=>!n.readAt).length}</strong><span>Novidades não lidas</span></article><article class="stat-card"><span class="stat-icon red">${icons.heart}</span><strong>${favorites.length}</strong><span>Produtos favoritos</span></article></section><section><div class="section-heading"><div><h2>Produtos em destaque</h2><p>Principais produtos disponíveis no momento.</p></div><button class="small-button" data-navigate="catalog">Ver todos</button></div><div class="product-grid">${products.filter(p=>p.published!==false&&!p.archived).slice(0,4).map(productCard).join('')||'<div class="empty-state">Nenhum produto publicado no catálogo.</div>'}</div></section></section><aside class="right-column"><section class="side-panel"><header class="side-panel-header"><h2>Notificações</h2><button class="small-button" data-navigate="notifications">Ver todas</button></header><div class="feed-list">${notes.map(n=>feedItem(n)).join('')||'<p class="empty-feed">Suas notificações aparecerão aqui.</p>'}</div></section><section class="side-panel"><header class="side-panel-header"><h2>Últimas atualizações</h2><button class="small-button" data-navigate="updates">Ver todas</button></header><div class="feed-list">${updates.map(n=>feedItem(n,'product')).join('')||'<p class="empty-feed">Ainda não há novidades publicadas.</p>'}</div></section></aside></div>`;
    hydrateProductImages($('#workspace'));
  };
  const renderCatalog = () => {
    let rows=currentProducts().filter(p=>p.published!==false&&!p.archived);if(state.query)rows=rows.filter(p=>`${p.name} ${p.description||''} ${p.category||''}`.toLocaleLowerCase('pt-BR').includes(state.query.toLocaleLowerCase('pt-BR')));
    $('#workspace').innerHTML=`<section class="view-page"><h1>Catálogo</h1><p>Produtos publicados pela equipe Smoke.</p><div class="product-grid">${rows.map(productCard).join('')||'<div class="empty-state">Nenhum produto corresponde à pesquisa.</div>'}</div></section>`;hydrateProductImages($('#workspace'));
  };
  const renderLicenses = () => {
    const rows=state.data?.licenses||[];$('#workspace').innerHTML=`<section class="view-page"><h1>Licenças</h1><p>Keys e acessos vinculados à sua conta.</p><form class="inline-form" id="redeemForm"><input name="licenseKey" placeholder="SMK-XXXX-XXXX" required autocomplete="off"><button class="button primary-button">Resgatar key</button></form>${rows.map(l=>{const names=(l.productIds||[]).map(id=>currentProducts().find(p=>p.id===id)?.name).filter(Boolean).join(', ');const status=l.status==='revoked'?'Revogada':l.suspendedUntil>Date.now()?'Suspensa':l.valid?'Ativa':'Expirada';return `<article class="license-row"><div><strong>${esc(names||'Licença Smoke')}</strong><small class="muted">${l.expiresAt?`Válida até ${date(l.expiresAt)}`:'Acesso vitalício'} · até ${l.deviceLimit||1} dispositivos</small></div><span class="status-pill ${l.valid?'':'muted'}">${status}</span></article>`}).join('')||'<div class="empty-state">Suas licenças resgatadas aparecerão aqui.</div>'}</section>`;
    $('#redeemForm').onsubmit=async e=>{e.preventDefault();const button=e.currentTarget.querySelector('button');button.disabled=true;try{await api('license_redeem',{licenseKey:new FormData(e.currentTarget).get('licenseKey')});toast('Key resgatada com sucesso.');await refreshAll();}catch(error){toast(error.message);}finally{button.disabled=false;}};
  };
  const renderUpdates = () => {
    const releases=state.releases.filter(r=>r.published).slice().reverse(),posts=(state.data?.posts||[]).slice().sort((a,b)=>b.updatedAt-a.updatedAt);
    $('#workspace').innerHTML=`<section class="view-page"><h1>Atualizações</h1><p>Novidades e versões publicadas para sua conta.</p><h2>Comunicados</h2>${posts.map(p=>`<article class="update-row"><div><strong>${esc(p.title)}</strong><small class="muted">${esc(p.body)}</small></div><time class="muted">${date(p.updatedAt)}</time></article>`).join('')||'<p class="empty-feed">Nenhum comunicado publicado.</p>'}<h2 class="section-subheading">Versões</h2>${releases.map(r=>{const p=currentProducts().find(x=>x.id===r.manifest?.productId);return `<article class="update-row"><div><strong>${esc(p?.name||'Smoke')} · ${esc(r.manifest?.version||'')}</strong><small class="muted">Canal ${esc(r.manifest?.channel||'stable')} · manifesto assinado</small></div><button class="small-button" data-release-download="${esc(r.id)}">Verificar e baixar</button></article>`}).join('')||'<p class="empty-feed">Nenhum lançamento disponível para sua conta.</p>'}</section>`;
  };
  const renderFavorites = () => {const ids=state.data?.favorites||[],rows=currentProducts().filter(p=>ids.includes(p.id));$('#workspace').innerHTML=`<section class="view-page"><h1>Favoritos</h1><p>Seus produtos salvos.</p><div class="product-grid">${rows.map(productCard).join('')||'<div class="empty-state">Você ainda não salvou produtos favoritos.</div>'}</div></section>`;hydrateProductImages($('#workspace'));};
  const renderHistory = () => {const rows=state.activity||[];$('#workspace').innerHTML=`<section class="view-page"><h1>Histórico</h1><p>Atividade recente da sua conta.</p>${rows.map(row=>`<article class="history-row"><div><strong>${esc(row.action||'Atividade')}</strong><small class="muted">${esc(row.category||'Smoke Digital')} · ${esc(row.result||'')}</small></div><time class="muted">${date(row.at)}</time></article>`).join('')||'<div class="empty-state">Ainda não há atividades recentes.</div>'}</section>`;};
  const renderNotifications = () => {$('#workspace').innerHTML=`<section class="view-page"><h1>Notificações</h1><p>Mensagens da sua conta Smoke.</p>${state.notifications.map(n=>`<article class="update-row"><div><strong>${esc(n.title)}</strong><small class="muted">${esc(n.message)}</small></div><div><time class="muted">${date(n.createdAt)}</time>${!n.readAt?` <button class="small-button" data-read-note="${esc(n.id)}">Marcar lida</button>`:''}</div></article>`).join('')||'<div class="empty-state">Você está em dia.</div>'}<button class="button" id="readAllButton">Marcar todas como lidas</button></section>`;};
  const renderSettings = () => {const prefs=state.data?.preferences||{};$('#workspace').innerHTML=`<section class="view-page"><h1>Configurações</h1><p>Preferências sincronizadas com sua conta Smoke.</p><div class="profile-summary"><span class="avatar">${esc((state.user?.username||'S')[0].toUpperCase())}</span><div><strong>${esc(state.user?.displayName||state.user?.username||'Smoke')}</strong><p class="muted">${esc(state.user?.email||'')}</p></div></div><div class="settings-list"><label class="setting-row"><span><strong>Notificações</strong><small class="muted">Receber avisos de produtos e licenças</small></span><input type="checkbox" id="prefNotifications" ${prefs.notifications!==false?'checked':''}></label><label class="setting-row"><span><strong>Reduzir movimento</strong><small class="muted">Reduz animações da interface</small></span><input type="checkbox" id="prefMotion" ${prefs.reduceMotion?'checked':''}></label></div></section>`;};
  const renderCommunity = () => {$('#workspace').innerHTML=`<section class="view-page"><h1>Comunidade</h1><p>Acesse o chat e as transmissões disponíveis no Smoke Digital.</p><a class="community-link" href="/dashboard#chat"><strong>Abrir comunidade Smoke</strong><span>Chat, suporte e transmissões ↗</span></a></section>`;};
  const render = view => {state.view=view;$$('[data-view]').forEach(b=>b.classList.toggle('active',b.dataset.view===view));$('#sidebar').classList.remove('open');({home:renderHome,catalog:renderCatalog,licenses:renderLicenses,updates:renderUpdates,favorites:renderFavorites,history:renderHistory,settings:renderSettings,community:renderCommunity,notifications:renderNotifications})[view]?.();if(!['home','catalog','favorites'].includes(view))return;};
  const refreshAll = async () => {
    state.token=authToken();if(!state.token){showLogin();return;}
    try {
      const [sync,notes,config,releases,activity]=await Promise.all([api('sync'),api('notifications'),api('exe_client_config'),api('releases'),api('activity')]);
      state.data=sync;state.notifications=notes.notifications||[];state.releases=releases.releases||[];state.verificationKey=releases.verificationKey||null;state.activity=activity.events||[];setUser(sync.user);applyConfig(config);state.lastSync=Date.now();
      try{localStorage.setItem('smoke.multiloader.cache',JSON.stringify({config,at:state.lastSync}));}catch{}
      $('#appShell').hidden=false;$('#loginScreen').hidden=true;$('#connectionNotice').hidden=true;$('#notificationDot').hidden=!state.notifications.some(n=>!n.readAt);render(state.view);
    } catch(error) {
      if(!state.data){try{const cached=JSON.parse(localStorage.getItem('smoke.multiloader.cache')||'null');if(cached?.config)applyConfig(cached.config);}catch{}$('#appShell').hidden=false;$('#loginScreen').hidden=true;}
      fallback(error,!!state.data);if(state.data)render(state.view);
    }
  };
  const productDetails = async id => {
    const p=currentProducts().find(x=>x.id===id);if(!p)return;const files=p.files||[],modal=$('#modal'),root=$('#modalContent');
    const pNameLower=(p.name||'').toLowerCase(),pIdLower=(p.id||'').toLowerCase(),isMenuProduct=pNameLower.includes('menu')||pNameLower.includes('inscri')||pIdLower.includes('menu')||pIdLower.includes('inscri');
    const visibleFiles=files.filter(f=>{if(isMenuProduct&&/\.dll$/i.test(f.name||''))return false;return true;});
    root.innerHTML=`<span class="eyebrow">${esc(p.category||'SMOKE DIGITAL')}</span><h2>${esc(p.name)}</h2><p>${esc(p.description||'Informações do produto não publicadas.')}</p><p class="muted">Versão ${esc(p.version||'—')} · ${esc(p.status||'active')}</p>${p.changelog?`<p>${esc(p.changelog)}</p>`:''}<h3>Arquivos</h3><div>${visibleFiles.map(f=>`<article class="update-row"><div><strong>${esc(f.name)}</strong><small class="muted">${(Number(f.size||0)/1024/1024).toFixed(1)} MB</small></div><button class="small-button" data-download-product="${esc(p.id)}" data-file="${esc(f.id)}">Baixar</button></article>`).join('')||'<p class="muted">Nenhum arquivo publicado para este produto.</p>'}</div>${isMenuProduct?'<p class="muted">As DLLs deste produto estão protegidas e disponíveis apenas via injeção no aplicativo desktop.</p>':''}${!owned(p)?'<p class="muted">Uma licença válida deste produto é necessária para autorizar downloads.</p>':''}`;modal.showModal();
  };
  const download = async (productId,fileId) => {try{const ticket=await api('download_ticket',{productId,fileId}),response=await fetch(ticket.url,{cache:'no-store'});if(!response.ok)throw new Error('O arquivo não está disponível. Gere um novo link e tente novamente.');const bytes=await response.arrayBuffer();if(ticket.sha256){const digest=await crypto.subtle.digest('SHA-256',bytes),actual=[...new Uint8Array(digest)].map(x=>x.toString(16).padStart(2,'0')).join('');if(actual!==ticket.sha256.toLowerCase())throw new Error('A verificação de integridade do arquivo falhou.');}const objectUrl=URL.createObjectURL(new Blob([bytes]));const link=document.createElement('a');link.href=objectUrl;link.download=ticket.name||'smoke-download';document.body.append(link);link.click();link.remove();setTimeout(()=>URL.revokeObjectURL(objectUrl),60000);toast('Arquivo verificado e download iniciado.');}catch(error){toast(error.message);}};
  const verifyRelease = async item => {
    if(!state.verificationKey||!item?.payload||!item?.signature)throw new Error('Não há chave pública de atualização configurada para validar esta versão.');
    const pem=state.verificationKey.replace(/-----BEGIN PUBLIC KEY-----|-----END PUBLIC KEY-----|\s/g,''),keyBytes=Uint8Array.from(atob(pem),c=>c.charCodeAt(0)),signature=Uint8Array.from(atob(item.signature),c=>c.charCodeAt(0));
    const key=await crypto.subtle.importKey('spki',keyBytes,{name:'Ed25519'},false,['verify']),valid=await crypto.subtle.verify({name:'Ed25519'},key,signature,new TextEncoder().encode(item.payload));
    if(!valid)throw new Error('A assinatura desta versão não é válida. O download foi interrompido.');return item.manifest;
  };
  const loginSubmit = async event => {
    event.preventDefault();const form=event.currentTarget,error=$('#loginError'),button=form.querySelector('button[type=submit]');error.textContent='';button.disabled=true;
    try {const options=await api('auth_options',{}, {auth:false});if(options.turnstile){location.href='/login?next='+encodeURIComponent('/multiloader/');return;}const values=Object.fromEntries(new FormData(form));sessionStorage.setItem('smokePostLoginPath','/multiloader/');const result=await api('login',{username:values.username,password:values.password,code:values.code,client:'web',device:'Smoke Multiloader'} ,{auth:false});if(result.url){location.assign(result.url);return;}if(result.requiresTotp){const field=$('.totp-field');field.hidden=false;field.querySelector('input').required=true;field.querySelector('input').focus();error.textContent=result.message||'Informe o código autenticador.';return;}if(!result.token)throw new Error(result.message||'Não foi possível concluir o login.');sessionStorage.removeItem('smokePostLoginPath');window.SmokeSession?.set(result.token,result.expiresAt);state.token=result.token;await refreshAll();}
    catch(e){error.textContent=e.message||'Falha ao entrar.';}finally{button.disabled=false;}
  };
  $('#loginForm').addEventListener('submit',loginSubmit);
  document.addEventListener('click',async event=>{
    const nav=event.target.closest('[data-navigate]');if(nav){render(nav.dataset.navigate);return;}
    const view=event.target.closest('[data-view]');if(view){render(view.dataset.view);return;}
    const product=event.target.closest('[data-product-open]');if(product){await productDetails(product.dataset.productOpen);return;}
    const favorite=event.target.closest('[data-favorite]');if(favorite){favorite.disabled=true;try{await api('favorite_toggle',{productId:favorite.dataset.favorite});await refreshAll();toast('Favoritos sincronizados.');}catch(e){toast(e.message);}finally{favorite.disabled=false;}return;}
    const file=event.target.closest('[data-download-product]');if(file){download(file.dataset.downloadProduct,file.dataset.file);return;}
    const release=event.target.closest('[data-release-download]');if(release){const item=state.releases.find(r=>r.id===release.dataset.releaseDownload);try{const manifest=await verifyRelease(item);if(manifest?.productId&&manifest?.fileId)await download(manifest.productId,manifest.fileId);else throw new Error('Arquivo desta versão indisponível.');}catch(e){toast(e.message);}return;}
    const read=event.target.closest('[data-read-note]');if(read){try{await api('notification_read',{id:read.dataset.readNote});await refreshAll();}catch(e){toast(e.message);}return;}
    if(event.target.closest('#readAllButton')){try{await api('notification_read_all');await refreshAll();toast('Notificações marcadas como lidas.');}catch(e){toast(e.message);}return;}
    if(event.target.closest('#notificationButton')){render('notifications');return;}
    if(event.target.closest('#accountButton')||event.target.closest('#profileButton')){render('settings');return;}
    if(event.target.closest('#logoutButton')){try{await api('logout');}catch{}signOut();return;}
    if(event.target.closest('#mobileMenu')){$('#sidebar').classList.toggle('open');return;}
    if(event.target.closest('[data-close]'))$('#modal').close();
  });
  $('#searchInput').addEventListener('input',event=>{state.query=event.target.value;if(state.view!=='catalog')render('catalog');else renderCatalog();});
  $('#searchInput').addEventListener('keydown',event=>{if(event.key==='Escape'){event.target.value='';state.query='';render(state.view);}});
  $('#prefNotifications')?.addEventListener('change',()=>{});
  $('#workspace').addEventListener('change',async event=>{if(!['prefNotifications','prefMotion'].includes(event.target.id))return;try{const prefs={notifications:$('#prefNotifications').checked,reduceMotion:$('#prefMotion').checked};await api('preferences_save',{preferences:prefs});toast('Preferências salvas.');}catch(e){toast(e.message);}});
  document.addEventListener('keydown',event=>{if((event.ctrlKey||event.metaKey)&&event.key.toLowerCase()==='k'){event.preventDefault();$('#searchInput').focus();}});
  window.addEventListener('online',refreshAll);window.addEventListener('offline',()=>fallback(new Error('Verifique sua conexão.')));
  const saved=authToken();if(saved){state.token=saved;try{const cache=JSON.parse(localStorage.getItem('smoke.multiloader.cache')||'null');if(cache?.config)applyConfig(cache.config);}catch{}refreshAll();state.polling=setInterval(refreshAll,20000);}else showLogin();
})();
