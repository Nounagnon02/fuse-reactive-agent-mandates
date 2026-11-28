# Dépendances
SDK : https://github.com/Reactive-Network/reactive-lib-omni
Commit : 3ade0dcf1d27e67e5783ef807e73a1b9e0c0cce8
Sources consultées : https://dev.reactive.network/reactive-contracts et https://dev.reactive.network/callback-contracts
OpenZeppelin Contracts 5.0.2 retenu pour la compatibilité Shanghai du banc local. Les versions npm exactes sont dans package-lock.json.
Le SDK conserve ses sources et en-têtes d’origine. La bibliothèque legacy reactive-lib n’est pas utilisée.

Modèle local : onnx-community/Qwen2.5-0.5B-Instruct, quantification q4, Transformers.js 4.3.2, CPU. Le cache téléchargé n’est pas redistribué dans l’archive. La sélection du modèle porte sur des références de valeurs extraites du document ; la sortie brute est conservée.

Runtime testé : Node.js 24.16.0, Solidity 0.8.38, EVM Shanghai. Le fichier package-lock.json fixe l’arbre npm. Le formatage Solidity utilise prettier-plugin-solidity.
