-- FADEKIT — database schema (Supabase Postgres). Source of truth for orders, licences and access.
--
-- Security model
--  * Row Level Security is ENABLED on every table with NO policy: the public `anon` and
--    `authenticated` roles can read/write nothing. Only the Edge Function (service role) can.
--  * Every fk_* function is revoked from PUBLIC/anon/authenticated (service role only).
--  * Activation codes, session tokens and recovery tokens are stored as keyed hashes (HMAC-SHA256,
--    computed in the Edge Function). The only reversible copy of a code is AES-GCM encrypted in
--    `outbox.secret_enc` until the e-mail is delivered, then wiped.
--  * All money-relevant transitions happen inside single SQL functions (atomic, row-locked) so a
--    webhook received several times can never create two licences for one payment.

create table if not exists customers (
  id uuid primary key default gen_random_uuid(),
  email text not null unique check (email = lower(email) and length(email) between 3 and 254),
  lang text not null default 'fr' check (lang in ('fr', 'en')),
  marketing_opt_in boolean not null default false,
  created_at timestamptz not null default now()
);

create table if not exists promo_codes (
  id uuid primary key default gen_random_uuid(),
  code_hash text not null unique,
  label text not null,
  sku text,
  percent_off int check (percent_off between 1 and 100),
  amount_off_cents int check (amount_off_cents > 0),
  max_uses int not null default 1 check (max_uses > 0),
  uses int not null default 0,
  expires_at timestamptz,
  active boolean not null default true,
  created_at timestamptz not null default now(),
  check ((percent_off is null) <> (amount_off_cents is null))
);

create table if not exists orders (
  id uuid primary key default gen_random_uuid(),
  order_ref text not null unique,
  customer_id uuid not null references customers(id),
  email text not null,
  sku text not null,
  lang text not null default 'fr',
  amount_cents int not null check (amount_cents >= 0),
  list_price_cents int not null,
  discount_cents int not null default 0,
  promo_id uuid references promo_codes(id),
  currency text not null default 'EUR',
  status text not null default 'created' check (status in ('created', 'open', 'pending', 'paid', 'failed', 'canceled', 'expired', 'refunded', 'partially_refunded', 'charged_back')),
  provider text not null default 'mollie',
  provider_mode text check (provider_mode in ('test', 'live')),
  provider_payment_id text unique,
  payment_method text,
  fee_estimate_cents int,
  refunded_cents int not null default 0,
  status_token_hash text not null,
  buyer_type text not null default 'consumer' check (buyer_type in ('consumer', 'business')),
  company text,
  vat_number text,
  address text,
  terms_version text not null,
  immediate_access boolean not null,
  marketing_opt_in boolean not null default false,
  paid_at timestamptz,
  access_from timestamptz,
  last_webhook_at timestamptz,
  error text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists orders_customer_idx on orders(customer_id);

create table if not exists licenses (
  id uuid primary key default gen_random_uuid(),
  license_ref text not null unique,
  order_id uuid unique references orders(id),
  customer_id uuid not null references customers(id),
  sku text not null,
  code_hash text not null unique,
  source text not null default 'purchase' check (source in ('purchase', 'gift')),
  status text not null default 'active' check (status in ('active', 'revoked')),
  access_from timestamptz not null default now(),
  activated_at timestamptz,
  activation_count int not null default 0,
  revoked_at timestamptz,
  revoke_reason text,
  code_rotated_at timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists licenses_customer_idx on licenses(customer_id);

create table if not exists sessions (
  id uuid primary key default gen_random_uuid(),
  customer_id uuid not null references customers(id),
  token_hash text not null unique,
  created_at timestamptz not null default now(),
  last_seen_at timestamptz not null default now(),
  expires_at timestamptz not null,
  revoked_at timestamptz
);
create index if not exists sessions_customer_idx on sessions(customer_id);

create table if not exists recovery_tokens (
  id uuid primary key default gen_random_uuid(),
  customer_id uuid not null references customers(id),
  token_hash text not null unique,
  expires_at timestamptz not null,
  used_at timestamptz,
  created_at timestamptz not null default now()
);

-- Work queue for the Apps Script worker (e-mails + Google Sheets rows). Never loses a job:
-- failures are retried with backoff; after max attempts the job is 'dead' and reported.
create table if not exists outbox (
  id bigserial primary key,
  kind text not null check (kind in ('email', 'sheet')),
  topic text not null,
  ref text,
  payload jsonb not null default '{}'::jsonb,
  secret_enc text,
  status text not null default 'pending' check (status in ('pending', 'sending', 'sent', 'dead')),
  attempts int not null default 0,
  next_attempt_at timestamptz not null default now(),
  lease_until timestamptz,
  last_error text,
  created_at timestamptz not null default now(),
  sent_at timestamptz
);
create index if not exists outbox_due_idx on outbox(status, next_attempt_at);

create table if not exists webhook_events (
  id bigserial primary key,
  provider text not null,
  provider_id text not null,
  result text,
  received_at timestamptz not null default now()
);

create table if not exists rate_limits (
  key text not null,
  window_start timestamptz not null,
  hits int not null default 0,
  primary key (key, window_start)
);

create table if not exists ops_nonces (
  nonce text primary key,
  created_at timestamptz not null default now()
);

create table if not exists premium_templates (
  id text primary key,
  tier text not null check (tier in ('social', 'pro')),
  data jsonb not null,
  updated_at timestamptz not null default now()
);

create table if not exists premium_files (
  id text not null,
  lang text not null check (lang in ('fr', 'en')),
  sku text not null,
  path text not null,
  name text not null,
  size_bytes int,
  primary key (id, lang)
);

create table if not exists messages (
  id uuid primary key default gen_random_uuid(),
  kind text not null check (kind in ('contact', 'withdrawal')),
  email text not null,
  name text,
  order_ref text,
  topic text,
  body text,
  lang text not null default 'fr',
  created_at timestamptz not null default now()
);

create table if not exists audit_log (
  id bigserial primary key,
  actor text not null,
  action text not null,
  ref text,
  details jsonb,
  created_at timestamptz not null default now()
);

-- RLS on, no policies: nothing is reachable with the public keys.
do $$
declare t text;
begin
  foreach t in array array['customers','promo_codes','orders','licenses','sessions','recovery_tokens','outbox','webhook_events','rate_limits','ops_nonces','premium_templates','premium_files','messages','audit_log'] loop
    execute format('alter table %I enable row level security', t);
  end loop;
end $$;

/* ------------------------------------------------------------------ helpers */

create or replace function fk_tiers_for_sku(p_sku text) returns text[] language sql immutable as $$
  select case p_sku
    when 'SOCIAL' then array['free','social']
    when 'PRO' then array['free','social','pro']
    when 'ELITE' then array['free','social','pro']
    else array['free'] end;
$$;

-- Snapshot of an order for the Google Sheets "Commandes" tab (no secrets, no codes).
create or replace function fk_order_snapshot(p_order_id uuid) returns jsonb language sql stable as $$
  select jsonb_build_object(
    'order_ref', o.order_ref, 'created_at', o.created_at, 'paid_at', o.paid_at, 'email', o.email,
    'sku', o.sku, 'amount_cents', o.amount_cents, 'list_price_cents', o.list_price_cents,
    'discount_cents', o.discount_cents, 'currency', o.currency, 'status', o.status,
    'mode', o.provider_mode, 'method', o.payment_method, 'fee_estimate_cents', o.fee_estimate_cents,
    'refunded_cents', o.refunded_cents, 'buyer_type', o.buyer_type, 'company', o.company,
    'immediate_access', o.immediate_access, 'access_from', o.access_from,
    'license_ref', l.license_ref, 'license_status', l.status, 'activated_at', l.activated_at,
    'email_status', (select e.status from outbox e where e.kind = 'email' and e.ref = o.order_ref order by e.id desc limit 1),
    'error', o.error)
  from orders o left join licenses l on l.order_id = o.id where o.id = p_order_id;
$$;

create or replace function fk_enqueue_sheet(p_topic text, p_ref text, p_payload jsonb) returns void language sql as $$
  insert into outbox(kind, topic, ref, payload) values ('sheet', p_topic, p_ref, p_payload);
$$;

-- Fixed-window rate limiter. Returns true when the call is allowed.
create or replace function fk_rate_hit(p_key text, p_window_seconds int, p_limit int) returns boolean language plpgsql as $$
declare w timestamptz := to_timestamp(floor(extract(epoch from now()) / p_window_seconds) * p_window_seconds);
        n int;
begin
  insert into rate_limits(key, window_start, hits) values (p_key, w, 1)
  on conflict (key, window_start) do update set hits = rate_limits.hits + 1
  returning hits into n;
  if random() < 0.01 then delete from rate_limits where window_start < now() - interval '2 days'; end if;
  return n <= p_limit;
end $$;

create or replace function fk_use_nonce(p_nonce text) returns boolean language plpgsql as $$
begin
  insert into ops_nonces(nonce) values (p_nonce);
  if random() < 0.02 then delete from ops_nonces where created_at < now() - interval '1 day'; end if;
  return true;
exception when unique_violation then
  return false;
end $$;

/* ------------------------------------------------------------------ checkout */

create or replace function fk_create_order(
  p_order_ref text, p_email text, p_lang text, p_sku text, p_list_price_cents int,
  p_promo_hash text, p_status_token_hash text, p_buyer_type text, p_company text,
  p_vat_number text, p_address text, p_terms_version text, p_immediate_access boolean,
  p_marketing boolean
) returns jsonb language plpgsql as $$
declare c customers; pr promo_codes; disc int := 0; o orders;
begin
  insert into customers(email, lang, marketing_opt_in) values (lower(p_email), p_lang, p_marketing)
  on conflict (email) do update set marketing_opt_in = customers.marketing_opt_in or excluded.marketing_opt_in
  returning * into c;

  if p_promo_hash is not null then
    select * into pr from promo_codes where code_hash = p_promo_hash for update;
    if not found or not pr.active or pr.uses >= pr.max_uses or (pr.expires_at is not null and pr.expires_at < now())
       or (pr.sku is not null and pr.sku <> p_sku) then
      return jsonb_build_object('ok', false, 'error', 'promo_invalid');
    end if;
    disc := coalesce(pr.amount_off_cents, round(p_list_price_cents * pr.percent_off / 100.0)::int);
    disc := least(disc, p_list_price_cents);
  end if;

  insert into orders(order_ref, customer_id, email, sku, lang, amount_cents, list_price_cents, discount_cents,
    promo_id, status_token_hash, buyer_type, company, vat_number, address, terms_version, immediate_access, marketing_opt_in)
  values (p_order_ref, c.id, lower(p_email), p_sku, p_lang, p_list_price_cents - disc, p_list_price_cents, disc,
    pr.id, p_status_token_hash, p_buyer_type, nullif(p_company, ''), nullif(p_vat_number, ''), nullif(p_address, ''),
    p_terms_version, p_immediate_access, p_marketing)
  returning * into o;
  perform fk_enqueue_sheet('order', o.order_ref, fk_order_snapshot(o.id));
  return jsonb_build_object('ok', true, 'order_id', o.id, 'order_ref', o.order_ref, 'amount_cents', o.amount_cents, 'discount_cents', disc);
end $$;

create or replace function fk_attach_payment(p_order_ref text, p_payment_id text, p_mode text) returns jsonb language plpgsql as $$
begin
  update orders set provider_payment_id = p_payment_id, provider_mode = p_mode, status = 'open', updated_at = now()
  where order_ref = p_order_ref and provider_payment_id is null;
  return jsonb_build_object('ok', found);
end $$;

create or replace function fk_order_fail(p_order_ref text, p_error text) returns void language plpgsql as $$
begin
  update orders set status = 'failed', error = left(p_error, 300), updated_at = now() where order_ref = p_order_ref;
end $$;

-- Order status for the success page: requires the status token returned at checkout.
create or replace function fk_order_status(p_order_ref text, p_status_token_hash text) returns jsonb language sql stable as $$
  select coalesce((
    select jsonb_build_object('ok', true, 'order_ref', o.order_ref, 'status', o.status, 'sku', o.sku,
      'email', o.email, 'access_from', o.access_from, 'license', l.license_ref is not null)
    from orders o left join licenses l on l.order_id = o.id
    where o.order_ref = p_order_ref and o.status_token_hash = p_status_token_hash), jsonb_build_object('ok', false));
$$;

/* ------------------------------------------------------------------ payments (webhook) */

-- Applies the payment state fetched FROM MOLLIE (never from the browser). Idempotent.
-- p_new_* carry a freshly generated licence (hash + encrypted code) that is used only if
-- this call is the one that transitions the order to paid.
create or replace function fk_apply_payment(
  p_payment_id text, p_status text, p_mode text, p_method text, p_amount_cents int,
  p_refunded_cents int, p_charged_back boolean, p_fee_estimate_cents int,
  p_new_license_ref text, p_new_code_hash text, p_new_secret_enc text
) returns jsonb language plpgsql as $$
declare o orders; l licenses; new_status text; created boolean := false; revoked boolean := false; acc timestamptz;
begin
  select * into o from orders where provider_payment_id = p_payment_id for update;
  if not found then
    return jsonb_build_object('ok', false, 'error', 'unknown_payment');
  end if;
  if p_amount_cents <> o.amount_cents then
    update orders set error = 'amount_mismatch', updated_at = now(), last_webhook_at = now() where id = o.id;
    perform fk_enqueue_sheet('error', o.order_ref, jsonb_build_object('order_ref', o.order_ref, 'error', 'amount_mismatch'));
    return jsonb_build_object('ok', false, 'error', 'amount_mismatch');
  end if;

  new_status := case
    when p_charged_back then 'charged_back'
    when p_status = 'paid' and p_refunded_cents >= o.amount_cents and o.amount_cents > 0 then 'refunded'
    when p_status = 'paid' and p_refunded_cents > 0 then 'partially_refunded'
    when p_status = 'paid' then 'paid'
    when p_status in ('failed', 'canceled', 'expired') then p_status
    when p_status in ('open', 'pending', 'authorized') then 'pending'
    else o.status end;

  -- Terminal states never go back (a late "pending" webhook cannot undo a refund).
  if o.status in ('refunded', 'charged_back') and new_status not in ('refunded', 'charged_back') then
    new_status := o.status;
  end if;

  select * into l from licenses where order_id = o.id for update;

  if new_status in ('paid', 'partially_refunded') and l.id is null then
    acc := case when o.immediate_access then now() else now() + interval '14 days' end;
    insert into licenses(license_ref, order_id, customer_id, sku, code_hash, access_from)
    values (p_new_license_ref, o.id, o.customer_id, o.sku, p_new_code_hash, acc)
    returning * into l;
    created := true;
    update orders set paid_at = coalesce(paid_at, now()), access_from = acc where id = o.id;
    insert into outbox(kind, topic, ref, payload, secret_enc)
    values ('email', 'license', o.order_ref, jsonb_build_object('to', o.email, 'lang', o.lang, 'sku', o.sku,
      'order_ref', o.order_ref, 'license_ref', l.license_ref, 'amount_cents', o.amount_cents, 'currency', o.currency,
      'paid_at', now(), 'access_from', acc, 'immediate_access', o.immediate_access, 'buyer_type', o.buyer_type,
      'company', o.company, 'terms_version', o.terms_version), p_new_secret_enc);
    if o.promo_id is not null then update promo_codes set uses = uses + 1 where id = o.promo_id; end if;
  end if;

  if new_status in ('refunded', 'charged_back') and l.id is not null and l.status = 'active' then
    update licenses set status = 'revoked', revoked_at = now(), revoke_reason = new_status where id = l.id;
    revoked := true;
    insert into audit_log(actor, action, ref, details) values ('system', 'license_revoked', l.license_ref, jsonb_build_object('reason', new_status));
  end if;

  update orders set status = new_status, provider_mode = coalesce(p_mode, provider_mode), payment_method = coalesce(p_method, payment_method),
    refunded_cents = greatest(refunded_cents, p_refunded_cents), fee_estimate_cents = coalesce(p_fee_estimate_cents, fee_estimate_cents),
    last_webhook_at = now(), updated_at = now()
  where id = o.id;

  if new_status <> o.status or created or revoked then
    perform fk_enqueue_sheet('order', o.order_ref, fk_order_snapshot(o.id));
  end if;
  return jsonb_build_object('ok', true, 'order_ref', o.order_ref, 'previous', o.status, 'status', new_status,
    'license_created', created, 'license_revoked', revoked);
end $$;

/* ------------------------------------------------------------------ activation & sessions */

create or replace function fk_new_session(p_customer_id uuid, p_token_hash text, p_days int) returns void language plpgsql as $$
begin
  insert into sessions(customer_id, token_hash, expires_at) values (p_customer_id, p_token_hash, now() + make_interval(days => p_days));
  -- Keep at most 5 active devices per customer: the oldest are signed out.
  update sessions set revoked_at = now()
  where id in (select id from sessions where customer_id = p_customer_id and revoked_at is null and expires_at > now()
               order by last_seen_at desc offset 5);
end $$;

-- Email + code -> device session. The code must belong to a licence of THIS e-mail.
create or replace function fk_activate(p_email text, p_code_hash text, p_session_hash text, p_session_days int) returns jsonb language plpgsql as $$
declare l licenses; c customers; first boolean;
begin
  select * into l from licenses where code_hash = p_code_hash for update;
  if not found then return jsonb_build_object('ok', false, 'error', 'invalid'); end if;
  select * into c from customers where id = l.customer_id;
  if c.email <> lower(p_email) then return jsonb_build_object('ok', false, 'error', 'invalid'); end if;
  if l.status <> 'active' then return jsonb_build_object('ok', false, 'error', 'revoked'); end if;
  first := l.activated_at is null;
  update licenses set activated_at = coalesce(activated_at, now()), activation_count = activation_count + 1 where id = l.id;
  perform fk_new_session(c.id, p_session_hash, p_session_days);
  insert into audit_log(actor, action, ref, details) values ('customer', case when first then 'license_activated' else 'license_signin' end, l.license_ref, null);
  -- Possible code sharing: flag it in the owner's sheet (the owner decides whether to rotate/revoke).
  if l.activation_count + 1 in (8, 20, 50) then
    perform fk_enqueue_sheet('error', l.license_ref, jsonb_build_object('license_ref', l.license_ref, 'error', 'many_signins', 'count', l.activation_count + 1));
  end if;
  if first and l.order_id is not null then
    perform fk_enqueue_sheet('order', (select order_ref from orders where id = l.order_id), fk_order_snapshot(l.order_id));
  elsif first then
    perform fk_enqueue_sheet('license', l.license_ref, jsonb_build_object('license_ref', l.license_ref, 'email', c.email, 'sku', l.sku, 'source', l.source, 'status', l.status, 'activated_at', now()));
  end if;
  return jsonb_build_object('ok', true, 'first_activation', first, 'sku', l.sku, 'access_from', l.access_from);
end $$;

create or replace function fk_session(p_token_hash text) returns jsonb language plpgsql as $$
declare s sessions; c customers;
begin
  select * into s from sessions where token_hash = p_token_hash and revoked_at is null and expires_at > now();
  if not found then return jsonb_build_object('ok', false); end if;
  if s.last_seen_at < now() - interval '1 hour' then
    update sessions set last_seen_at = now(), expires_at = greatest(expires_at, now() + interval '180 days') where id = s.id;
  end if;
  select * into c from customers where id = s.customer_id;
  return jsonb_build_object('ok', true, 'customer_id', c.id, 'email', c.email, 'lang', c.lang,
    'tiers', coalesce((select jsonb_agg(distinct t) from licenses l, unnest(fk_tiers_for_sku(l.sku)) t
                        where l.customer_id = c.id and l.status = 'active' and l.access_from <= now()), '["free"]'::jsonb),
    'licenses', coalesce((select jsonb_agg(jsonb_build_object('license_ref', l.license_ref, 'sku', l.sku, 'status', l.status,
                          'access_from', l.access_from, 'created_at', l.created_at, 'activated_at', l.activated_at,
                          'order_ref', o.order_ref) order by l.created_at)
                        from licenses l left join orders o on o.id = l.order_id where l.customer_id = c.id), '[]'::jsonb));
end $$;

create or replace function fk_signout(p_token_hash text) returns void language sql as $$
  update sessions set revoked_at = now() where token_hash = p_token_hash and revoked_at is null;
$$;

-- Recovery: always answers the same way (no account enumeration). Creates a token + e-mail only
-- when the address owns at least one licence.
create or replace function fk_recovery_request(p_email text, p_token_hash text, p_secret_enc text, p_ttl_minutes int) returns jsonb language plpgsql as $$
declare c customers;
begin
  select * into c from customers where email = lower(p_email);
  if not found or not exists (select 1 from licenses where customer_id = c.id) then
    return jsonb_build_object('ok', true, 'queued', false);
  end if;
  -- at most 3 live recovery links per customer
  update recovery_tokens set used_at = now() where customer_id = c.id and used_at is null
    and id not in (select id from recovery_tokens where customer_id = c.id and used_at is null order by created_at desc limit 2);
  insert into recovery_tokens(customer_id, token_hash, expires_at) values (c.id, p_token_hash, now() + make_interval(mins => p_ttl_minutes));
  insert into outbox(kind, topic, ref, payload, secret_enc)
  values ('email', 'recovery', null, jsonb_build_object('to', c.email, 'lang', c.lang, 'ttl_minutes', p_ttl_minutes), p_secret_enc);
  return jsonb_build_object('ok', true, 'queued', true);
end $$;

create or replace function fk_recovery_consume(p_token_hash text, p_session_hash text, p_session_days int) returns jsonb language plpgsql as $$
declare r recovery_tokens;
begin
  select * into r from recovery_tokens where token_hash = p_token_hash for update;
  if not found or r.used_at is not null or r.expires_at < now() then
    return jsonb_build_object('ok', false, 'error', 'invalid');
  end if;
  update recovery_tokens set used_at = now() where id = r.id;
  perform fk_new_session(r.customer_id, p_session_hash, p_session_days);
  insert into audit_log(actor, action, ref) values ('customer', 'recovery_used', r.customer_id::text);
  return jsonb_build_object('ok', true);
end $$;

/* ------------------------------------------------------------------ outbox worker (Apps Script) */

create or replace function fk_outbox_lease(p_limit int, p_lease_seconds int) returns jsonb language plpgsql as $$
declare res jsonb;
begin
  with due as (
    select id from outbox
    where (status = 'pending' and next_attempt_at <= now()) or (status = 'sending' and lease_until < now())
    order by id limit p_limit for update skip locked
  ), upd as (
    update outbox o set status = 'sending', lease_until = now() + make_interval(secs => p_lease_seconds), attempts = o.attempts + 1
    from due where o.id = due.id returning o.*
  )
  select coalesce(jsonb_agg(jsonb_build_object('id', id, 'kind', kind, 'topic', topic, 'ref', ref, 'payload', payload,
    'secret_enc', secret_enc, 'attempts', attempts) order by id), '[]'::jsonb) into res from upd;
  return res;
end $$;

-- ok=true: delivered. ok=false: retry with backoff (1, 5, 15 min, 1, 3, 6, 12, 24 h…), dead after 10.
-- deferred=true: not attempted (e.g. daily e-mail quota reached) -> retry later without counting.
create or replace function fk_outbox_ack(p_id bigint, p_ok boolean, p_error text, p_deferred boolean) returns jsonb language plpgsql as $$
declare j outbox; delays int[] := array[1, 5, 15, 60, 180, 360, 720, 1440, 1440, 1440]; d int;
begin
  select * into j from outbox where id = p_id for update;
  if not found or j.status <> 'sending' then return jsonb_build_object('ok', false); end if;
  if p_ok then
    update outbox set status = 'sent', sent_at = now(), secret_enc = null, lease_until = null, last_error = null where id = p_id;
  elsif p_deferred then
    update outbox set status = 'pending', attempts = greatest(attempts - 1, 0), next_attempt_at = now() + interval '1 hour', lease_until = null, last_error = left(p_error, 300) where id = p_id;
  elsif j.attempts >= 10 then
    update outbox set status = 'dead', secret_enc = null, lease_until = null, last_error = left(p_error, 300) where id = p_id;
    insert into outbox(kind, topic, ref, payload) values ('sheet', 'error', j.ref, jsonb_build_object('job', j.id, 'topic', j.topic, 'ref', j.ref, 'error', left(p_error, 300), 'dead', true));
  else
    d := delays[least(j.attempts, 10)];
    update outbox set status = 'pending', next_attempt_at = now() + make_interval(mins => d), lease_until = null, last_error = left(p_error, 300) where id = p_id;
  end if;
  -- keep the order row's "email status" column in sync
  if j.kind = 'email' and j.topic = 'license' and j.ref is not null then
    perform fk_enqueue_sheet('order', j.ref, fk_order_snapshot((select id from orders where order_ref = j.ref)));
  end if;
  return jsonb_build_object('ok', true);
end $$;

/* ------------------------------------------------------------------ owner tools */

create or replace function fk_admin_find(p_query text) returns jsonb language sql stable as $$
  select coalesce(jsonb_agg(fk_order_snapshot(o.id) order by o.created_at desc), '[]'::jsonb)
  from (select * from orders where order_ref = upper(p_query) or email = lower(p_query) order by created_at desc limit 20) o;
$$;

-- New code for a licence (the old one stops working) + e-mail with the new code.
create or replace function fk_admin_rotate(p_license_ref text, p_code_hash text, p_secret_enc text, p_send_email boolean) returns jsonb language plpgsql as $$
declare l licenses; c customers; o orders;
begin
  select * into l from licenses where license_ref = upper(p_license_ref) for update;
  if not found then return jsonb_build_object('ok', false, 'error', 'not_found'); end if;
  if l.status <> 'active' then return jsonb_build_object('ok', false, 'error', 'revoked'); end if;
  select * into c from customers where id = l.customer_id;
  select * into o from orders where id = l.order_id;
  update licenses set code_hash = p_code_hash, code_rotated_at = now() where id = l.id;
  if p_send_email then
    insert into outbox(kind, topic, ref, payload, secret_enc)
    values ('email', 'license', o.order_ref, jsonb_build_object('to', c.email, 'lang', c.lang, 'sku', l.sku, 'order_ref', o.order_ref,
      'license_ref', l.license_ref, 'amount_cents', o.amount_cents, 'currency', coalesce(o.currency, 'EUR'), 'paid_at', o.paid_at,
      'access_from', l.access_from, 'immediate_access', o.immediate_access, 'buyer_type', o.buyer_type, 'company', o.company,
      'terms_version', o.terms_version, 'resend', true, 'gift', l.source = 'gift'), p_secret_enc);
  end if;
  insert into audit_log(actor, action, ref) values ('owner', 'license_rotated', l.license_ref);
  return jsonb_build_object('ok', true, 'email', c.email, 'sku', l.sku);
end $$;

create or replace function fk_admin_revoke(p_license_ref text, p_reason text) returns jsonb language plpgsql as $$
declare l licenses;
begin
  update licenses set status = 'revoked', revoked_at = now(), revoke_reason = left(p_reason, 200)
  where license_ref = upper(p_license_ref) and status = 'active' returning * into l;
  if not found then return jsonb_build_object('ok', false, 'error', 'not_found_or_revoked'); end if;
  insert into audit_log(actor, action, ref, details) values ('owner', 'license_revoked', l.license_ref, jsonb_build_object('reason', p_reason));
  if l.order_id is not null then
    perform fk_enqueue_sheet('order', (select order_ref from orders where id = l.order_id), fk_order_snapshot(l.order_id));
  else
    perform fk_enqueue_sheet('license', l.license_ref, jsonb_build_object('license_ref', l.license_ref, 'sku', l.sku, 'source', l.source, 'status', 'revoked'));
  end if;
  return jsonb_build_object('ok', true);
end $$;

create or replace function fk_admin_gift(p_email text, p_lang text, p_sku text, p_license_ref text, p_code_hash text, p_secret_enc text, p_send_email boolean, p_note text) returns jsonb language plpgsql as $$
declare c customers; l licenses;
begin
  insert into customers(email, lang) values (lower(p_email), p_lang)
  on conflict (email) do update set email = excluded.email returning * into c;
  insert into licenses(license_ref, customer_id, sku, code_hash, source) values (p_license_ref, c.id, p_sku, p_code_hash, 'gift') returning * into l;
  if p_send_email then
    insert into outbox(kind, topic, ref, payload, secret_enc)
    values ('email', 'license', null, jsonb_build_object('to', c.email, 'lang', p_lang, 'sku', p_sku, 'license_ref', l.license_ref, 'gift', true,
      'access_from', l.access_from, 'immediate_access', true), p_secret_enc);
  end if;
  insert into audit_log(actor, action, ref, details) values ('owner', 'license_gifted', l.license_ref, jsonb_build_object('note', p_note));
  perform fk_enqueue_sheet('license', l.license_ref, jsonb_build_object('license_ref', l.license_ref, 'email', c.email, 'sku', p_sku, 'source', 'gift', 'status', 'active', 'created_at', now(), 'note', p_note));
  return jsonb_build_object('ok', true, 'license_ref', l.license_ref);
end $$;

create or replace function fk_admin_promo(p_code_hash text, p_label text, p_sku text, p_percent_off int, p_amount_off_cents int, p_max_uses int, p_expires_at timestamptz) returns jsonb language plpgsql as $$
begin
  insert into promo_codes(code_hash, label, sku, percent_off, amount_off_cents, max_uses, expires_at)
  values (p_code_hash, p_label, p_sku, p_percent_off, p_amount_off_cents, p_max_uses, p_expires_at);
  insert into audit_log(actor, action, ref) values ('owner', 'promo_created', p_label);
  return jsonb_build_object('ok', true);
end $$;

create or replace function fk_save_message(p_kind text, p_email text, p_name text, p_order_ref text, p_topic text, p_body text, p_lang text) returns jsonb language plpgsql as $$
declare m messages;
begin
  insert into messages(kind, email, name, order_ref, topic, body, lang) values (p_kind, lower(p_email), p_name, upper(nullif(p_order_ref, '')), p_topic, p_body, p_lang) returning * into m;
  -- the owner is notified by e-mail (to the address configured in Apps Script) and in the sheet
  insert into outbox(kind, topic, ref, payload) values ('email', p_kind, m.order_ref,
    jsonb_build_object('to', '__owner__', 'reply_to', m.email, 'lang', p_lang, 'name', p_name, 'order_ref', m.order_ref, 'topic', p_topic, 'body', p_body, 'created_at', m.created_at));
  if p_kind = 'withdrawal' then
    insert into outbox(kind, topic, ref, payload) values ('email', 'withdrawal_ack', m.order_ref,
      jsonb_build_object('to', m.email, 'lang', p_lang, 'name', p_name, 'order_ref', m.order_ref, 'received_at', m.created_at));
  end if;
  perform fk_enqueue_sheet('message', m.id::text, jsonb_build_object('kind', p_kind, 'email', m.email, 'order_ref', m.order_ref, 'topic', p_topic, 'created_at', m.created_at));
  return jsonb_build_object('ok', true, 'received_at', m.created_at);
end $$;

create or replace function fk_premium_template(p_id text) returns jsonb language sql stable as $$
  select coalesce((select jsonb_build_object('ok', true, 'tier', tier, 'data', data) from premium_templates where id = p_id), jsonb_build_object('ok', false));
$$;

create or replace function fk_premium_file(p_id text, p_lang text) returns jsonb language sql stable as $$
  select coalesce((select jsonb_build_object('ok', true, 'sku', sku, 'path', path, 'name', name) from premium_files where id = p_id and lang = p_lang), jsonb_build_object('ok', false));
$$;

create or replace function fk_files_for(p_tiers text[], p_lang text) returns jsonb language sql stable as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', f.id, 'sku', f.sku, 'name', f.name, 'size', f.size_bytes) order by f.sku, f.id), '[]'::jsonb)
  from premium_files f where f.lang = p_lang and (fk_tiers_for_sku(f.sku))[array_length(fk_tiers_for_sku(f.sku), 1)] = any(p_tiers);
$$;

create or replace function fk_log_webhook(p_provider text, p_id text, p_result text) returns void language sql as $$
  insert into webhook_events(provider, provider_id, result) values (p_provider, p_id, left(p_result, 200));
$$;

create or replace function fk_health() returns jsonb language sql stable as $$
  select jsonb_build_object('ok', true,
    'pending_emails', (select count(*) from outbox where kind = 'email' and status in ('pending', 'sending')),
    'dead_jobs', (select count(*) from outbox where status = 'dead'),
    'orders_paid', (select count(*) from orders where status = 'paid'));
$$;

/* ------------------------------------------------------------------ lock down */

do $$
declare f record;
begin
  for f in select p.oid::regprocedure as sig from pg_proc p join pg_namespace n on n.oid = p.pronamespace
           where n.nspname = current_schema() and p.proname like 'fk\_%' loop
    execute format('revoke all on function %s from public', f.sig);
    if exists (select 1 from pg_roles where rolname = 'anon') then execute format('revoke all on function %s from anon', f.sig); end if;
    if exists (select 1 from pg_roles where rolname = 'authenticated') then execute format('revoke all on function %s from authenticated', f.sig); end if;
    if exists (select 1 from pg_roles where rolname = 'service_role') then execute format('grant execute on function %s to service_role', f.sig); end if;
  end loop;
end $$;

do $$
begin
  if exists (select 1 from pg_roles where rolname = 'anon') then
    execute 'revoke all on all tables in schema public from anon';
    execute 'revoke all on all sequences in schema public from anon';
  end if;
  if exists (select 1 from pg_roles where rolname = 'authenticated') then
    execute 'revoke all on all tables in schema public from authenticated';
    execute 'revoke all on all sequences in schema public from authenticated';
  end if;
end $$;
