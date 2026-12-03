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


