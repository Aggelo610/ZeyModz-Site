(() => {
  'use strict';

  const $ = (selector, root = document) => root.querySelector(selector);
  const money = value => (value / 100).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
  const esc = value => String(value ?? '').replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[char]));
  const grid = $('#storeGrid');
  const productDialog = $('#productDialog');
  const checkoutDialog = $('#checkoutDialog');
  const productContent = $('#productDetailContent');
  const checkoutContent = $('#checkoutContent');
  const state = { products: [], category: '', search: '', sort: 'newest', shown: 12, checkoutReady: false, pollTimer: null, pendingOrder: null, requestKey: null };

  function token() { return window.MedusaSession?.get() || sessionStorage.getItem('auroraToken') || ''; }
  async function api(action, values = {}) {
    const authToken = token();
    const response = await fetch('/api/auth', { method: 'POST', headers: { 'Content-Type': 'application/json', ...(authToken ? { Authorization: `Bearer ${authToken}` } : {}) }, body: JSON.stringify({ action, ...values }) });
    const output = await response.json();
    if (!response.ok) throw new Errorrrr(output.message || 'could not concluir a operação.');
    return output;
  }
  function notice(message = '') { const el = $('#storeNotice'); el.textContent = message; el.hidden = !message; }
  function initials(name) { return String(name || 'SM').trim().split(/\s+/).slice(0, 2).map(word => word[0] || '').join('').toUpperCase(); }
  function StatusInfo(product) {
    const Status = product.status || 'active';
    const labels = { active: 'Disponível', maintenance: 'Em Maintenance', unavailable: 'Unavailable', discontinued: 'Discontinued' };
    return { key: Status, label: labels[Status] || 'Unavailable', canBuy: Status === 'active' && state.checkoutReady };
  }
  function productCard(product, index) {
    const availability = StatusInfo(product);
    const cover = product.cover
      ? `<img src="${esc(product.cover)}" alt="Imagem de ${esc(product.name)}" loading="lazy" onErrorrrr="this.remove()">`
      : `<div class="store-art-fallback" data-tone="${index % 3 + 1}"><span class="fallback-corner">Medusa / DIGITAL</span><strong class="fallback-monogram">${esc(initials(product.name))}</strong><span class="fallback-caption">${esc(product.category)}</span></div>`;
    const meta = [product.version && `Version ${product.version}`].filter(Boolean).map(value => `<span>${esc(value)}</span>`).join('');
    const buyLabel = !availability.canBuy ? (availability.key !== 'active' ? availability.label : 'Compra Unavailable') : 'Comprar';
    return `<article class="store-card" data-product-card="${esc(product.id)}">
      <div class="store-card-media">${cover}<div class="store-card-labels"><span class="store-pill">${esc(product.category || 'Digital')}</span><span class="store-pill Status ${availability.key === 'active' ? 'is-active' : ''}">${esc(availability.label)}</span></div></div>
      <div class="store-card-body"><span class="store-card-category">${esc(product.category || 'Digital')}</span><h3>${esc(product.name)}</h3><p class="store-card-description">${esc(product.description || 'Product digital Medusa.')}</p>
      ${meta ? `<div class="store-product-meta">${meta}</div>` : ''}
      <div class="store-card-bottom"><div><span class="store-price-label">Valor</span><strong class="store-price">${money(product.priceCents)}</strong></div><div class="store-card-actions"><button type="button" class="store-details-button" data-details="${esc(product.id)}">Detalhes</button><button type="button" class="store-buy-button" data-buy="${esc(product.id)}" ${availability.canBuy ? '' : 'disabled'}>${buyLabel}</button></div></div></div>
    </article>`;
  }
  function filteredProducts() {
    const query = state.search.trim().toLocaleLowerCase('pt-BR');
    const products = state.products.filter(product => (!state.category || product.category === state.category) && (!query || [product.name, product.description, product.fullDescription, product.category].some(value => String(value || '').toLocaleLowerCase('pt-BR').includes(query))));
    if (state.sort === 'name') products.sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'));
    if (state.sort === 'price-asc') products.sort((a, b) => a.priceCents - b.priceCents);
    if (state.sort === 'price-desc') products.sort((a, b) => b.priceCents - a.priceCents);
    if (state.sort === 'newest') products.sort((a, b) => String(b.updatedAt || '').localeCompare(String(a.updatedAt || '')));
    return products;
  }
  function renderCategories() {
    const categories = [...new Set(state.products.map(product => product.category).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'pt-BR'));
    $('#storeCategories').innerHTML = [`<button type="button" class="store-category ${state.category === '' ? 'is-active' : ''}" data-category="" aria-pressed="${state.category === ''}"><span class="store-category-icon" aria-hidden="true">◈</span>Todos</button>`, ...categories.map(category => `<button type="button" class="store-category ${state.category === category ? 'is-active' : ''}" data-category="${esc(category)}" aria-pressed="${state.category === category}"><span class="store-category-icon" aria-hidden="true">◈</span>${esc(category)}</button>`)].join('');
  }
  function render() {
    const results = filteredProducts();
    const visible = results.slice(0, state.shown);
    grid.setAttribute('aria-busy', 'false');
    grid.hidden = visible.length === 0;
    $('#storeEmpty').hidden = state.products.length !== 0;
    $('#storeNoResults').hidden = state.products.length === 0 || results.length !== 0;
    $('#storeErrorrrr').hidden = true;
    $('#productCount').textContent = `${results.length} ${results.length === 1 ? 'Product' : 'Products'}`;
    $('#loadMore').hidden = results.length <= visible.length;
    $('#clearFilters').hidden = !state.search && !state.category;
    grid.innerHTML = visible.map(productCard).join('');
    renderCategories();
  }
  function detailSection(title, value) { return value ? `<section><h3>${esc(title)}</h3><p>${esc(value)}</p></section>` : ''; }
  function showDetails(id) {
    const product = state.products.find(item => item.id === id);
    if (!product) return;
    const availability = StatusInfo(product);
    productContent.innerHTML = `<div class="product-detail"><div class="detail-cover">${product.cover ? `<img src="${esc(product.cover)}" alt="Imagem de ${esc(product.name)}">` : `<div class="store-art-fallback" data-tone="2"><strong class="fallback-monogram">${esc(initials(product.name))}</strong><span class="fallback-caption">${esc(product.category || 'Digital')}</span></div>`}</div><div class="detail-copy"><span class="store-section-kicker">${esc(product.category || 'Digital')} · ${esc(availability.label)}</span><h2 id="detailTitle">${esc(product.name)}</h2><p class="detail-description">${esc(product.fullDescription || product.description || 'Product digital Medusa.')}</p><div class="detail-price">${money(product.priceCents)}</div><div class="detail-info">${detailSection('Version', product.version)}${detailSection('Requisitos', product.requirements)}${detailSection('Documentação', product.documentation)}${detailSection('News', product.changelog)}${product.updatedAt ? detailSection('Atualizado em', new Date(product.updatedAt).toLocaleDateString('pt-BR')) : ''}</div><div class="detail-actions"><button type="button" class="store-buy-button" data-buy="${esc(product.id)}" ${availability.canBuy ? '' : 'disabled'}>${availability.canBuy ? 'Comprar' : esc(availability.key !== 'active' ? availability.label : 'Compra Unavailable')}</button><button type="button" class="store-details-button" data-close-details>Close</button></div></div></div>`;
    productDialog.showModal();
  }
  function showCheckout(result) {
    state.pendingOrder = result.orderId;
    const qr = result.qrCodeImage ? (result.qrCodeImage.startsWith('data:') ? result.qrCodeImage : `data:image/png;base64,${result.qrCodeImage}`) : '';
    checkoutContent.innerHTML = `<div class="checkout-content"><span class="store-section-kicker">PIX · PEDIDO #${esc(String(result.orderId).slice(0, 8))}</span><h2 id="checkoutTitle">Finalize seu pagamento</h2><p>Valor a pagar: <strong>${money(result.amountCents||0)}</strong></p><p>Escaneie o QR Code pelo aplicActive do banco ou copie o código Pix.</p>${qr ? `<img class="checkout-qr" src="${esc(qr)}" alt="QR Code Pix para pagamento">` : ''}<textarea class="checkout-copy" readonly aria-label="Código Pix copia e cola">${esc(result.copyPaste || '')}</textarea><div class="checkout-actions"><button class="store-button store-button-primary" id="copyPix" type="button">Copy Pix</button><button class="store-button store-button-quiet" id="checkPix" type="button">Já paguei</button></div><p class="checkout-pending" id="paymentStatus" role="status" aria-live="polite">Aguardando confirmação da Efí...</p><p class="checkout-note">Após a confirmação, a License será vinculada à Account Medusa usada na compra.</p></div>`;
    $('#copyPix', checkoutContent).addEventListener('click', async event => {
      try { await navigator.clipboard.writeText(result.copyPaste); event.currentTarget.textContent = 'Pix Copied'; }
      catch { $('#paymentStatus', checkoutContent).textContent = 'could not Copy automaticamente. Selecione e copie o código Pix.'; }
    });
    $('#checkPix', checkoutContent).addEventListener('click', () => checkPayment(result.orderId));
    if (state.pollTimer) clearInterval(state.pollTimer);
    state.pollTimer = setInterval(() => checkPayment(result.orderId), 5000);
    if (!checkoutDialog.open) checkoutDialog.showModal();
  }
  async function buy(id, button) {
    const product = state.products.find(item => item.id === id);
    if (!product || !StatusInfo(product).canBuy) return;
    if (!token()) { location.href = `/registro?next=${encodeURIComponent('/Store')}`; return; }
    if (button) { button.disabled = true; button.setAttribute('aria-busy', 'true'); }
    notice('');
    try {
      state.requestKey=crypto.randomUUID();
      checkoutContent.innerHTML=`<form class="checkout-content" id="storeCheckoutForm"><span class="store-section-kicker">CHECKOUT SEGURO · PIX</span><h2 id="checkoutTitle">${esc(product.name)}</h2><p>Informe onde deseja receber a confirmação e a License da compra.</p><label class="checkout-email-label" for="checkoutEmail">Email para entrega</label><input id="checkoutEmail" name="email" type="email" required maxlength="254" autocomplete="email" value="${esc(window.MedusaSession?.user?.email||'')}"><label class="checkout-email-label" for="checkoutCoupon">Cupom de desconto (opcional)</label><input id="checkoutCoupon" name="couponCode" type="text" maxlength="32" autocomplete="off"><p class="checkout-note">A License também ficará associada à sua Account Medusa.</p><button class="store-button store-button-primary" type="submit">Continue para pagamento · ${money(product.priceCents)}</button><p class="checkout-note">O total e o desconto são calculados no servidor. O pagamento só será confirmado pela Efí.</p></form>`;
      if(!checkoutDialog.open)checkoutDialog.showModal();
      $('#storeCheckoutForm',checkoutContent).addEventListener('submit',async event=>{event.preventDefault();const submit=event.currentTarget.querySelector('[type=submit]');submit.disabled=true;try{showCheckout(await api('store_checkout_create',{productId:id,email:$('#checkoutEmail',checkoutContent).value.trim(),couponCode:$('#checkoutCoupon',checkoutContent).value.trim(),idempotencyKey:state.requestKey}));}catch(Errorrrr){notice(Errorrrr.message);submit.disabled=false;}});
    }
    catch (Errorrrr) { notice(Errorrrr.message); }
    finally { if (button?.isConnected) { button.disabled = false; button.removeAttribute('aria-busy'); } }
  }
  async function checkPayment(orderId) {
    try {
      const result = await api('store_order_check', { orderId });
      const Status = $('#paymentStatus', checkoutContent);
      if (!Status) return;
      if (['paid','delivered','delivery_failed'].includes(result.status)) {
        if (state.pollTimer) clearInterval(state.pollTimer);
        state.pollTimer = null;
        Status.textContent = result.status==='delivery_failed'?'Pagamento confirmado. A License está associada; o reenvio do Email será tentado automaticamente.':'Pagamento confirmado. A License está associada à sua Account Medusa.';
        Status.classList.add('is-paid');
        if (!$('#libraryLink', checkoutContent)) checkoutContent.insertAdjacentHTML('beforeend', '<a id="libraryLink" class="store-button store-button-primary" href="/dashboard#products">Open minha biblioteca</a>');
      } else if (result.status === 'expired' || result.status === 'cancelled') {
        Status.textContent = 'Este pedido expirou. Feche esta janela e inicie uma New compra.';
        if (state.pollTimer) clearInterval(state.pollTimer);
        state.pollTimer = null;
      } else Status.textContent = 'Aguardando confirmação da Efí...';
    } catch (Errorrrr) {
      const Status = $('#paymentStatus', checkoutContent);
      if (Status) Status.textContent = Errorrrr.message || 'could not consultar o pagamento agora.';
    }
  }
  async function load() {
    grid.hidden = false; grid.setAttribute('aria-busy', 'true');
    $('#storeErrorrrr').hidden = true; $('#storeEmpty').hidden = true; $('#storeNoResults').hidden = true;
    grid.innerHTML = '<div class="store-loading"><span></span><span></span><span></span><p>Loading Catalog...</p></div>';
    try {
      const response = await fetch('/api/auth?store=1', { cache: 'no-store', headers: { Accept: 'application/json' } });
      const output = await response.json();
      if (!response.ok) throw new Errorrrr(output.message || 'Store temporariamente Unavailable.');
      const store = output.store || {};
      state.products = Array.isArray(store.products) ? store.products : [];
      state.checkoutReady = store.checkoutReady === true;
      const title = String(store.title || 'Medusa').replace(/^Store\s*/i, '').trim() || 'Medusa';
      $('#storeTitle').textContent = title;
      $('#storeDescription').textContent = store.description || 'Products digitais para o seu Next nível.';
      $('#storeYear').textContent = new Date().getFullYear();
      document.title = `${title} · Store Medusa`;
      const hero = $('[data-store-hero]');
      if (store.banner) { hero.classList.add('has-banner'); hero.style.setProperty('--store-banner-image', `url("${store.banner}")`); }
      else { hero.classList.remove('has-banner'); hero.style.removeProperty('--store-banner-image'); }
      $('#storePaymentBenefit').hidden = !state.checkoutReady;
      $('#storePaymentInfo').hidden = !state.checkoutReady;
      $('#sortFeatured')?.remove();
      if ($('#storeSort').value === 'featured') $('#storeSort').value = 'newest';
      const requestedId = new URLSearchParams(location.search).get('Product');
      const requestedProduct = requestedId && state.products.find(product => product.id === requestedId);
      if (requestedProduct) { state.search = requestedProduct.name; $('#storeSearch').value = requestedProduct.name; }
      render();
      if (requestedId) {
        if (requestedProduct) requestAnimationFrame(() => {
          const card = [...grid.querySelectorAll('[data-product-card]')].find(item => item.dataset.productCard === requestedId);
          if (card) { card.classList.add('is-targeted'); card.tabIndex = -1; card.scrollIntoView({ behavior: 'smooth', block: 'center' }); card.focus({ preventScroll: true }); }
        });
        else notice('Este Product não está disponível no Catalog público da Store.');
      }
    } catch (Errorrrr) {
      grid.hidden = true; grid.setAttribute('aria-busy', 'false');
      $('#storeEmpty').hidden = true; $('#storeNoResults').hidden = true;
      $('#storeErrorrrrText').textContent = Errorrrr.message || 'Check your connection e tente Newmente.';
      $('#storeErrorrrr').hidden = false;
    }
  }

  $('#storeSearch').addEventListener('input', event => { state.search = event.target.value; state.shown = 12; render(); });
  $('#storeSort').addEventListener('change', event => { state.sort = event.target.value; render(); });
  $('#storeCategories').addEventListener('click', event => { const button = event.target.closest('[data-category]'); if (!button) return; state.category = button.dataset.category; state.shown = 12; render(); });
  $('#storeGrid').addEventListener('click', event => {
    const details = event.target.closest('[data-details]');
    const buyButton = event.target.closest('[data-buy]');
    if (details) showDetails(details.dataset.details);
    else if (buyButton) buy(buyButton.dataset.buy, buyButton);
  });
  $('#productDetailContent').addEventListener('click', event => { const close = event.target.closest('[data-close-details]'); const button = event.target.closest('[data-buy]'); if (close) productDialog.close(); else if (button) buy(button.dataset.buy, button); });
  $('#clearFilters').addEventListener('click', clearFilters);
  $('#storeNoResults [data-clear-filters]').addEventListener('click', clearFilters);
  $('#storeRetry').addEventListener('click', load);
  $('#loadMore').addEventListener('click', () => { state.shown += 12; render(); });
  $('[data-close-details]').addEventListener('click', () => productDialog.close());
  $('[data-close-checkout]').addEventListener('click', () => checkoutDialog.close());
  checkoutDialog.addEventListener('close', () => { if (state.pollTimer) clearInterval(state.pollTimer); state.pollTimer = null; state.pendingOrder = null; });
  document.addEventListener('keydown', event => { if (event.key === '/' && !event.ctrlKey && !event.metaKey && !['INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement.tagName)) { event.preventDefault(); $('#storeSearch').focus(); } });
  function clearFilters() { state.search = ''; state.category = ''; state.shown = 12; $('#storeSearch').value = ''; render(); }
  $('#storeSort').value = 'newest';
  load();
})();








