# Déploiement

Première mise en service pas à pas : **docs/OWNER_SETUP.md**. Ce fichier sert de référence technique.

## Environnements

| Environnement | Site | API | Paiements |
|---|---|---|---|
| Local | `npm run dev` → http://localhost:8080 (sans API) | `npm run api:local` → http://localhost:8787 (Mollie simulé, PGlite, boîte mail `/__mail`) | simulés |
| Local branché | `FADEKIT_API_URL=http://localhost:8787 npm run dev` | simulateur local | simulés |
| Production — test | Netlify (`main`) | Supabase `…/functions/v1/api` | clé Mollie `test_`, `COMMERCE_ENABLED=true` |
| Production — réelle | idem | idem | clé `live_` **et** `ALLOW_LIVE_PAYMENTS=true` (décision du propriétaire) |

## Variables

**Netlify (build du site)** — Site configuration › Environment variables

| Variable | Exemple | Rôle |
|---|---|---|
| `SITE_URL` | `https://fadekit.netlify.app` | URL canonique, hreflang, sitemap, OG |
| `FADEKIT_API_URL` | `https://<ref>.supabase.co/functions/v1/api` | adresse de l'API (aussi ajoutée à la CSP `connect-src`) ; absente = vente fermée côté site |
| `NODE_VERSION` | `22` | déjà dans `netlify.toml` |

**Supabase (secrets de la fonction `api`)** — Edge Functions › Secrets

| Secret | Obligatoire | Rôle |
|---|---|---|
| `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY` | fournis automatiquement par Supabase | accès base/stockage |
| `FK_SERVICE_KEY` | si la clé automatique est refusée | clé `secret` (Project Settings › API Keys) |
| `SITE_URL` | oui | liens des e-mails, redirections Mollie |
| `ALLOWED_ORIGINS` | oui | origines CORS autorisées, séparées par des virgules |
| `MOLLIE_API_KEY` | pour vendre | `test_…` puis `live_…` |
| `COMMERCE_ENABLED` | pour vendre | `true` ouvre le checkout ; absent = fermé |
| `ALLOW_LIVE_PAYMENTS` | jamais sans le propriétaire | `true` autorise une clé `live_` |
| `FK_CODE_PEPPER` | oui | HMAC des codes — **ne jamais changer après la 1re vente** |
| `FK_OUTBOX_KEY` | oui | 32 octets base64url, chiffre la copie du code en attente d'envoi |
| `FK_OPS_SECRET` | oui | signature HMAC du worker Apps Script |
| `FK_SELLER_LINE`, `FK_VAT_NOTE` | avant les ventes réelles | mentions vendeur et TVA dans les e-mails |

**GitHub (Actions › Deploy Supabase)** : `SUPABASE_ACCESS_TOKEN`, `SUPABASE_DB_PASSWORD`, `SUPABASE_PROJECT_REF`.

**Apps Script (Script properties)** : `API_URL`, `OPS_SECRET` (= `FK_OPS_SECRET`), `OWNER_EMAIL`.

## Déployer

- **Site** : chaque push sur `main` → Netlify construit (`npm run build`) et publie `dist/`. Les commits qui ne touchent
  que `docs/`, `tests/`, `supabase/` ou `integrations/` sont ignorés (`netlify.toml` › `ignore`, 0 crédit).
- **API + base** : GitHub › Actions › *Deploy Supabase* › Run workflow › `DEPLOY`. Le workflow relance les tests, puis
  `supabase db push` (migrations dans l'ordre) et `supabase functions deploy api --no-verify-jwt`.
  Équivalent local : `npx supabase link --project-ref <ref> && npx supabase db push && npx supabase functions deploy api --no-verify-jwt`.
- **Contenu premium** : `npm run premium:upload` (lit `.env`, demande confirmation). Ré-exécutable : met à jour.
- **Worker Google** : recopier `integrations/apps-script/Code.js` dans l'éditeur Apps Script après une modification.

Adresse du webhook Mollie : calculée par l'API (`<API>/webhooks/mollie`) et transmise à chaque création de paiement.

## Vérifier après déploiement

1. `GET <API>/health` → `{"ok":true}` ; `GET <API>/config` → `commerce` et `mode` attendus.
2. Menu FADEKIT › *État du système* dans la feuille : e-mails en attente, tâches en échec.
3. Un achat en mode test de bout en bout (docs/OWNER_SETUP.md étape 6).

## Retour en arrière

- **Site** : Netlify › Deploys › choisir un déploiement précédent › *Publish deploy* (instantané, 0 build).
- **Fermer la vente immédiatement** : supprimer `COMMERCE_ENABLED` dans les secrets Supabase (effet immédiat,
  les clients existants gardent leurs accès).
- **API** : `git checkout <commit>` puis relancer *Deploy Supabase* sur ce commit, ou `supabase functions deploy api`.
- **Base** : les migrations sont additives ; ne jamais supprimer de table contenant des commandes. En cas de
  problème, restaurer une sauvegarde (ci-dessous) dans un nouveau projet.

## Sauvegardes

Le plan Free de Supabase ne fournit pas de sauvegarde téléchargeable : faire un export mensuel
`npx supabase db dump --data-only -f fadekit-AAAA-MM.sql` (avec le lien du projet) et le ranger **hors du dépôt**
(il contient des e-mails clients). La feuille « FADEKIT — Pilotage » est une copie lisible des commandes,
pas une sauvegarde complète. Conserver aussi une copie privée de `content/premium/`.
