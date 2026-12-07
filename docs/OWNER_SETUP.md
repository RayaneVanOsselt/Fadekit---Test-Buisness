# Mise en service — actions du propriétaire uniquement

Tout le code est prêt et testé. Il reste les étapes qui demandent **ton** identité, **tes** comptes ou **ta** décision.
Aucune ne nécessite de carte bancaire. Ne colle jamais un mot de passe, un code 2FA ou une clé secrète dans un chat :
tu les saisis toi-même dans les tableaux de bord indiqués.

Durée estimée : 1 h 30 à 2 h (hors délai de vérification Mollie).

---

## 0. Sauvegarde du contenu premium (5 min) — important

Les sources des modèles premium et les PDF du Social Pack sont dans `content/premium/` **uniquement sur ce Mac**
(volontairement exclus du dépôt public). Copie ce dossier dans un endroit privé : dépôt GitHub **privé**, clé USB,
ou drive personnel. Sans cette copie, une panne du Mac les ferait disparaître.

## 1. Générer 3 secrets (2 min, sur ton Mac)

Dans le Terminal, lance 3 fois :

```bash
node -e "console.log(require('crypto').randomBytes(32).toString('base64url'))"
```

Range les 3 valeurs dans ton gestionnaire de mots de passe sous les noms `FK_CODE_PEPPER`, `FK_OUTBOX_KEY`,
`FK_OPS_SECRET`. **Ne change jamais `FK_CODE_PEPPER` après la première vente** (les codes existants ne
fonctionneraient plus).

## 2. Supabase (20 min)

1. Crée un compte sur https://supabase.com (connexion avec GitHub possible). Plan **Free**. N'ajoute pas de carte.
2. **New project** : nom `fadekit`, région **Central EU (Frankfurt)** (données dans l'UE), mot de passe de base
   fort → gestionnaire de mots de passe. Note la **référence du projet** (les lettres dans l'URL `https://<ref>.supabase.co`).
3. Installe la base et l'API, au choix :
   - **Depuis GitHub (recommandé)** : dans le dépôt GitHub › Settings › Secrets and variables › Actions, crée
     `SUPABASE_ACCESS_TOKEN` (Supabase › Account › Access Tokens › Generate), `SUPABASE_DB_PASSWORD`,
     `SUPABASE_PROJECT_REF`. Puis Actions › **Deploy Supabase** › Run workflow › tape `DEPLOY`.
   - **Depuis le Mac** : `npx supabase login`, puis
     `npx supabase link --project-ref <ref>`, `npx supabase db push`, `npx supabase functions deploy api --no-verify-jwt`.
4. **Edge Functions › Secrets** (tableau de bord Supabase) : ajoute

   | Nom | Valeur |
   |---|---|
   | `SITE_URL` | l'adresse Netlify, ex. `https://fadekit.netlify.app/` (étape 4) |
   | `ALLOWED_ORIGINS` | la même adresse sans `/` final, ex. `https://fadekit.netlify.app` |
   | `MOLLIE_API_KEY` | ta clé **test** Mollie `test_…` (étape 3) |
   | `COMMERCE_ENABLED` | `true` seulement quand tu veux tester les achats (sinon absent = vente fermée) |
   | `FK_CODE_PEPPER`, `FK_OUTBOX_KEY`, `FK_OPS_SECRET` | les 3 secrets de l'étape 1 |
   | `FK_SELLER_LINE` | ligne vendeur des e-mails, ex. `FADEKIT — <nom légal> — <adresse> — BCE <n°>` |
   | `FK_VAT_NOTE` | mention TVA validée par ton comptable |

   Ne mets **pas** `ALLOW_LIVE_PAYMENTS` maintenant (voir étape 8). Si l'API répond « service key » dans les logs,
   ajoute `FK_SERVICE_KEY` = la clé **secret** de Project Settings › API Keys.
5. Envoie le contenu premium dans Supabase : copie `.env.example` en `.env`, remplis `SUPABASE_URL` et
   `SUPABASE_SECRET_KEY` (Project Settings › API Keys › secret), puis `npm run premium:upload` et tape `upload`.

## 3. Mollie (15 min + vérification par Mollie)

1. Crée un compte sur https://www.mollie.com (gratuit, sans abonnement).
2. Complète l'onboarding : identité, entreprise/activité, compte bancaire de versement, **profil de site**
   (adresse Netlify, activité « produits numériques »). Mollie vérifie avant d'autoriser les paiements réels.
3. Active **Bancontact** et **Cartes** dans Settings › Payment methods.
4. Developers › API keys : copie la clé **Test** (`test_…`) dans le secret Supabase `MOLLIE_API_KEY`.
   L'adresse du webhook est fixée par l'API, rien à configurer chez Mollie.

## 4. Netlify (10 min)

1. Crée un compte sur https://www.netlify.com (connexion avec GitHub), plan **Free**, sans carte.
2. Add new project › Import an existing project › GitHub › ce dépôt. Branche de production : `main`.
   Les réglages de build viennent de `netlify.toml`.
3. Site configuration › Environment variables : `SITE_URL` = ton adresse `https://….netlify.app`,
   `FADEKIT_API_URL` = `https://<ref>.supabase.co/functions/v1/api`. Puis Deploys › Trigger deploy.
4. Site configuration › Build & deploy › Branches : **Branch deploys : None** (chaque déploiement de production
   coûte 15 crédits sur 300/mois ; les aperçus de pull request sont gratuits).

## 5. Google : e-mails et « FADEKIT — Pilotage » (15 min)

1. Recommandé : crée un compte Gmail dédié à FADEKIT (c'est l'expéditeur des e-mails clients). Limite : 100 e-mails/jour.
2. Avec ce compte, crée une Google Sheet nommée **FADEKIT — Pilotage**.
3. Extensions › Apps Script. Remplace le contenu par `integrations/apps-script/Code.js`. Dans Project Settings,
   coche « Show appsscript.json » et colle `integrations/apps-script/appsscript.json`.
4. Project Settings › Script properties : `API_URL` = `https://<ref>.supabase.co/functions/v1/api`,
   `OPS_SECRET` = la valeur de `FK_OPS_SECRET`, `OWNER_EMAIL` = l'adresse qui reçoit les messages du formulaire contact.
5. Exécute la fonction `setup`, accepte les autorisations Google. Une fenêtre « FADEKIT est connecté » confirme.
   Le menu **FADEKIT** apparaît dans la feuille ; la synchronisation tourne toutes les 5 minutes.

## 6. Test complet en mode test (15 min)

Sur le site Netlify : achète le Social Pack avec ton e-mail, paie avec le moyen de test Mollie, vérifie la page
« Paiement confirmé », l'e-mail « Ton pack FADEKIT est prêt ! », l'activation, la bibliothèque, un téléchargement,
le Studio débloqué, la ligne dans la feuille. Puis rembourse ce paiement test dans Mollie : la licence doit passer
« révoquée » dans la feuille et le pack se reverrouiller.

## 7. Légal, fiscal, prix (hors code)

- Complète l'identité légale dans `src/config/site.mjs` (nom, forme, adresse, BCE, TVA, contact) — ou envoie-les et
  je les intègre. Fais relire CGV, licence, confidentialité (docs/LEGAL_CHECKLIST.md).
- Valide avec ton comptable le régime TVA et la mention de prix ; valide les prix (9,90 € / 29,90 €).
- `npm run launch:check` liste ce qui bloque encore.

## 8. Ouverture des ventes réelles (ta décision)

Seulement quand les étapes 6 et 7 sont faites et Mollie a validé ton compte : remplace `MOLLIE_API_KEY` par la clé
`live_…` et ajoute `ALLOW_LIVE_PAYMENTS` = `true` dans les secrets Supabase. Retour en arrière immédiat : supprime
`COMMERCE_ENABLED` (vente fermée) ou remets la clé `test_`.
