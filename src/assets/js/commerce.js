// FADEKIT commerce front-end: checkout form, order status, library.
// Rules: the server is the only authority (prices, payment status, entitlements); no personal
// data in URLs; no bank data ever touches this site (Mollie hosted checkout). Landing on the
// success page never unlocks anything: the licence is created by the server when MOLLIE confirms.
import { api, getConfig, session, isTrustedCheckoutUrl } from './lib/api.js';
import { fmt, toast } from './lib/toast.js';
import { setFieldError, setBusy, show, readJson, EMAIL_RE } from './lib/form-ui.js';

const $ = (s, r = document) => r.querySelector(s);
const LOCALE = document.documentElement.lang === 'en' ? 'en-GB' : 'fr-BE';
const CHECKOUT_KEY = 'fadekit:checkout'; // sessionStorage: { ref, token } of the last checkout in this tab
const fmtDate = (iso) => {
  try {
    return new Intl.DateTimeFormat(LOCALE, { dateStyle: 'long' }).format(new Date(iso));
  } catch {
    return iso;
  }
};

function el(tag, cls, text) {
  const n = document.createElement(tag);
  if (cls) n.className = cls;
  if (text != null) n.textContent = text;
  return n;
}

function btnLink(label, href, variant = '') {
  const a = el('a', `btn${variant ? ` btn--${variant}` : ''}`);
  a.href = href;
  const l = el('span', 'btn__label');
  const s2 = el('span', null, label);
  s2.setAttribute('aria-hidden', 'true');
  l.append(el('span', null, label), s2);
  a.append(l);
  return a;
}

/* ============================================================== checkout */

async function initCheckout(root) {
  const data = readJson('checkout-data');
  const form = $('[data-checkout-form]', root);
  const closed = $('[data-checkout-closed]', root);
  const errBox = $('[data-checkout-error]', root);
  const cfg = await getConfig();
  const sku = new URLSearchParams(location.search).get('sku')?.toUpperCase() ?? 'SOCIAL';
  const product = data.products[sku];

  // Summary always reflects the catalogue (display only — the server recomputes the price)
  if (product) {
    show($(`[data-sku-row="${sku}"]`, root));
    $('[data-total]', root).textContent = product.priceDisplay;
  }
  if (!cfg.commerceEnabled) return; // "sales not open yet" notice stays visible
  if (!product || !product.sellable) {
    $('[data-checkout-closed] .notice div').textContent = data.i18n.notSellable;
    return;
  }

  show(closed, false);
  show(form);
  if (cfg.mode === 'test') show($('[data-test-mode]', root));
  form.querySelectorAll('[data-pay-label]').forEach((n) => (n.textContent = fmt(data.i18n.pay, { price: product.priceDisplay })));

  const business = $('[data-business-fields]', form);
  form.addEventListener('change', (e) => {
    if (e.target.name === 'buyerType') show(business, e.target.value === 'business');
  });

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    show(errBox, false);
    const f = form.elements;
    const isBusiness = f.buyerType.value === 'business';
    const email = f.email.value.trim();
    const checks = [
      [f.email, EMAIL_RE.test(email), data.i18n.errors.email],
      [f.acceptTerms, f.acceptTerms.checked, data.i18n.errors.terms],
      ...(isBusiness ? [[f.company, f.company.value.trim().length > 1, data.i18n.errors.company]] : []),
    ];
    for (const [input, ok, msg] of checks) setFieldError(input, ok ? '' : msg);
    const firstBad = checks.find(([, ok]) => !ok);
    if (firstBad) return firstBad[0].focus();

    const submit = $('[data-checkout-submit]', form);
    setBusy(submit, true);
    const res = await api('checkout', {
      method: 'POST',
      auth: false,
      timeout: 20000,
      body: {
        sku,
        lang: data.lang,
        email,
        buyerType: f.buyerType.value,
        company: isBusiness ? f.company.value.trim() : '',
        vatNumber: isBusiness ? f.vatNumber.value.trim() : '',
        address: isBusiness ? f.address.value.trim() : '',
        acceptTerms: f.acceptTerms.checked,
        immediateAccess: f.immediateAccess.checked,
        marketing: f.marketing.checked,
        termsVersion: root.dataset.termsVersion,
        promo: f.promo?.value.trim() || undefined,
        website: f.website.value, // honeypot
      },
    });
    if (res.ok && isTrustedCheckoutUrl(res.data?.checkoutUrl)) {
      try {
        sessionStorage.setItem(CHECKOUT_KEY, JSON.stringify({ ref: res.data.orderRef, token: res.data.statusToken }));
      } catch {
        /* the success page will show the generic message */
      }
      toast(data.i18n.redirecting);
      location.assign(res.data.checkoutUrl);
      return;
    }
    setBusy(submit, false);
    const err = res.data?.error;
    errBox.textContent =
      res.status === 429 ? data.i18n.errors.rate : err === 'not_sellable' ? data.i18n.notSellable : err === 'promo_invalid' ? data.i18n.errors.promo : err === 'commerce_disabled' ? data.i18n.notSellable : data.i18n.errors.generic;
    show(errBox);
  });
}

/* ============================================================== order status */

async function initOrder(root) {
  const { i18n: o } = readJson('order-i18n');
  const expected = root.dataset.expected;
  const title = $('[data-order-title]', root);
  const text = $('[data-order-text]', root);
  const icon = $('[data-order-icon]', root);
  const actions = $('[data-order-actions]', root);

  const setState = (kind, t, body, buttons = []) => {
    const ico = { ok: 'check', wait: 'clock', warn: 'alert', info: 'info' }[kind] ?? 'info';
    icon.className = `state-icon state-icon--${kind}`;
    icon.innerHTML = `<svg class="icon" aria-hidden="true"><use href="#i-${ico}"/></svg>`;
    title.textContent = t;
    text.textContent = body;
    actions.replaceChildren(...buttons);
  };

  if (expected === 'cancelled') {
    try {
      sessionStorage.removeItem(CHECKOUT_KEY);
    } catch {
      /* ignore */
    }
    return; // static content already correct; nothing was charged
  }

  const cfg = await getConfig();
  if (!cfg.online) return setState('info', o.offlineTitle, o.offlineText);

  let saved = null;
  try {
    saved = JSON.parse(sessionStorage.getItem(CHECKOUT_KEY) ?? 'null');
  } catch {
    saved = null;
  }
  if (!saved?.ref || !saved?.token) return setState('info', o.unknownTitle, o.unknownText, [btnLink(o.goActivate, root.dataset.activation)]);

  $('[data-order-id]', root).textContent = saved.ref;
  show($('[data-order-summary]', root));

  const started = Date.now();
  async function poll() {
    const res = await api('orders/status', { method: 'POST', body: { orderRef: saved.ref, statusToken: saved.token }, auth: false });
    const d = res.data ?? {};
    const st = d.status;
    if (st === 'paid' || st === 'partially_refunded') {
      const deferred = d.accessFrom && new Date(d.accessFrom) > new Date(Date.now() + 60_000);
      return deferred
        ? setState('ok', o.deferredTitle, fmt(o.deferredText, { date: fmtDate(d.accessFrom), email: d.email }), [btnLink(o.goActivate, root.dataset.activation)])
        : setState('ok', o.paidTitle, fmt(o.paidText, { email: d.email }), [btnLink(o.goActivate, root.dataset.activation)]);
    }
    if (['failed', 'canceled', 'expired'].includes(st)) {
      return setState('warn', o.failedTitle, o.failedText, [btnLink(o.retry, root.dataset.checkout), btnLink(o.contact, root.dataset.contact, 'ghost')]);
    }
    if (res.status === 404) return setState('info', o.unknownTitle, o.unknownText, [btnLink(o.goActivate, root.dataset.activation)]);
    // open / pending / network hiccup: keep checking for ~3 minutes (Bancontact can take a moment)
    if (Date.now() - started < 180_000) {
      if (Date.now() - started > 8000) setState('wait', o.pendingTitle, o.pendingText, [btnLink(o.goActivate, root.dataset.activation, 'secondary')]);
      setTimeout(poll, Date.now() - started < 30_000 ? 2000 : 6000);
    }
  }
  poll();
}

/* ============================================================== library */

async function initLibrary(root) {
  const { i18n: l, names, lang } = readJson('library-i18n');
  const cfg = await getConfig();
  show($('[data-library-loading]', root), false);
  if (!cfg.online) return show($('[data-library-offline]', root));
  if (!session.get()) return show($('[data-library-signedout]', root));

  const res = await api(`me?lang=${lang}`);
  if (!res.ok) return show($('[data-library-signedout]', root));

  const account = $('[data-library-account]', root);
  account.textContent = fmt(l.account, { email: res.data.email });
  show(account);

  const files = Array.isArray(res.data.files) ? res.data.files : [];
  const licenses = Array.isArray(res.data.licenses) ? res.data.licenses : [];
  const list = $('[data-library-list]', root);
  list.replaceChildren(...licenses.map((p) => libraryItem(p, files, l, names, root)), freeItem(l, root));
  show(list);

  const wrap = $('[data-library-signout-wrap]', root);
  show(wrap);
  $('[data-library-signout]', wrap).addEventListener('click', async () => {
    await api('signout', { method: 'POST', body: {} });
    session.clear();
    toast(l.signedOutDone);
    location.reload();
  });
}

function freeItem(l, root) {
  const li = el('li', 'library-item card');
  const head = el('div', 'library-item__head');
  head.append(el('h2', 'h3-size', l.freeTitle), el('p', 'tiny muted', l.freeText));
  li.append(head, studioLink(l, root));
  return li;
}

function studioLink(l, root) {
  const a = btnLink(l.openStudio, root.dataset.studioUrl, 'secondary');
  a.classList.add('btn--sm');
  return a;
}

function libraryItem(p, files, l, names, root) {
  const li = el('li', 'library-item card');
  const head = el('div', 'library-item__head');
  const opensLater = p.access_from && new Date(p.access_from) > new Date();
  const meta =
    p.status === 'revoked'
      ? l.revoked
      : opensLater
        ? fmt(l.opensOn, { date: fmtDate(p.access_from) })
        : fmt(p.order_ref ? l.since : l.gift, { date: fmtDate(p.created_at) });
  head.append(el('h2', 'h3-size', names[p.sku] ?? p.sku), el('p', 'tiny muted mono', [meta, p.order_ref].filter(Boolean).join(' · ')));
  li.append(head);
  if (p.status !== 'active' || opensLater) {
    li.classList.add('is-locked');
    return li;
  }

  const mine = files.filter((f) => f.sku === p.sku || (p.sku === 'PRO' && f.sku === 'SOCIAL') || (p.sku === 'ELITE' && f.sku !== 'ELITE'));
  if (mine.length) {
    const ul = el('ul', 'library-files');
    for (const f of mine) {
      const item = el('li');
      const b = el('button', 'link library-download');
      b.type = 'button';
      b.textContent = `${l.download} — ${f.name}`;
      b.addEventListener('click', () => download(f.id, b, l));
      item.append(b);
      ul.append(item);
    }
    li.append(ul);
  }
  li.append(studioLink(l, root));
  return li;
}

async function download(id, button, l) {
  setBusy(button, true);
  const lang = document.documentElement.lang === 'en' ? 'en' : 'fr';
  const res = await api(`files/${encodeURIComponent(id)}?lang=${lang}`);
  setBusy(button, false);
  if (res.ok && typeof res.data?.url === 'string' && /^https?:\/\//.test(res.data.url)) {
    location.assign(res.data.url); // short-lived signed URL (2 minutes)
  } else {
    toast(res.status === 429 ? l.rate : l.downloadError, { kind: 'error' });
  }
}

/* ============================================================== boot */

const roots = { checkout: $('[data-checkout]'), order: $('[data-order-state]'), library: $('[data-library]') };
if (roots.checkout) initCheckout(roots.checkout);
if (roots.order) initOrder(roots.order);
if (roots.library) initLibrary(roots.library);
