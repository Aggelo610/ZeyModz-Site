const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)');
const periods = [
  { from: 5, to: 12, greeting: 'Bom dia', eyebrow: 'BOM DIA · UM NOVO DIA COMEÇA', messages: [
    'Que seu dia comece leve e traga boas descobertas.', 'Um novo dia, novas possibilidades. Que bom ter você por aqui.', 'Comece no seu ritmo: seu espaço Smoke está pronto.', 'Que hoje tenha boas ideias, boas conexões e tempo para você.', 'Cada dia abre uma nova oportunidade. Aproveite a sua.', 'Um bom começo pode mudar o resto do dia. Vamos nessa?', 'Respire fundo: hoje também pode ser um ótimo dia.'
  ] },
  { from: 12, to: 18, greeting: 'Boa tarde', eyebrow: 'BOA TARDE · SIGA NO SEU RITMO', messages: [
    'Que a segunda metade do seu dia venha com boas notícias.', 'Uma pausa, uma nova ideia e seu próximo passo.', 'Ainda há muito de bom para acontecer hoje.', 'Sua tarde merece uma boa conexão. Entre e fique à vontade.', 'Continue de onde parou. Estamos por aqui.', 'Que sua tarde seja produtiva, tranquila e cheia de boas surpresas.', 'Um passo de cada vez também leva longe.'
  ] },
  { from: 18, to: 24, greeting: 'Boa noite', eyebrow: 'BOA NOITE · QUE BOM TER VOCÊ AQUI', messages: [
    'Desacelere, explore e aproveite seu espaço.', 'Que sua noite termine com uma boa descoberta.', 'Seu espaço está pronto para quando você quiser continuar.', 'Feche o dia com calma. Amanhã tem mais.', 'Uma boa noite também combina com novas ideias.', 'Obrigado por passar por aqui. Faça deste espaço o seu.', 'Que o resto da noite seja leve e do seu jeito.'
  ] },
  { from: 0, to: 5, greeting: 'Boa noite', eyebrow: 'BOA NOITE · SEU ESPAÇO ESTÁ ABERTO', messages: [
    'Ainda acordado? Entre com calma e fique à vontade.', 'Seu espaço Smoke está aqui quando você precisar.', 'Que este momento traga uma pausa tranquila.', 'Sem pressa: continue de onde parou.', 'Uma boa ideia pode surgir a qualquer hora.', 'Cuide do seu tempo. Estamos por aqui quando voltar.', 'Bem-vindo. Faça uma pausa e aproveite seu espaço.'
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
  { slot: 'library', kicker: '01 / BIBLIOTECA', title: 'Seus produtos, em um só lugar.', copy: 'Acesse sua biblioteca com clareza e facilidade.' },
  { slot: 'updates', kicker: '02 / NOVIDADES', title: 'Acompanhe o que vem a seguir.', copy: 'Fique por dentro das novidades da Smoke.' },
  { slot: 'support', kicker: '03 / SUPORTE', title: 'Conte com a gente.', copy: 'Encontre ajuda sempre que precisar.' }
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
    const url = window.smokeShowcaseImages?.[slide.slot];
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
  window.addEventListener('smoke-showcase-ready', () => show(index));
  show(0); restart();
}
fetch('/api/auth?showcase=1', { cache: 'no-store' }).then(response => response.ok ? response.json() : null).then(payload => {
  window.smokeShowcaseImages = payload?.images || {};
  window.dispatchEvent(new Event('smoke-showcase-ready'));
}).catch(() => { window.smokeShowcaseImages = {}; });
