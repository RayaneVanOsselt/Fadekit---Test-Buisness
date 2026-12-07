# Check-list légale et fiscale (Belgique)

Les pages légales sont des **brouillons structurés**, pas un avis juridique. Chaque information manquante est affichée
`[À COMPLÉTER]` sur le site. `npm run launch:check` liste ce qui reste.
Aucune vente réelle tant que les cases ci-dessous ne sont pas cochées.

## Identité du vendeur — `src/config/site.mjs` › `legal`
- [ ] Nom légal et forme juridique (personne physique / SRL…)
- [ ] Adresse géographique (siège ou établissement)
- [ ] Numéro d'entreprise BCE
- [ ] Numéro de TVA ou régime de franchise (art. 56bis CTVA), **validé par un comptable**
- [ ] Adresse e-mail de contact publique (`contactEmail`)
- [ ] Adresse de l'hébergeur Netlify, copiée depuis ses pages légales (`legal.host.address`)

## Fiscalité
- [ ] Régime TVA confirmé ; mention de prix adaptée (« TVA comprise » ou mention de franchise) dans `FK_VAT_NOTE`
- [ ] Vente de services numériques à des particuliers d'autres pays de l'UE : règles OSS / seuil de 10 000 €
      à vérifier avec le comptable avant d'ouvrir hors Belgique
- [ ] Factures : besoin, numérotation et conservation (7 ans en Belgique) — la base garde chaque commande ; un module
      de facture sera ajouté selon l'avis du comptable
- [ ] Prix définitifs validés (9,90 € Social Pack, 29,90 € Growth Pro)

## Documents à faire relire — `src/views/legal/{fr,en}/`
- [ ] Mentions légales (`legal-notice.njk`)
- [ ] Conditions générales de vente (`terms.njk`) : produit numérique, prix TTC, paiement Mollie, livraison par code,
      5 appareils, remboursement, droit applicable belge, médiation (Service de Médiation pour le Consommateur)
- [ ] Rétractation (`/retractation/`) : 14 jours ; renonciation expresse via la case « accès immédiat » (art. VI.53, 13°
      CDE) ; sans cette case, l'accès ouvre après 14 jours — **comportement déjà codé**
- [ ] Licence d'utilisation des modèles (`license.njk`)
- [ ] Confidentialité (`privacy.njk`) : responsable de traitement, finalités, bases légales, durées, sous-traitants
      (Mollie, Supabase, Netlify, Google), droits RGPD, autorité (APD)
- [ ] Cookies (`cookies.njk`) : aucun cookie ; stockage local strictement nécessaire (session d'appareil)
- [ ] Passer `legalVersion` de `…-draft` à la date de validation (enregistrée avec chaque commande)

## Sous-traitants (RGPD)
- [ ] Accepter les DPA : Supabase (Project › Legal), Mollie (conditions marchand), Netlify (DPA en ligne), Google
- [ ] Région Supabase dans l'UE (Francfort) choisie à la création du projet

## Marketing
- [ ] Case newsletter décochée par défaut — **déjà le cas** ; aucun envoi tant qu'un outil de désinscription n'est pas en place
- [ ] Aucun avis, chiffre ou compteur inventé — **règle du projet**
- [ ] Photos ou marques de tiers dans les visuels marketing : droits obtenus
