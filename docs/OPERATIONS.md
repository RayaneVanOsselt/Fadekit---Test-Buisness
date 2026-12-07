# Exploitation au quotidien

Tout se passe dans la feuille **FADEKIT — Pilotage** et dans ta boîte mail.

## Messages de contact
- Chaque message arrive par e-mail (sujet `[FADEKIT] Nouveau message de <prénom> — <sujet>`). Clique **Répondre**
  (ou le bouton « Répondre à <prénom> ») : la réponse part directement au visiteur, depuis ton adresse Gmail.
  Si le visiteur a écrit depuis le site anglais, l'e-mail l'indique : réponds en anglais.
- Il est aussi enregistré dans l'onglet *Messages*, statut `nouveau`. Après ta réponse, passe la cellule Statut à `traité` :
  le *Tableau de bord* compte les messages à traiter.

## Liste « Préviens-moi au lancement »
- Onglet *Liste d'attente* : une ligne par adresse et par pack (les doublons sont ignorés).
- Chaque nouvelle inscription t'envoie un e-mail `[FADEKIT] Nouvelle inscription — <pack> (<total> au total)`.
  Pour ne plus les recevoir : propriété du script `NOTIFY_WAITLIST` = `false`.
- Au lancement, écris **une fois** à ces adresses (en copie cachée, ou par un outil d'envoi avec désinscription).
- Quelqu'un ne veut plus être contacté : passe son Statut à `désinscrit`, ou supprime ses données (ci-dessous).

## Demande RGPD (accès ou effacement)
- Accès : filtre la feuille sur son adresse et envoie-lui les lignes.
- Effacement : menu **FADEKIT** › *Effacer les données d'une adresse (RGPD)…* (supprime ses lignes dans *Messages* et
  *Liste d'attente*). Supprime aussi les e-mails correspondants de ta boîte si nécessaire.

## Menu FADEKIT
| Action | Effet |
|---|---|
| Installer / vérifier | recrée les onglets manquants et le tableau de bord |
| M'envoyer un e-mail de test | t'envoie un exemple exact de l'e-mail « nouveau message », sans rien écrire dans la feuille |
| Quota d'e-mails restant | compte Gmail gratuit : 100 par jour ; au-delà, les messages sont enregistrés sans e-mail (signalé dans *Erreurs*) |
| Effacer les données d'une adresse | droit à l'effacement |

## Un e-mail n'est pas arrivé ?
Le message n'est jamais perdu : il est dans l'onglet *Messages*. L'onglet *Erreurs* (et le *Tableau de bord*) indique
pourquoi l'e-mail n'est pas parti : `OWNER_EMAIL` manquante, quota du jour atteint, autorisation Gmail retirée…
Regarde aussi le dossier Spam, puis teste avec le menu FADEKIT › *M'envoyer un e-mail de test*.

## Spam
Les robots qui remplissent le champ piège sont ignorés. Au-delà de 3 envois par adresse ou 40 envois au total en
10 minutes, le formulaire demande de patienter. Si du spam passe quand même, augmente la sévérité dans `LIMITS`
(`integrations/apps-script/Code.js`) puis publie une nouvelle version du déploiement.

## Modifier l'offre ou le site
Voir docs/CHANGER-QUOI.md. Toute modification fusionnée dans `main` est publiée automatiquement après les tests.

## Quotas à surveiller
- **Gmail** : 100 e-mails/jour (menu FADEKIT › quota).
- **GitHub Pages** : 100 Go de trafic/mois (limite souple), site ≤ 1 Go (actuellement ~2,4 Mo).
