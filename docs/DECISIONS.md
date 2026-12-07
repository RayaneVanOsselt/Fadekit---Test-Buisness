# Décisions

Chaque décision : contexte, choix, raisons, sources officielles consultées (date de lecture).

---

## D-07 · 2026-12-07 · Paiement : Mollie (Stripe abandonné)

**Contexte.** Le propriétaire abandonne Stripe. Critères : aucun frais fixe, produits numériques acceptés,
Bancontact (et cartes), confirmation sécurisée par API/webhook, mode test, frais bas, versements sur compte bancaire.

**Choix : Mollie** (prestataire de paiement européen, page de paiement hébergée).

| Critère | Mollie (lu sur mollie.com/en/pricing le 2026-12-07) |
|---|---|
| Frais fixes | « no setup fees, monthly fees, or minimums » (FAQ de la page tarifs) |
| Bancontact | **1,40 % + 0,25 €** par transaction |
| Cartes Visa/Mastercard grand public EEE | **1,80 % + 0,25 €** · cartes professionnelles EEE 2,90 % + 0,25 € · hors EEE 3,25 % + 0,25 € |
| KBC/CBC, Belfius Pay | 0,90 % + 0,25 € |
| Apple Pay / Google Pay | tarif de la carte utilisée |
| Versements | 5 versements/mois gratuits, puis 0,25 € par versement supplémentaire |
| Remboursements / rétrofacturations | **non affichés** sur la page tarifs → à vérifier dans le tableau de bord Mollie |
| Mode test | clé `test_…` disponible dans le tableau de bord, paiements simulés |
| Confirmation | webhook (id seulement) + lecture du paiement via l'API avec la clé secrète |

Coût par vente (frais Mollie seulement, hors TVA éventuelle) :

| Pack | Bancontact | Carte EEE grand public | KBC/Belfius |
|---|---|---|---|
| Social Pack 9,90 € | 0,39 € | 0,43 € | 0,34 € |
| Growth Pro 29,90 € | 0,67 € | 0,79 € | 0,52 € |

Écarté : **PayPal** — pas de Bancontact natif et frais plus élevés sur les petits paniers
(https://www.paypal.com/be/webapps/mpp/merchant-fees). Stripe : écarté par le propriétaire.

Sources : https://www.mollie.com/en/pricing · https://www.mollie.com/en/payments/bancontact ·
https://docs.mollie.com/reference/create-payment · https://docs.mollie.com/reference/webhooks

## D-08 · 2026-12-07 · Hébergement et backend : Netlify + Supabase + Google (Cloudflare abandonné)

**Contexte.** Cloudflare abandonné par le propriétaire. Besoin : site, base de données sécurisée, API, webhooks,
génération de codes, authentification client, protection du premium, e-mails, Google Sheets, fonctionnement
ordinateur éteint, adresse web gratuite, 0 €/mois, aucun dépassement facturable.

**GitHub Pages écarté pour le site** : la documentation GitHub exclut l'usage de Pages pour faire tourner une
activité commerciale en ligne (https://docs.github.com/en/pages/getting-started-with-github-pages/github-pages-limits).
GitHub reste le dépôt de code + l'intégration continue (Actions gratuites pour un dépôt public).

| Service | Rôle | Limites du plan gratuit (lues le 2026-12-07) | Dépassement |
|---|---|---|---|
| **Netlify Free** | pages du site, adresse `*.netlify.app` | 300 crédits/mois ; déploiement de production 15 crédits ; bande passante 20 crédits/Go ; requêtes 2 crédits/10 000 ; aperçus de déploiement 0 crédit | « Hard limit » : sites mis en pause (« Site not available ») jusqu'au mois suivant, **pas de facturation automatique** |
| **Supabase Free** | Postgres, Edge Function `api`, Storage privé | 500 Mo de base ; 1 Go de fichiers ; 5 Go de sortie ; 500 000 appels de fonctions/mois ; 2 projets actifs ; pause après 7 jours d'inactivité (relance possible 1 an) | aucune carte enregistrée → rien ne peut être facturé ; comportement exact en cas de dépassement non précisé sur la page tarifs |
| **Google Apps Script + Gmail + Sheets** | e-mails, pilotage, tâche planifiée | compte Gmail : 100 destinataires/jour, 20 000 appels URL/jour, 90 min de déclencheurs/jour, 6 min par exécution ; Workspace : 1 500 e-mails/jour | e-mails reportés au lendemain, jamais perdus |
| **GitHub** | code, CI | dépôt public : Actions gratuites | — |

Pourquoi ce trio :
- **Netlify** : usage commercial autorisé sur le plan gratuit, pause plutôt que facture, en-têtes de sécurité (`_headers`).
  Le site pèse ~2,4 Mo au total ; une visite type < 1 Mo : 300 crédits couvrent ~8 déploiements + plusieurs Go de trafic.
  `netlify.toml` saute la construction quand seuls les docs changent (0 crédit).
- **Supabase** : Postgres réel (transactions, verrous, contraintes d'unicité = garanties anti-doublon), fonctions serveur
  pour les webhooks Mollie, stockage privé avec URL signées, usage commercial autorisé par ses conditions.
  Le worker Apps Script appelle l'API toutes les 5 min : activité suffisante pour éviter la pause (~8 600 appels/mois,
  < 2 % du quota).
- **Apps Script** : envoie depuis le compte Google du propriétaire sans domaine ni service payant, tourne sur les
  serveurs Google (ordinateur éteint), écrit directement dans la feuille « FADEKIT — Pilotage ».
- **Firebase** écarté : Cloud Functions exige le plan Blaze (paiement à l'usage avec carte). **Render** écarté : service
  gratuit mis en veille et base gratuite à durée limitée. **Cloudflare** : exclu par le propriétaire.

Sources : https://www.netlify.com/pricing/ ·
https://docs.netlify.com/manage/accounts-and-billing/billing/billing-for-credit-based-plans/how-credits-work/ ·
https://www.netlify.com/blog/introducing-netlify-free-plan · https://supabase.com/pricing ·
https://supabase.com/docs/guides/platform/free-project-pausing · https://supabase.com/terms ·
https://developers.google.com/apps-script/guides/services/quotas

**Coût mensuel fixe : 0 €.** Coût variable : frais Mollie par vente (tableau D-07). Pas de nom de domaine acheté.

## D-09 · 2026-12-07 · Accès aux packs par code d'activation

E-mail + code unique `FADE-XXXX-XXXX-XXXX-XXXX` envoyé après paiement confirmé par Mollie (pas de compte avec mot
de passe). Raisons : aucun mot de passe à gérer pour le client ni à protéger pour nous, multi-appareils sans
racheter, révocable, compatible avec un envoi d'e-mail asynchrone. Détails de sécurité : docs/ARCHITECTURE.md.

## D-10 · 2026-12-07 · File d'attente plutôt qu'appels directs à Google

L'API n'appelle jamais Google directement : elle écrit des tâches (e-mails, lignes de feuille) en base, que le worker
Apps Script vient chercher. Raisons : aucun identifiant Google à stocker côté serveur, aucune perte si Gmail ou Sheets
est indisponible, réessais automatiques, quota Gmail respecté.

## D-11 · 2026-12-07 · Frais affichés dans Sheets = estimation

Les frais réels Mollie dépendent du moyen et du type de carte ; la feuille affiche une **estimation** d'après les
tarifs publics (colonne « Frais estimés »). Les montants exacts sont ceux des factures/décomptes Mollie.

---

Décisions antérieures (D-01 à D-06, lots A–B) : site statique vanilla + Nunjucks, Studio canvas unique pour aperçu et
export, sources premium privées hors dépôt public, aucun cookie, bilingue FR/EN, design « dark + lime ».
