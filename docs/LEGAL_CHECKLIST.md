# Check-list légale (Belgique)

Les pages légales sont des **brouillons structurés**, pas un avis juridique. Chaque information manquante est affichée
`[À COMPLÉTER]` sur le site. `npm run launch:check` liste ce qui reste.

## Identité de l'éditeur — `src/config/site.mjs` › `legal`
- [ ] Nom légal et forme juridique (personne physique / SRL…)
- [ ] Adresse géographique
- [ ] Numéro d'entreprise BCE
- [ ] Numéro de TVA ou régime de franchise, **validé par un comptable**
- [ ] Adresse e-mail de contact publique (`contactEmail`)
- [ ] Adresse de l'hébergeur GitHub, copiée depuis ses pages légales (`legal.host.address`)

## Documents à faire relire — `src/views/legal/{fr,en}/`
- [ ] Mentions légales (`legal-notice.njk`)
- [ ] Licence d'utilisation des modèles (`license.njk`)
- [ ] Confidentialité (`privacy.njk`) : formulaires contact et liste d'attente, durées de conservation (3 ans /
      12 mois après lancement — à valider), sous-traitants GitHub et Google, transferts hors UE
- [ ] Cookies (`cookies.njk`) : aucun cookie ; stockage local des brouillons uniquement
- [ ] Passer `legalVersion` de `…-draft` à la date de validation

## Liste d'attente (RGPD)
- [x] Case de consentement obligatoire, non cochée par défaut ; finalité unique (prévenir du lancement)
- [x] Effacement d'une adresse en un clic (menu FADEKIT)
- [ ] Au lancement : un seul e-mail, avec la possibilité de ne plus être contacté

## Avant d'ouvrir la vente (plus tard)
- [ ] Choisir la solution de paiement et l'hébergement de la partie vente (D-12)
- [ ] CGV, droit de rétractation pour contenu numérique (renonciation expresse), médiation
- [ ] Régime TVA, mentions de prix, factures (avis du comptable) ; prix validés (9,90 € / 29,90 €)

## Marketing
- [ ] Aucun avis, chiffre ou compteur inventé — **règle du projet**
- [ ] Photos ou marques de tiers dans les visuels : droits obtenus
