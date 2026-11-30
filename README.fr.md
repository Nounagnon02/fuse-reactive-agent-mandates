# FUSE — résumé en français

FUSE donne à un agent IA payeur un **mandat** : bénéficiaires autorisés, plafond par paiement, quota par réseau et expiration.

1. **Avant signature**, un pré-contrôle déterministe compare la proposition du modèle au mandat lu sur chaîne : une facture
   honnête trop élevée ou adressée à un bénéficiaire inconnu est refusée, sans signature ni transaction.
2. **Sur chaîne**, chaque coffre (Base Sepolia, Unichain Sepolia) applique de nouveau les règles. Une intention hors mandat
   signée (clé compromise ou défaut logiciel) est refusée, la session est fermée et un incident persistant est émis.
3. **Entre réseaux**, un contrat Reactive sur Lasna propage la révocation à l'autre coffre ; la fenêtre d'exposition est mesurée.

État, preuves et limites : voir le [README anglais](README.md) et [EXECUTION.md](EXECUTION.md). Les anciens documents
français du prototype sont conservés dans `docs/legacy-2026-11-21/` à titre historique.
