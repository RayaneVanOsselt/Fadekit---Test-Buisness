# E-mails du formulaire de contact

Les e-mails sont envoyés par le **Google Apps Script** du projet (`integrations/apps-script/Code.js`, version 5),
depuis le compte Gmail qui possède la feuille « FADEKIT — Pilotage ». Pas d’EmailJS, pas de service payant :
le quota gratuit de Gmail (environ 100 e-mails par jour) suffit au lancement.

| Fichier | Contenu |
| --- | --- |
| `notification.html` | E-mail interne reçu par vous à chaque demande (exemple fictif). |
| `accuse-reception.html` | Accusé de réception reçu par le visiteur, en français (exemple fictif). |
| `apercu.html` | Les deux e-mails côte à côte, en mode clair et sombre, plus la version anglaise et les versions texte. Ouvrez-le dans votre navigateur. |

Ces fichiers sont **générés** à partir du vrai script : ne les modifiez pas à la main, changez `Code.js` puis lancez
`npm run emails:preview`.

## Les deux e-mails

**1. Notification interne (pour vous)**
- Objet : `[FADEKIT] Nouvelle demande · {pack} · {prénom}`, ou `[FADEKIT] Nouveau message de {prénom} — {sujet}`
  quand aucun pack n’est choisi.
- Contenu : logo, badge coloré du pack, tableau récapitulatif (prénom, e-mail, téléphone, salon, pack, sujet,
  langue, page d’origine, date à l’heure belge) et message.
- Boutons : « Répondre à {prénom} » (e-mail prérempli), « Appeler » et « WhatsApp » s’il a laissé un numéro.
- « Répondre » dans votre messagerie écrit directement au visiteur (Reply-To = son adresse).

**2. Accusé de réception (pour le visiteur, dans sa langue, en vouvoiement)**
- Objet : `Votre demande a bien été reçue · FADEKIT` (EN : `We have received your request · FADEKIT`).
- Contenu : salutation, récapitulatif (sujet, pack, date), « Et maintenant ? » en 3 étapes, boutons Studio et
  Packs, signature, rappel de la raison de l’e-mail et lien vers la politique de confidentialité.
- **Il ne recopie jamais le message du visiteur** : sinon n’importe qui pourrait utiliser le formulaire pour envoyer
  un texte de son choix à une adresse inconnue (spam envoyé depuis votre Gmail).
- Au plus un accusé par adresse et par 6 h. Si le quota du jour est presque atteint, votre notification passe
  d’abord et l’accusé est sauté.
- Si le visiteur répond, la réponse arrive chez vous (Reply-To = votre adresse).

## Réglages (Apps Script › Paramètres du projet › Propriétés du script)

| Propriété | Effet | Par défaut |
| --- | --- | --- |
| `OWNER_EMAIL` | Votre adresse, qui reçoit les notifications (obligatoire). | — |
| `SEND_ACK` | `false` coupe l’accusé de réception aux visiteurs. | activé |
| `REPLY_DELAY` | Délai annoncé dans l’accusé, par ex. `sous 48 h ouvrables`. Laissez vide tant que vous ne pouvez pas le tenir. | aucun délai annoncé |
| `SIGNATURE_NAME` | Signature, par ex. votre prénom suivi de `— FADEKIT`. | `L’équipe FADEKIT` |
| `SIGNATURE_PHONE` | Téléphone affiché sous la signature. | rien |
| `INSTAGRAM_URL` | Lien Instagram affiché sous la signature. | rien |
| `SITE_URL` | Adresse du site si vous passez à un nom de domaine (liens et logo). | adresse GitHub Pages |
| `NOTIFY_WAITLIST` | `false` coupe les e-mails « nouvelle inscription » de la liste d’attente. | activé |

## Tester

Dans la feuille : menu **FADEKIT › M’envoyer un e-mail de test** (notification) et
**FADEKIT › M’envoyer un exemple d’accusé de réception**. Rien n’est écrit dans la feuille.

## Règles de construction (compatibilité des messageries)

Mise en page en tableaux, styles en ligne, largeur maximale 600 px, police système (Arial), boutons « à
l’épreuve des balles » (VML pour Outlook), images en `https://` absolu, texte de prévisualisation (preheader),
mode sombre via `prefers-color-scheme` (Apple Mail, Outlook) et version texte brut jointe à chaque e-mail.
Tout ce que saisit le visiteur est échappé avant d’entrer dans le HTML.
