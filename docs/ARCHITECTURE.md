# Architecture FADEKIT

```
 Navigateur (site Netlify)                    Supabase (plan Free)                         Mollie
 ─────────────────────────                    ─────────────────────                        ──────
 /checkout ── POST /checkout ───────────────▶ Edge Function "api" ── crée le paiement ───▶ API Mollie
      ◀──── checkoutUrl (mollie.com) ─────────     │  (prix lu dans le catalogue serveur)
 page de paiement Mollie (Bancontact, carte)       │
      │                                            │ ◀── webhook {id=tr_…} ─────────────── Mollie
      │                                            │ ── GET /payments/tr_… (relit le statut) ▶
 /commande/succes ── POST /orders/status ────▶     │  Postgres : fk_apply_payment()
      (statut lu sur le serveur, jamais l'URL)     │   → 1 licence + code (HMAC) + e-mail en file
                                                   │
 /activation ── POST /activate (e-mail+code) ─▶    │  fk_activate() → session d'appareil
 /bibliotheque ── GET /me, GET /files/:id ────▶    │  URL signée 2 min (bucket privé "premium")
 /studio ── GET /templates/:id (Bearer) ──────▶    │  source premium seulement si droit vérifié
                                                   │
 Google Apps Script (toutes les 5 min) ── POST /ops/pull (HMAC) ─▶ e-mails + lignes de feuille
   └ MailApp → client · Google Sheets « FADEKIT — Pilotage » ── POST /ops/ack ─▶ marqué envoyé / réessai
```

## Composants

| Élément | Emplacement | Rôle |
|---|---|---|
| Site statique | `src/` → `dist/` (`scripts/build.mjs`) | Pages FR/EN, Studio, checkout, activation, bibliothèque |
| API | `supabase/functions/api/handler.js` | Toutes les routes ; I/O injectées (testable en Node) |
| Point d'entrée Deno | `supabase/functions/api/index.js` | `Deno.serve` + adaptateurs REST/Storage |
| Catalogue | `supabase/functions/_shared/catalog.js` | Source unique des prix et droits (réexporté par `shared/catalog.js`) |
| Schéma SQL | `supabase/migrations/*.sql` | Tables, RLS, fonctions atomiques `fk_*` |
| Worker | `integrations/apps-script/Code.js` | E-mails (MailApp), feuille de pilotage, menu propriétaire |
| Simulateur local | `scripts/local-api.mjs` | Vrai handler + vrai SQL (PGlite) + faux Mollie + boîte mail locale |

## Routes de l'API (`/functions/v1/api`)
`GET /config` · `POST /checkout` · `POST /orders/status` · `POST /webhooks/mollie` · `POST /activate` ·
`POST /recover/request` · `POST /recover/consume` · `GET /me` · `POST /signout` · `GET /templates/:id` ·
`GET /files/:id?lang=` · `POST /contact` · `POST /withdrawal` · `POST /ops/pull|ack|admin` (signées HMAC).

## Modèle de sécurité
- **Paiement** : le webhook Mollie ne transporte qu'un identifiant ; le statut est toujours relu chez Mollie avec la
  clé secrète. Un faux webhook ne peut rien débloquer. Montant et devise comparés à la commande.
- **Licence** : créée uniquement dans `fk_apply_payment`, sous verrou de ligne, à la première transition vers
  « payé ». Contrainte `unique(order_id)` : un paiement ne peut jamais créer deux licences, même avec des webhooks
  en double ou simultanés. Remboursement total ou contestation → licence révoquée ; un état terminal ne régresse pas.
- **Code** `FADE-XXXX-XXXX-XXXX-XXXX` : 16 symboles Crockford base32 tirés par `crypto.getRandomValues` (80 bits).
  En base : `HMAC-SHA256(FK_CODE_PEPPER, code)` seulement. La copie nécessaire à l'e-mail est chiffrée
  (AES-256-GCM, `FK_OUTBOX_KEY`) puis effacée dès l'envoi ou l'abandon.
- **Activation** : e-mail + code, comparés côté serveur ; message d'erreur identique (pas d'énumération) ;
  10 essais / 15 min par IP et par e-mail ; 80 bits rendent la devinette impossible.
  1re activation horodatée une fois ; réutiliser e-mail + code sur un autre appareil ouvre une session
  (max 5 appareils, les plus anciens sont déconnectés) ; signal « many_signins » dans la feuille à 8, 20, 50 connexions.
- **Sessions** : jeton aléatoire 256 bits en `localStorage` (`fadekit:session`), stocké haché, 180 jours glissants,
  révocable (déconnexion, remboursement). Ce n'est pas le code d'activation.
- **Récupération** : lien à usage unique `…/activation/#r=…` (fragment : jamais envoyé aux serveurs ni dans le Referer),
  valable 30 min, consommé seulement au clic (pas par les scanners d'e-mails). Même réponse que l'adresse existe ou non.
- **Fichiers premium** : bucket Storage privé, URL signée de 2 minutes après vérification des droits.
  Les sources des modèles premium sont en base et servies seulement à une session qui possède le palier.
- **Base** : RLS activée sur toutes les tables, aucune politique ; `anon`/`authenticated` n'ont aucun droit ;
  seules les fonctions `fk_*` exécutées avec la clé serveur. Testé (`tests/integration/api.test.mjs`).
- **Worker** : requêtes signées `HMAC(FK_OPS_SECRET, ts.nonce.path.body)`, fenêtre ±5 min, nonce à usage unique.
- **Garde-fous commerce** : `COMMERCE_ENABLED=true` requis ; clé `live_` refusée sans `ALLOW_LIVE_PAYMENTS=true` ;
  un paiement `live` reçu alors que le live est interdit est ignoré. Le site affiche « mode test » quand c'est le cas.

## Fiabilité
- **File d'attente (outbox)** : chaque e-mail et chaque ligne de feuille est une tâche en base. Le worker la loue
  (5 min), l'exécute, l'acquitte. Échec → nouvel essai (1, 5, 15 min, 1, 3, 6, 12, 24 h…), abandon après 10 essais
  avec une ligne dans l'onglet « Erreurs ». Quota Gmail atteint → tâche reportée sans compter d'essai.
  Un e-mail perdu ne fait jamais perdre un paiement : la commande et la licence existent déjà ; le propriétaire peut
  renvoyer un nouveau code (menu FADEKIT › Renvoyer l'accès), le client peut demander un lien d'accès.
- **Mollie indisponible** au webhook → réponse 503 : Mollie renvoie le webhook plus tard.
- **Supabase Free** se met en pause après 7 jours d'inactivité : l'appel du worker toutes les 5 minutes génère
  l'activité nécessaire.

## Données dans Google Sheets
Commandes (réf., dates, e-mail, pack, montants, frais estimés, net estimé, remboursements, statut, licence,
statut e-mail, erreurs), Licences offertes, journal E-mails, Erreurs, Messages, Tableau de bord (formules).
**Jamais** de code d'activation, de jeton ou de secret. La base Supabase reste la source de vérité.
