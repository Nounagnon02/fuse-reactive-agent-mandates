# Passage aux réseaux publics

## Ce qui manque aujourd’hui

L’équipe a confirmé ne pas disposer encore d’un portefeuille de test alimenté. Aucun contrat public n’a été déployé par ce projet, et aucun hash local ne doit être présenté comme public.

## Préparer les accès

Créer un portefeuille réservé aux tests et obtenir des jetons de frais sur les trois réseaux. Les jetons FUSD sont créés par le script ; il faut d’abord les jetons natifs pour payer les transactions.

| Réseau | Chain ID | Jeton de frais | Source officielle pour l’accès |
|---|---:|---|---|
| Base Sepolia | 84532 | ETH de test | [Coinbase : exemple de faucet Base Sepolia](https://docs.cdp.coinbase.com/wallet-api/docs/quickstart) |
| Unichain Sepolia | 1301 | ETH de test | [Liste officielle des faucets](https://developers.uniswap.org/docs/unichain/tools/faucets) |
| Reactive Lasna | 5318007 | REACT de test | [Reactive : accès aux REACT de test](https://dev.reactive.network/debugging) |

Sources consultées le 21 novembre 2026. Les conditions des faucets peuvent changer. Utiliser uniquement les réseaux de test. Aucun secret ne doit être envoyé dans le chat ou ajouté au dépôt.

Configurer `.env` à partir de `.env.example` :

- `BASE_RPC`, `UNICHAIN_RPC`, `LASNA_RPC` : les points d’accès des réseaux de test.
- `DEPLOYER_KEY` : clé du propriétaire, alimentée sur les trois réseaux.
- `SESSION_KEY` : une clé distincte, dédiée à l’agent ; elle signe les intentions et n’a pas besoin de frais.
- `BASE_RECIPIENT`, `UNICHAIN_RECIPIENT` : bénéficiaires de démonstration.
- Les adresses de proxy figurent dans l’exemple. Revérifier les [destinations officielles Reactive](https://dev.reactive.network/) avant déploiement. Le script contrôle le réseau et la présence de code, ce qui ne remplace pas la vérification de l’adresse officielle.

Le script prévoit des dépôts initiaux de **0,1 REACT** dans le coordinateur et **0,005 ETH de test par coffre**. Il faut en plus les frais de déploiement et d’utilisation ; ces dépôts ne constituent pas une estimation du coût total.

## Déployer

```sh
node scripts/deploy.mjs
node scripts/deploy.mjs --broadcast
```

La première commande ne déploie rien. La seconde signe les transactions avec la clé configurée. Elle crée le coordinateur, deux jetons et deux coffres, leur transfère 10 000 FUSD chacun et verrouille les deux destinations.

Le manifeste `data/deployment-<timestamp>.json` conserve les adresses et les transactions. Vérifier `configured: true`. En cas d’erreur, conserver ce fichier et les reçus avant toute nouvelle tentative ; le script ne reprend pas automatiquement un déploiement incomplet.

Le compilateur produit `artifacts/build-input.json` pour la vérification des sources dans les explorateurs : Solidity 0.8.38, optimiseur 200 runs, EVM Shanghai. Fournir également les arguments des constructeurs issus du manifeste et du script. La vérification publique des sources reste à exécuter.

## Activer l’application publique de test

Définir `FUSE_MODE=testnet` et `DEPLOYMENT_FILE=data/deployment-<timestamp>.json`, conserver les paramètres du modèle, puis redémarrer le serveur. Créer une nouvelle session dans l’interface.

Les clés de test restent sur l’ordinateur qui lance le serveur. Le bouton de portefeuille est une lecture d’adresse, pas une délégation de signature. Le serveur local n’est pas un service public multi-utilisateur.

Exécuter un paiement normal, puis une facture supérieure au plafond. Attendre **les callbacks réellement livrés par Reactive** : aucun bouton de simulation n’est disponible en mode public. Vérifier le statut des deux coffres et les reçus sur les explorateurs avant d’annoncer une révocation globale.

L’état des sessions est lu directement sur les coffres. Le journal public récupère les événements par lots de 1 000 blocs ; au redémarrage, son historique peut mettre plusieurs rafraîchissements à se reconstituer. Une réorganisation réseau et une politique de finalité explicite restent à traiter avant tout usage de production.

## Exploitation en cas d’incident

- Vérifier les soldes natifs et la dette du coordinateur et des coffres auprès du système/proxy officiel. Les contrats reçoivent des fonds natifs et exposent `coverDebt()`.
- `reannounce(incidentId)` sur le coffre source republie un incident connu. Si le coordinateur l’a déjà traité, sa déduplication évite une nouvelle émission de callbacks.
- Pour un incident déjà traité, le propriétaire du coordinateur peut appeler `retryRevocation(incidentId, destinationIndex)` : trois relances maximum par destination, avec 30 secondes entre les demandes. Les indices suivent l’ordre Base puis Unichain.
- Le propriétaire peut utiliser l’arrêt manuel des sessions. Une réussite sur un seul réseau n’est pas une réussite globale ; vérifier les deux états.
- Une création de session partiellement réussie reste enregistrée. Rétablir le réseau indisponible puis créer un nouveau mandat afin de fermer les sessions existantes avant remplacement.

## Preuves publiques à réunir

Conserver le manifeste, les adresses, la transaction normale, l’incident source, l’exécution du coordinateur, les deux callbacks, le refus suivant la révocation et un export du journal. Mesurer séparément les délais publics ; les mesures Ganache du dossier livré ne permettent pas de les prédire.
