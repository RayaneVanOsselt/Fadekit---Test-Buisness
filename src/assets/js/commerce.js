// FADEKIT commerce front-end: checkout form, order status, library, access recovery.
// Rules: the server is the only authority (prices, payment status, entitlements);
// no personal data in URLs; no card data ever touches this site (Stripe Checkout).
import { api, getConfig } from './lib/api.js';
import { fmt, toast } from './lib/toast.js';
import { validate, setFieldError, setBusy, show, readJson, EMAIL_RE } from './lib/form-ui.js';

const $ = (s, r = document) => r.querySelector(s);
const LOCALE = document.documentElement.lang === 'en' ? 'en' : 'fr-BE';
const fmtDate = (iso) => {
  try {
    return new Intl.DateTimeFormat(LOCALE, { dateStyle: 'long' }).format(new Date(iso));
  } catch {
    return iso;
  }
};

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
  if (!cfg.commerceEnabled) return; // closed notice stays visible
  if (!product || !product.sellable) {
    $('[data-checkout-closed] .notice div').textContent = data.i18n.notSellable;
    return;
  }

  show(closed, false);
  show(form);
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
    let ok = true;
    const email = f.email.value.trim();
    setFieldError(f.email, EMAIL_RE.test(email) ? '' : data.i18n.errors.email);
    if (!EMAIL_RE.test(email)) ok = false;
    setFieldError(f.acceptTerms, f.acceptTerms.checked ? '' : data.i18n.errors.terms);
    if (!f.acceptTerms.checked) ok = false;
    if (isBusiness) {
      const hasCompany = f.company.value.trim().length > 1;
      setFieldError(f.company, hasCompany ? '' : data.i18n.errors.company);
      if (!hasCompany) ok = false;
    }
    if (!ok) {
      form.querySelector('[aria-invalid="true"]')?.focus();
      return;
    }

    const submit = $('[data-checkout-submit]', form);
    setBusy(submit, true);
    const res = await api('checkout', {
      method: 'POST',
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
        website: f.website.value, // honeypot
      },
      timeout: 20000,
    });
    if (res.ok && typeof res.data?.url === 'string' && /^https:\/\/checkout\.stripe\.com\//.test(res.data.url)) {
      toast(data.i18n.redirecting);
      location.assign(res.data.url);
      return;
    }
    setBusy(submit, false);
    errBox.textContent = res.status === 429 ? data.i18n.errors.rate : res.data?.error === 'not_sellable' ? data.i18n.notSellable : data.i18n.errors.generic;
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
  const link = (label, href, variant = '') => {
    const a = document.createElement('a');
    a.className = `btn${variant ? ` btn--${variant}` : ''}`;
    a.href = href;
    const l = document.createElement('span');
    l.className = 'btn__label';
    const s1 = document.createElement('span');
    s1.textContent = label;
    const s2 = s1.cloneNode(true);
    s2.setAttribute('aria-hidden', 'true');
    l.append(s1, s2);
    a.append(l);
    return a;
  };
  const reloadBtn = () => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'btn btn--secondary';
    b.innerHTML = '<span class="btn__label"><span></span></span>';
    b.querySelector('span span').textContent = o.reload;
    b.addEventListener('click', () => poll(0));
    return b;
  };

  if (expected === 'cancelled') return; // static content already correct; nothing was charged

  const cfg = await getConfig();
  if (!cfg.online) {
    setState('info', o.offlineTitle, o.offlineText, [link(o.requestLink, root.dataset.access, 'secondary')]);
    return;
  }

  let tries = 0;
  async function poll(delay) {
    if (delay) await new Promise((r) => setTimeout(r, delay));
    const res = await api('orders/current');
    const st = res.data?.status;
    if (res.ok && res.data?.orderId) {
      $('[data-order-id]', root).textContent = res.data.orderId;
      show($('[data-order-summary]', root));
    }
    if (st === 'paid' && res.data.accessFrom && new Date(res.data.accessFrom) > new Date()) {
      setState('ok', o.deferredTitle, fmt(o.deferredText, { date: fmtDate(res.data.accessFrom) }), [link(o.goLibrary, root.dataset.library)]);
    } else if (st === 'paid') {
      setState('ok', o.paidTitle, o.paidText, [link(o.goLibrary, root.dataset.library)]);
    } else if (st === 'pending' || st === 'open') {
      setState('wait', o.pendingTitle, o.pendingText, [reloadBtn()]);
      if (tries++ < 6) poll(1500 * tries);
    } else if (st === 'failed' || st === 'expired') {
      setState('warn', o.failedTitle, o.failedText, [link(o.retry, root.dataset.checkout), link(o.requestLink, root.dataset.access, 'ghost')]);
    } else {
      setState('info', o.unknownTitle, o.unknownText, [link(o.requestLink, root.dataset.access), reloadBtn()]);
    }
  }
  poll(0);
}

/* ============================================================== library */

async function initLibrary(root) {
  const { i18n: l, names } = readJson('library-i18n');
  const cfg = await getConfig();
  show($('[data-library-loading]', root), false);
  if (!cfg.online) return show($('[data-library-offline]', root));

  const res = await api('me');
  if (res.status === 401 || !res.ok) return show($('[data-library-signedout]', root));
  const purchases = Array.isArray(res.data?.purchases) ? res.data.purchases : [];
  if (!purchases.length) {
    show($('[data-library-empty]', root));
  } else {
    const list = $('[data-library-list]', root);
    list.replaceChildren(...purchases.map((p) => libraryItem(p, l, names, root)));
    show(list);
  }
  const wrap = $('[data-library-signout-wrap]', root);
  show(wrap);
  $('[data-library-signout]', wrap).addEventListener('click', async () => {
    await api('signout', { method: 'POST', body: {} });
    toast(l.signedOutDone);
    location.reload();
  });
}

function libraryItem(p, l, names, root) {
  const li = document.createElement('li');
  li.className = 'library-item card';
  const head = document.createElement('div');
  head.className = 'library-item__head';
  const h = document.createElement('h2');
  h.className = 'h3-size';
  h.textContent = names[p.sku] ?? p.sku;
  const meta = document.createElement('p');
  meta.className = 'tiny muted mono';
  const opensLater = p.accessFrom && new Date(p.accessFrom) > new Date();
  meta.textContent = p.status === 'revoked' ? l.revoked : opensLater ? fmt(l.opensOn, { date: fmtDate(p.accessFrom) }) : fmt(l.since, { date: fmtDate(p.createdAt) });
  head.append(h, meta);
  li.append(head);
  if (p.status !== 'active' || opensLater) return li;

  const files = Array.isArray(p.files) ? p.files : [];
  if (files.length) {
    const ul = document.createElement('ul');
    ul.className = 'library-files';
    for (const f of files) {
      const item = document.createElement('li');
      const a = document.createElement('a');
      a.className = 'link';
      a.href = `${document.body.dataset.api}files/${encodeURIComponent(f.id)}`;
      a.rel = 'nofollow';
      a.textContent = `${l.download} — ${f.name}`;
      item.append(a);
      ul.append(item);
    }
    li.append(ul);
  }
  if (p.studio) {
    const a = document.createElement('a');
    a.className = 'btn btn--sm';
    a.href = root.dataset.studioUrl;
    a.innerHTML = '<span class="btn__label"><span></span></span>';
    a.querySelector('span span').textContent = l.openStudio;
    li.append(a);
  }
  return li;
}

/* ============================================================== access (magic link) */

async function initAccess(root) {
  const cfg = await getConfig();
  const form = $('[data-access-form]', root);
  if (!cfg.online) {
    show($('[data-access-offline]', root));
    form.inert = true;
    form.setAttribute('aria-disabled', 'true');
    return;
  }

  // Token lives in the fragment (#t=...) so it is never sent to servers, logs or referrers.
  const m = location.hash.match(/^#t=([A-Za-z0-9_-]{20,200})$/);
  if (m) {
    const token = m[1];
    history.replaceState(null, '', location.pathname); // remove token from the address bar
    show($('[data-access-confirm]', root));
    $('[data-access-consume]', root).addEventListener('click', async (e) => {
      const btn = e.currentTarget;
      setBusy(btn, true);
      const res = await api('access/consume', { method: 'POST', body: { token } });
      if (res.ok) {
        location.assign(root.dataset.libraryUrl);
      } else {
        setBusy(btn, false);
        show($('[data-access-confirm]', root), false);
        show($('[data-access-invalid]', root));
      }
    });
  }

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const email = form.elements.email;
    email.dataset.error ||= document.documentElement.lang === 'en' ? 'Enter a valid email address.' : 'Saisis une adresse e-mail valide.';
    if (!validate([email])) return;
    const btn = form.querySelector('[type="submit"]');
    setBusy(btn, true);
    // Always the same answer, whether or not an order exists (no account enumeration)
    await api('access/request', { method: 'POST', body: { email: email.value.trim(), website: form.elements.website.value, lang: document.documentElement.lang } });
    setBusy(btn, false);
    show($('[data-access-sent]', form));
    email.value = '';
  });
}

/* ============================================================== boot */

const roots = {
  checkout: $('[data-checkout]'),
  order: $('[data-order-state]'),
  library: $('[data-library]'),
  access: $('[data-access]'),
};
if (roots.checkout) initCheckout(roots.checkout);
if (roots.order) initOrder(roots.order);
if (roots.library) initLibrary(roots.library);
if (roots.access) initAccess(roots.access);
