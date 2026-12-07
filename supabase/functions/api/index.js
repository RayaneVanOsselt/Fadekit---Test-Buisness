// Supabase Edge Function entry point (Deno). Deploy: npx supabase functions deploy api --no-verify-jwt
// Secrets (set with `npx supabase secrets set ...`, never committed): see docs/OWNER_SETUP.md.
import { createHandler } from './handler.js';
import { createRestDb, createStorage } from './lib/adapters.js';

const env = Deno.env.toObject();
const key = env.FK_SERVICE_KEY || env.SUPABASE_SERVICE_ROLE_KEY;

const handler = createHandler(env, {
  db: createRestDb({ url: env.SUPABASE_URL, key }),
  storage: createStorage({ url: env.SUPABASE_URL, key, bucket: 'premium' }),
  fetch,
});

Deno.serve(handler);
