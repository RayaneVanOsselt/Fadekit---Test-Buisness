// Minimal Mollie Payments API v2 client (fetch only, no SDK).
// Docs: https://docs.mollie.com/reference/create-payment · https://docs.mollie.com/reference/webhooks
// The webhook only carries a payment id: the real status is ALWAYS fetched from Mollie with our
// secret key, so a forged webhook cannot unlock anything.

const API = 'https://api.mollie.com/v2';

/** "9.90" -> 990 without floating point. */
export function toCents(value) {
  const m = /^(\d+)(?:\.(\d{1,2}))?$/.exec(String(value ?? ''));
  if (!m) return NaN;
  return Number(m[1]) * 100 + Number((m[2] ?? '0').padEnd(2, '0'));
}

export const fromCents = (c) => `${Math.floor(c / 100)}.${String(c % 100).padStart(2, '0')}`;

export function keyMode(apiKey) {
  if (/^live_/.test(apiKey ?? '')) return 'live';
  if (/^test_/.test(apiKey ?? '')) return 'test';
  return null;
}

/**
 * Indicative fee estimate in cents (Mollie public pricing, read 2026-12-07 — to verify on the
 * Mollie dashboard; real fees appear in Mollie invoices/settlements).
 */
export function estimateFeeCents(method, amountCents) {
  const table = { bancontact: [140, 25], creditcard: [180, 25], belfius: [90, 25], kbc: [90, 25], applepay: [180, 25], googlepay: [180, 25] };
  const t = table[method];
  if (!t) return null;
  return Math.round((amountCents * t[0]) / 10000) + t[1];
}

export function createMollie({ apiKey, fetchImpl = fetch }) {
  async function call(method, path, body) {
    const res = await fetchImpl(`${API}${path}`, {
      method,
      headers: { authorization: `Bearer ${apiKey}`, 'content-type': 'application/json', accept: 'application/hal+json' },
      body: body ? JSON.stringify(body) : undefined,
    });
    const data = await res.json().catch(() => null);
    if (!res.ok) {
      const err = new Error(`mollie ${res.status}: ${data?.detail ?? data?.title ?? 'error'}`);
      err.status = res.status;
      throw err;
    }
    return data;
  }

  return {
    async createPayment({ amountCents, description, redirectUrl, cancelUrl, webhookUrl, locale, methods, metadata }) {
      const body = {
        amount: { currency: 'EUR', value: fromCents(amountCents) },
        description: description.slice(0, 255),
        redirectUrl,
        cancelUrl,
        webhookUrl,
        locale,
        metadata,
      };
      if (methods?.length) body.method = methods;
      const p = await call('POST', '/payments', body);
      const checkoutUrl = p?._links?.checkout?.href;
      if (!p?.id || !checkoutUrl) throw new Error('mollie: missing checkout url');
      return { id: p.id, mode: p.mode, status: p.status, checkoutUrl };
    },
    getPayment: (id) => call('GET', `/payments/${encodeURIComponent(id)}`),
  };
}

/** Normalise a Mollie payment object into what the database needs. */
export function mapPayment(p) {
  const amountCents = toCents(p?.amount?.value);
  return {
    id: p.id,
    status: p.status,
    mode: p.mode === 'live' ? 'live' : 'test',
    method: p.method ?? null,
    currency: p?.amount?.currency,
    amountCents,
    refundedCents: p.amountRefunded ? toCents(p.amountRefunded.value) : 0,
    chargedBack: Boolean(p.amountChargedBack && toCents(p.amountChargedBack.value) > 0),
    orderRef: p?.metadata?.order_ref ?? null,
    feeEstimateCents: p.status === 'paid' ? estimateFeeCents(p.method, amountCents) : null,
  };
}
