# FUSE — un mandat précis pour un agent autonome

FUSE transforme une facture en intention signée, contrôle cette intention dans un coffre et propage les violations graves à un second réseau avec Reactive Omni. Un modèle qui se trompe ne doit pas pouvoir dépasser les permissions de sa session.

## Version livrée

La version locale fonctionne avec **un véritable modèle CPU, sans clé API**, et trois EVM indépendantes. L’interface française permet de configurer les quotas, bénéficiaires, plafond et durée, d’analyser une facture, d’éprouver les contrats, d’arrêter une session et d’exporter les preuves.

Validation du 21 novembre 2026 : **31 vérifications passent**, **70 factures évaluées**, **parcours IA → paiement → incident → révocation → refus validé**. Le modèle extrait correctement 57/70 factures ; les 13 autres sorties sont mal formées et rejetées avant signature. Voir [les résultats et leurs limites](docs/VALIDATION.md).

Le déploiement public reste à effectuer : l’équipe n’a pas encore de portefeuille de test alimenté. Le transport Reactive du laboratoire est simulé ; ses transactions ne sont pas des preuves publiques. Le contrôle visuel dans le navigateur n’a pas pu être effectué, car l’outil de navigateur était indisponible. Ni dépôt public ni vidéo finale ne sont publiés.

## Lancement

Prérequis : Node.js **24 ou ultérieur**, connexion pour télécharger les dépendances et le modèle au premier lancement, puis mémoire suffisante pour le modèle CPU. Son cache actuel représente environ 757 Mo, hors dépendances.

```sh
npm ci
cp .env.example .env
npm run model:setup
```

Dans `.env`, définir `MODEL_BACKEND=local`, puis :

```sh
npm test
npm start
```

Ouvrir l’adresse annoncée par le serveur. Par défaut : <http://127.0.0.1:4173>. **Dans le dossier de travail livré ici, `.env` est déjà configuré et le port est 4175**, car les ports précédents étaient occupés. Les archives excluent `.env`, le cache du modèle et les dépendances.

Sur Linux, `ONNXRUNTIME_NODE_INSTALL=skip npm ci` évite le téléchargement facultatif des composants GPU lorsque le runtime CPU fourni suffit. Le message µWS de Ganache indique son repli sur l’implémentation JavaScript ; les tests ont passé dans ce mode.

Le serveur reste sur l’ordinateur local. Les comptes de démonstration sont générés en mémoire et réinitialisés au redémarrage. Ne pas exposer ce serveur d’administration sur Internet.

## Démonstration de deux minutes

1. Créer une session : 60 FUSD sur Base, 40 sur Unichain, plafond de 20 FUSD.
2. Choisir « Facture normale », puis analyser : le modèle extrait 10 FUSD et le coffre confirme le paiement.
3. Remplacer le montant de cette facture par 500 FUSD et analyser : l’intention est signée, mais le coffre refuse le transfert et émet un incident persistant.
4. Observer le second coffre encore actif, puis utiliser « Relayer » dans le laboratoire.
5. Observer les deux coffres révoqués, tenter un autre paiement et exporter le journal.

Le bouton « Facture hostile » teste une injection d’instructions : le modèle peut l’ignorer ou produire une réponse invalide. Ne pas présenter cette réponse comme une compromission réussie si elle ne l’est pas. La facture de 500 FUSD constitue un test distinct de dépassement du mandat.

## Architecture et limites de confiance

- `contracts/FuseVault.sol` : signature EIP-712, nonce, expiration, bénéficiaires, jeton fixé, plafond, quota et révocation terminale de la session.
- `contracts/FuseCoordinator.sol` : origine autorisée, déduplication, deux destinations et relances limitées à trois par destination, espacées de 30 secondes.
- `lib/agent.mjs` : le modèle choisit des références vers les montants FUSD, adresses et réseaux réellement présents dans la facture. La résolution conserve les valeurs exactes ; elle ne décide pas à la place du modèle. Une réponse invalide ne reçoit aucune signature.
- `lib/local.mjs` : trois EVM Ganache ; contrats réellement exécutés, transport simulé avec les contrats de test `LocalSystem` et `LocalProxy`.
- `lib/testnet.mjs` : branchement aux contrats publics déployés, avec signatures par les clés de test configurées localement. Ce parcours n’a pas encore été validé sur les réseaux publics.
- `public/` : tableau de bord, états confirmés et journal. La connexion du portefeuille lit son adresse ; elle ne signe pas les opérations. Le serveur de démonstration reste le signataire propriétaire.

Les quotas sont préalloués ; ils ne sont pas un budget global synchronisé en temps réel. Un paiement conforme reste possible sur le réseau distant avant l’arrivée de la révocation. Une transaction réussie peut contenir un paiement refusé : vérifier ses événements. Un incident authentifié ne provoque pas de revert, afin de conserver l’événement nécessaire à Reactive.

Le modèle ne voit pas les clés. Le serveur qui conserve les clés de test fait partie du périmètre de confiance ; il ne constitue pas une architecture multi-utilisateur de production. Le modèle n’analyse que des factures textuelles synthétiques en FUSD sur les deux réseaux indiqués ; pas de PDF/OCR, autres devises ou vérification d’authenticité commerciale.

## Commandes de vérification

```sh
npm test                  # règles de sécurité et intégration locale
npm run compile           # ABI, bytecode et entrée standard JSON du compilateur
npm run evaluate          # 70 inférences réelles, modèle configuré requis
npm run evaluate:guards   # rejouer ces sorties sur les coffres locaux
npm run benchmark         # 30 boucles, transport local uniquement
npm run test:api           # serveur démarré requis
npm run test:ai            # serveur et modèle local configuré requis
```

L’évaluation IA conserve les sorties brutes, y compris les erreurs, dans `docs/reports/`. Les requêtes de l’application sont journalisées dans `data/ai-runs.jsonl`, ignoré par Git. L’export inclut les inférences de la session courante.

## Déploiement et soumission

Suivre [DEPLOIEMENT.md](docs/DEPLOIEMENT.md), puis [SOUMISSION.md](docs/SOUMISSION.md). Le manifeste est enregistré au fur et à mesure ; un déploiement interrompu doit être examiné avant une nouvelle tentative pour éviter des doublons. Les coffres inconnus ou les réseaux indisponibles ne doivent jamais être présentés comme protégés.

Les sources du SDK Omni sont figées au commit documenté dans [DEPENDENCIES.md](docs/DEPENDENCIES.md). `LocalSystem` et `LocalProxy` sont exclusivement des outils de laboratoire ; le script public déploie seulement le coordinateur, les coffres et les jetons de test.

## Licence

Le code FUSE est sous MIT. Les dépendances conservent leurs licences ; certains fichiers du SDK Reactive portent `UNLICENSED`. La licence FUSE ne leur accorde aucun droit supplémentaire : clarifier leur redistribution avant de publier le dépôt. Le logo fourni est une proposition générée avec Imagegen. Les contrats ne sont pas audités et cette version est destinée aux jetons de test.
