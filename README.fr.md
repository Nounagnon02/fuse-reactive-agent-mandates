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

**Déployé sur les réseaux de test publics le 4 décembre 2026** (Reactive Lasna, Unichain Sepolia, Base Sepolia ; 11 contrats vérifiés `exact_match` sur Sourcify). La boucle complète sans keeper — `react()` Cron sur Lasna → callback sur Unichain → `react()` sur Lasna → callback sur Base — est documentée avec les hachages de transactions, la latence et les coûts dans [PUBLIC_EVIDENCE.md](docs/blackout/PUBLIC_EVIDENCE.md) : 30 renouvellements (médiane 1 s, p95 4 s entre l’observation Unichain et le renouvellement sur Base) et 3 scénarios d’incident publics réussis (arrêt des observations, statut INVALID, arrêt du renouvellement Reactive). Vidéo de démo (accéléré d’une exécution publique réelle, avec voix off en anglais) : **[sur YouTube](https://youtu.be/CA-m6bz2P9o)** · fichier : [blackout-public-demo-narrated.mp4](docs/blackout/media/blackout-public-demo-narrated.mp4) · version muette : [blackout-public-demo.mp4](docs/blackout/media/blackout-public-demo.mp4). Texte de soumission : [SUBMISSION.md](docs/blackout/SUBMISSION.md) · script de démo : [DEMO_SCRIPT.md](docs/blackout/DEMO_SCRIPT.md).

Non démontré en public : une vraie extension de portefeuille (les opérations utilisateur des scénarios ont été signées en ligne de commande par une clé de test) et le scénario scripté « données périmées » (budget de test épuisé). Les ticks Cron sont payés en continu par le solde du coordinateur : quand il est vide, le bail se ferme par conception jusqu’à son réapprovisionnement. Le projet est un prototype utilisant des jetons de test.

L’ancien projet FUSE est conservé : `npm run fuse:start`. [Documentation historique](docs/legacy-2026-11-21/FUSE-README.md).
