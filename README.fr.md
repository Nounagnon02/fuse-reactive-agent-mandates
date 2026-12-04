# BLACKOUT — la protection reste active quand le signal s’arrête

BLACKOUT donne une autorisation temporaire à une application multichaîne. Quand les données cessent d’être fraîches, le contrat refuse les nouveaux emprunts, même si le service de renouvellement est arrêté. Le remboursement et le retrait sans dette restent possibles.

## Démarrage local

Avec Node.js 24 et les dépendances installées :

```sh
npm test
npm start
```

Ouvrir **http://127.0.0.1:4180**. Le tableau de bord comprend une vue de protection, les positions financières, un laboratoire de pannes et les preuves exportables. Aucun modèle IA ni fonds de test n’est nécessaire en local.

Les contrats s’exécutent réellement sur des réseaux locaux. Le transport Reactive est simulé. Les preuves locales ne sont pas des transactions publiques.

## État et preuves

[Rapport de finalisation](docs/blackout/COMPLETION.md) · [Comparaison actuelle](docs/blackout/reports/completion/comparison-local.md) · [Guide de déploiement](docs/blackout/README.md).

La validation publique attend un portefeuille de test alimenté. Une vraie extension de portefeuille doit encore être vérifiée sur les réseaux publics. Le projet est un prototype utilisant des jetons de test.

L’ancien projet FUSE est conservé : `npm run fuse:start`. [Documentation historique](docs/legacy-2026-11-21/FUSE-README.md).
