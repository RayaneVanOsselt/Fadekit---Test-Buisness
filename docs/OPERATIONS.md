# Exploitation au quotidien

Presque tout se fait depuis la feuille **FADEKIT — Pilotage**, menu **FADEKIT**, et le tableau de bord Mollie.
Aucune action n'exige d'ouvrir le code.

## Menu FADEKIT (Google Sheets)

| Action | Ce qu'elle fait |
|---|---|
| Synchroniser maintenant | envoie les e-mails en attente et met la feuille à jour (sinon automatique toutes les 5 min) |
| Rechercher une commande | par référence `FK-…` ou e-mail : statut, pack, licence, envois |
| Renvoyer l'accès (nouveau code) | génère un **nouveau** code pour la licence (l'ancien cesse de marcher) et l'envoie au client |
| Révoquer une licence | coupe l'accès (fraude, erreur) ; les appareils connectés perdent le pack |
| Offrir une licence | crée une licence gratuite pour un e-mail (presse, partenaire, geste commercial) |
| Créer un code promo | pourcentage, pack, nombre d'utilisations, date de fin ; le code s'affiche **une seule fois** |
| État du système | e-mails en attente, tâches en échec, commandes payées |

## Situations courantes

**Un client n'a pas reçu son e-mail.** Lui dire de vérifier les spams, ou d'utiliser « Recevoir un lien d'accès » sur
`/activation/` (lien valable 30 min). Sinon : menu › Renvoyer l'accès (nouveau code). Onglet *Erreurs* : cause d'un échec d'envoi.

**Un client a changé de téléphone.** Il ouvre `/activation/` et saisit à nouveau e-mail + code (ou demande un lien).
5 appareils maximum ; au-delà, le plus ancien est déconnecté.

**Remboursement.** Dans le tableau de bord Mollie : Paiements › le paiement › Rembourser. Le webhook met la commande
« remboursée » et la licence « révoquée » automatiquement (remboursement total). Un remboursement partiel garde
l'accès. **Rétractation** : si le client a coché « accès immédiat » au checkout, il a reconnu perdre son droit de
rétractation dès l'accès ; sinon son accès n'ouvre qu'après 14 jours et il peut se rétracter entre-temps. Les demandes
arrivent dans l'onglet *Messages* (formulaire `/retractation/`) : rembourser dans Mollie, la licence suit.

**Contestation (chargeback).** Mollie prévient par e-mail ; la licence est révoquée automatiquement. Répondre dans Mollie.

**Message du formulaire contact.** Arrive par e-mail à `OWNER_EMAIL` (répondre directement : l'adresse du client est
en « Répondre à ») et dans l'onglet *Messages*.

**Signal « many_signins » dans *Erreurs*.** Un même code a ouvert beaucoup de sessions (partage probable). Vérifier,
puis éventuellement *Renvoyer l'accès (nouveau code)* (nouveau code au vrai client) ou *Révoquer*.

## Modifier l'offre

| Je veux… | Où | Puis |
|---|---|---|
| changer un prix | `supabase/functions/_shared/catalog.js` (`priceCents`) | push `main` (site) + *Deploy Supabase* (API) |
| ouvrir Growth Pro à la vente | compléter les livrables, puis `status: 'ready'` dans le catalogue | idem + `npm run premium:upload` |
| ajouter un modèle gratuit | `templates/free/index.mjs` | `npm run content:validate && npm run previews` puis push |
| ajouter un modèle premium | source dans `content/premium/`, fiche dans `templates/catalog.mjs` | `npm run content:validate && npm run previews && npm run premium:upload` puis push |
| changer un texte du site | `src/i18n/fr.mjs` et `src/i18n/en.mjs` | push |

Détails pas à pas : docs/CHANGER-QUOI.md.

## Comptabilité

Les montants exacts (frais, versements, remboursements) sont dans Mollie › Rapports / Décomptes. Les frais de la
feuille sont des **estimations** (D-11). Exporter la feuille : Fichier › Télécharger › .xlsx ou .csv.

## Rotation des secrets

| Secret | Quand | Comment |
|---|---|---|
| `FK_OPS_SECRET` | fuite suspectée ou 1×/an | nouveau secret dans Supabase **et** dans les Script properties (`OPS_SECRET`) |
| `MOLLIE_API_KEY` | fuite suspectée | Mollie › Developers › régénérer, puis mettre à jour le secret Supabase |
| `FK_OUTBOX_KEY` | fuite suspectée | attendre « 0 e-mail en attente » (État du système), puis changer |
| `FK_CODE_PEPPER` | **jamais** après la 1re vente | le changer invalide tous les codes existants |
| mot de passe Supabase / tokens GitHub | 1×/an | dans les tableaux de bord concernés |

## Quotas à surveiller (plans gratuits)

- **Gmail** : 100 e-mails/jour (compte gratuit). Au-delà, envoi reporté au lendemain, rien n'est perdu.
- **Netlify** : 300 crédits/mois ; Netlify › Usage. Hors crédits = site en pause jusqu'au mois suivant (aucune facture).
- **Supabase** : 500 Mo de base, 1 Go de fichiers, 5 Go de sortie, 500 000 appels ; Project › Usage.
- Mettre une alerte e-mail de quota dans chaque tableau de bord quand l'option existe.
