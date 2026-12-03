const authForm = document.querySelector('#authForm');
const authMessage = document.querySelector('#message');
function postLoginPath(){const value=new URLSearchParams(location.search).get('next')||sessionStorage.getItem('smokePostLoginPath')||'/dashboard';try{const path=new URL(value,location.origin);return path.origin===location.origin&&path.pathname==='/dashboard'?path.pathname+path.search+path.hash:'/dashboard';}catch{return '/dashboard';}}

function showAuthMessage(text) {
  if (!authMessage) return;
  authMessage.hidden = false;
  authMessage.textContent = text;
}

async function sendAuth(action, payload) {
  const response = await fetch('/api/auth', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ action, client: 'web', ...payload }),
  });
  const result = await response.json();
  if (!response.ok) throw new Error(result.message || 'Não foi possível concluir.');
  return result;
}

function configureRegistration() {
  if (authForm?.dataset.action !== 'register') return;
  authForm.hidden = false;
  const email = authForm.elements.email;
  if (email) {
    email.required = false;
    email.closest('label').hidden = true;
  }
  const submit = authForm.querySelector('[type="submit"]');
  if (submit) submit.textContent = 'Criar conta e autorizar Discord ↗';
  const intro = authForm.closest('.auth-card')?.querySelector(':scope > p');
  if (intro) intro.textContent = 'Seu e-mail verificado será obtido com segurança pelo Discord.';
}

configureRegistration();

// The legacy auth script owns the visuals; this document-level capture handler
// replaces only its outdated form submission behavior.
document.addEventListener('submit', async event => {
  const form = event.target;
  if (form !== authForm || !['register', 'login'].includes(form.dataset.action)) return;
  event.preventDefault();
  event.stopImmediatePropagation();
  if (form.dataset.action === 'register') configureRegistration();
  const button = form.querySelector('[type="submit"]');
  if (button) button.disabled = true;
  try {
    const values = Object.fromEntries(new FormData(form));
    const result = await sendAuth(form.dataset.action, values);
    if (result.url && result.requiresDiscord) {
      showAuthMessage('Redirecionando para a autorização obrigatória do Discord…');
      location.assign(result.url);
      return;
    }
    if (result.requiresTotp) {
      showAuthMessage(result.message || 'Informe o código do aplicativo autenticador.');
      form.elements.code?.focus();
      return;
    }
    if (result.token) {
      if (window.SmokeSession) window.SmokeSession.set(result.token, result.expiresAt);
      else sessionStorage.setItem('auroraToken', result.token);
      const target=postLoginPath();sessionStorage.removeItem('smokePostLoginPath');location.assign(target);
      return;
    }
    if (form.dataset.action === 'register' && result.success) {
      sessionStorage.setItem('smokeRegistrationDraft', JSON.stringify({ username: values.username, password: values.password }));
      location.assign('/login?registered=1');
      return;
    }
    showAuthMessage(result.message || 'A resposta não iniciou a autorização. Tente novamente.');
  } catch (error) {
    showAuthMessage(error.message || 'Não foi possível conectar. Tente novamente.');
  } finally {
    if (button) button.disabled = false;
  }
}, true);

// Show the Google-success / Discord-consent step clearly before starting the
// required second provider. Keep retries manual after a cancellation/error.
const authCard = document.querySelector('.auth-card');
if (authCard) {
  const autoAuthorize = () => {
    const card = authCard.querySelector('.discord-verification');
    const button = card?.querySelector('.discord-verification-button');
    const error = card?.querySelector('.discord-verification-error')?.textContent?.trim();
    if (!card) return;
    if (!button || card.dataset.autoStarted || card.dataset.autoScheduled) return;
    if (error) return;
    card.dataset.autoScheduled = 'true';
    window.setTimeout(() => {
      if (!card.isConnected || card.querySelector('.discord-verification-error')?.textContent?.trim()) return;
      card.dataset.autoStarted = 'true';
      button.click();
    }, 1100);
  };
  new MutationObserver(autoAuthorize).observe(authCard, { childList: true, subtree: true, characterData: true });
  autoAuthorize();
}

if (authForm?.dataset.action === 'register') {
  const socialInfo = document.querySelector('#socialConfig');
  if (socialInfo) socialInfo.textContent = 'O Discord é obrigatório para verificar o e-mail e concluir o cadastro.';
  new MutationObserver(() => {
    authForm.hidden = false;
    configureRegistration();
  }).observe(authForm, { attributes: true, attributeFilter: ['hidden'] });
}
