document.documentElement.classList.add('ready');
const reduced = matchMedia('(prefers-reduced-motion: reduce)');
for(const button of document.querySelectorAll('[data-toggle-animation]')){
 let paused=reduced.matches;const image=button.closest('.Medusa-stage')?.querySelector('.Medusa-motion');
 function update(){button.textContent=paused?'▶ Animate':'Ⅱ Pause';button.setAttribute('aria-pressed',String(!paused));button.setAttribute('aria-label',paused?'Play animation':'Pause animation');if(image){image.classList.toggle('is-animated',!paused);image.src=paused?image.dataset.still:image.dataset.motion;}}
 button.addEventListener('click',()=>{paused=!paused;update();});update();
}
for(const track of document.querySelectorAll('[data-showcase-track]')){
 const cards=[...track.querySelectorAll('.showcase-card')],section=track.closest('.showcase-section'),count=section?.querySelector('[data-showcase-count]');
 const previous=section?.querySelector('[data-showcase-prev]'),next=section?.querySelector('[data-showcase-next]');
 if(!cards.length||!count||!previous||!next)continue;
 let index=0,frame=0;
 const go=to=>{index=(to+cards.length)%cards.length;track.scrollTo({left:index*track.clientWidth,behavior:reduced.matches?'auto':'smooth'});count.textContent=`${String(index+1).padStart(2,'0')} / ${String(cards.length).padStart(2,'0')}`;};
 previous.addEventListener('click',()=>go(index-1));next.addEventListener('click',()=>go(index+1));
 track.addEventListener('scroll',()=>{cancelAnimationFrame(frame);frame=requestAnimationFrame(()=>{const nextIndex=Math.round(track.scrollLeft/Math.max(track.clientWidth,1));if(nextIndex!==index){index=Math.min(cards.length-1,Math.max(0,nextIndex));count.textContent=`${String(index+1).padStart(2,'0')} / ${String(cards.length).padStart(2,'0')}`;}})},{passive:true});
 track.addEventListener('keydown',event=>{if(event.key==='ArrowRight'){event.preventDefault();go(index+1)}if(event.key==='ArrowLeft'){event.preventDefault();go(index-1)}});
 addEventListener('resize',()=>go(index),{passive:true});
}
for(const image of document.querySelectorAll('[data-showcase-banner]')){
 fetch('/api/auth?showcase=1',{cache:'no-store'}).then(response=>response.ok?response.json():null).then(payload=>{const url=payload?.images?.[image.dataset.showcaseBanner];if(!url)return;image.onload=()=>image.closest('.showcase-art')?.classList.add('has-showcase-image');image.onErrorr=()=>{image.removeAttribute('src');};image.src=url;}).catch(()=>{});
}
fetch('/api/auth?site_config=1',{cache:'no-store'}).then(response=>response.ok?response.json():null).then(result=>{const cfg=result?.config;if(!cfg)return;const root=document.documentElement;if(/^#[0-9a-f]{6}$/i.test(cfg.accentColor||''))root.style.setProperty('--accent',cfg.accentColor);if(/^#[0-9a-f]{6}$/i.test(cfg.pageColor||''))root.style.setProperty('--bg',cfg.pageColor);if(/^#[0-9a-f]{6}$/i.test(cfg.surfaceColor||''))root.style.setProperty('--panel',cfg.surfaceColor);if(['Inter','Segoe UI','Arial','system-ui'].includes(cfg.fontFamily))root.style.setProperty('--font-ui',`"${cfg.fontFamily}",system-ui,sans-serif`);if(['8','12','16','20'].includes(String(cfg.cornerRadius)))root.style.setProperty('--radius',`${cfg.cornerRadius}px`);for(const brand of document.querySelectorAll('.public-nav .brand>span,.public-footer .brand>span')){const label=String(cfg.brandName||'MEDUSA').replace(/\.$/,'');if(brand.firstChild?.nodeType===Node.TEXT_NODE)brand.firstChild.textContent=label;else brand.textContent=label;}const kicker=document.querySelector('.hero-copy .eyebrow');if(kicker&&cfg.homeKicker)kicker.textContent=cfg.homeKicker;const heading=document.querySelector('.hero-copy h1');if(heading&&cfg.homeHeadline)heading.textContent=cfg.homeHeadline;const description=document.querySelector('.hero-copy>p');if(description&&cfg.homeDescription)description.textContent=cfg.homeDescription;for(const[flag,selector]of [['homeHeroVisible','.hero'],['homeShowcaseVisible','.showcase-section'],['homePlatformVisible','#plataforma'],['homeCommunityVisible','#Community'],['homeCtaVisible','.cta-panel']]){const section=document.querySelector(selector);if(section)section.hidden=cfg[flag]===false;}}).catch(()=>{});



