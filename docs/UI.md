# Interface FUSE

L’interface est un client statique en français, sans framework ni étape de compilation. Express sert `public/`. Le point d’entrée est `public/index.html` ; les styles et interactions sont dans `style.css` et `app.js`. Le logo est une copie du PNG proposé pour FUSE. La police web est optionnelle : les polices système prennent le relais si Google Fonts est inaccessible.

## Parcours

1. Ouvrir le serveur local. Le tableau de bord lit `/api/state`, affiche la session et l’état de chaque coffre. Les quotas et montants proviennent des contrats via le serveur. Un rafraîchissement a lieu toutes les quatre secondes hors transaction.
2. Dans « Agent & paiements », charger une facture normale ou hostile. La facture normale utilise le bénéficiaire autorisé de la session. Le bouton d’analyse appelle `/api/invoice`. Un vrai appel au modèle exige sa configuration serveur ; aucune sortie simulée n’est substituée en son absence.
3. Dans « Mettre les règles à l’épreuve », choisir le réseau, le montant et le bénéficiaire. Le test signé appelle `/api/pay`. La case de violation déclenche le mode de test direct du backend. Ce parcours est explicitement distinct d’une décision de l’IA.
4. Utiliser « Relayer » pour livrer les callbacks en attente via le transport local simulé. Les changements d’état sont relus après l’opération.
5. Lire le journal, copier les hashes et exporter le JSON. Les hashes locaux sont copiables, mais ne sont pas reliés à un explorateur public.
6. « Nouvelle session » appelle `/api/reset`. Cette opération est propre au laboratoire et ne doit pas être reprise comme mécanisme d’administration public sans authentification et politique appropriées.

## Contrat de données

`GET /api/state` renvoie `sessionId`, `recipient`, `aiConfigured`, `vaults` et `events`. Chaque coffre expose `name`, `chainId`, `address`, `quota`, `spent`, `balance`, `recipient` (bénéficiaire local) et un booléen `revoked`. Changer le réseau rétablit son bénéficiaire autorisé ; les rafraîchissements périodiques préservent la saisie en cours. Les montants sont des chaînes déjà formatées en FUSD, pas des entiers en unités minimales. Les événements sont chronologiques et portent `time` (format ISO recommandé), `type`, `chain`, `message` et éventuellement `hash`.

Les endpoints POST reçoivent du JSON. Les erreurs doivent utiliser un statut non 2xx et un objet `{ "error": "description" }`. L’interface affiche l’erreur sans l’interpréter comme du HTML. Une panne de lecture remplace les états de protection par « État non vérifié » ; elle ne conserve pas un indicateur de protection active comme preuve actuelle.

## Accessibilité et sécurité du client

- Texte visible sur chaque état ; la couleur n’est jamais le seul indicateur.
- Champs associés à leurs labels, table avec légende et en-têtes, navigation principale identifiée, lien d’évitement et styles de focus.
- Messages d’opération et résultats IA annoncés via des régions de statut.
- Mise en page réactive, tables défilables horizontalement et respect de `prefers-reduced-motion`.
- Données du serveur, de l’agent et des événements insérées via `textContent` ou des nœuds DOM. Aucun `innerHTML`, `eval` ou HTML généré à partir d’une facture.
- Boutons de mutation bloqués pendant une requête ; la sérialisation et l’autorisation doivent aussi rester garanties côté serveur.
- Aucune clé ni configuration secrète dans le client. Les secrets du modèle restent côté serveur.

## Modes réseau et preuves

Le mode est déterminé exclusivement par `state.mode` : `local` ou `testnet`. Aucun environnement public n’est déduit d’un nom de coffre. Un mode non reconnu bloque les actions et n’affiche jamais de coffre actif.

En mode `local`, la bannière signale des blockchains locales et le transport Reactive simulé. Le bouton de relais reste visible. Les hashes sont copiables, sans lien vers un explorateur public. Les noms Base et Unichain désignent les environnements de développement ; l’export ne prouve pas une exécution publique.

En mode `testnet`, la bannière signale les réseaux publics de test, les cartes présentent ce mode et le bouton de relais local est masqué. Les liens d’adresses et de transactions sont construits uniquement pour les chain IDs 84532, 1301 et 5318007, respectivement vers sepolia.basescan.org, sepolia.uniscan.xyz et lasna.reactscan.net. Le format de l’adresse ou du hash est vérifié. Un événement peut porter `chainId` ou `chain` numérique ; un nom exact de réseau ou de coffre connu est aussi reconnu. Les réseaux inconnus ne produisent pas de lien externe.

Avant création de session, `vaults` peut être absent ou vide. L’interface affiche un état vide explicite, désactive les paiements et l’analyse, et propose la création de session. Elle ne prétend pas que les coffres sont prêts. Le retour de création est suivi d’une relecture d’état.

Un coffre n’est actif que si `revoked` vaut exactement `false`, que son réseau est identifié et qu’aucun état d’erreur ou d’indisponibilité n’est fourni. `expired: true` entraîne un état expiré. Une panne de lecture rend les états non vérifiés et bloque les mutations jusqu’au prochain état lisible.

## Connexion de portefeuille en lecture

Le bouton de connexion appelle seulement `eth_requestAccounts` sur le fournisseur navigateur. Il n’envoie aucune transaction, ne demande aucune signature et ne change pas de réseau. L’adresse est conservée uniquement en mémoire dans l’interface et mise à jour via `accountsChanged` et `disconnect`.

Si `state.owner` est fourni, l’interface compare les adresses sans distinction de casse. Elle indique soit que l’adresse correspond au propriétaire déclaré par le serveur, soit qu’elle en diffère. Sans owner, elle indique que le rôle n’est pas vérifié. La connexion ne donne aucun droit supplémentaire et ne prouve pas à elle seule une propriété sur chaîne. Les autorisations effectives restent contrôlées côté serveur et contrats.

## Vérifications réalisées

- Vérification syntaxique de `public/app.js` avec `node --check`, y compris après ajout du mode testnet et du portefeuille en lecture.
- Audit statique du rendu des données et des erreurs API : aucun point d’insertion HTML dynamique.
- Audit statique des labels, focus, structure de table et états inconnus.
- La vérification visuelle dans un navigateur et l’essai des parcours complets doivent être réalisés avec le backend en fonctionnement.
