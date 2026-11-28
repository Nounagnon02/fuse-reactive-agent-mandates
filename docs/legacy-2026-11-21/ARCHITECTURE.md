# Architecture et garanties

```mermaid
sequenceDiagram
  participant U as Utilisateur
  participant M as Modèle local
  participant S as Signataire de session
  participant A as Coffre Base
  participant R as Coordinateur Reactive
  participant B as Coffre Unichain
  U->>M: Facture non fiable + valeurs candidates
  M->>S: Sélection structurée
  Note over S: Schéma strict, valeurs exactes du document
  S->>A: Intention EIP-712
  alt Paiement conforme
    A->>U: PaymentExecuted
  else Violation grave authentifiée
    A->>A: Révocation locale, aucun transfert
    A-->>R: SecurityIncident persistant
    Note over A,B: Fenêtre asynchrone : B peut encore payer dans son quota
    R-->>A: Callback authentifié
    R-->>B: Callback authentifié
    B->>B: Révocation de la même session
  end
```

Le diagramme décrit le flux public prévu. Dans le laboratoire, trois EVM exécutent réellement ces contrats, mais `LocalSystem` et `LocalProxy` remplacent le transport Reactive. Ces contrats de test ne sécurisent aucun déploiement public.

## Menaces couvertes

- Une signature inconnue ne peut ni transférer ni révoquer la session.
- Le domaine EIP-712 lie l’intention au réseau et à l’adresse du coffre. La politique et la session sont également signées.
- Un nonce consommé ne peut pas être réutilisé. Les refus authentifiés sans revert le consomment aussi.
- Les délais, quotas et plafonds sont vérifiés par le coffre, indépendamment du modèle.
- Une violation de jeton, bénéficiaire ou plafond révoque la session et conserve un événement.
- Une signature expirée, une session inactive ou une politique incorrecte ne peut pas fabriquer un incident grave.
- Le callback authentifie son proxy et le coordinateur qui l’a demandé. Les incidents et demandes dupliqués sont bornés ou idempotents.
- Un callback tardif ne ferme que son ancienne session ; les identifiants de session ne sont pas réutilisables.

## Frontières restantes

Le propriétaire peut créer des mandats et retirer des fonds ; sa clé est une racine de confiance. Le serveur local conserve cette clé de test et la clé de session en mode public. Le compromis de l’ordinateur propriétaire dépasse la protection de ce prototype.

Le système ne vérifie pas qu’une facture correspond à un service réellement livré. Une erreur de montant restant dans le mandat peut être payée. L’extraction par références évite de corrompre les adresses et les décimales, mais ne prouve ni l’intention de l’utilisateur ni l’innocuité du document.

Le budget est une somme de quotas préalloués. Une révocation distribuée est asynchrone, pas atomique. Les réorganisations, la disponibilité des réseaux, les soldes de frais et les dettes des callbacks peuvent retarder son application.

Le jeton livré est un ERC-20 de démonstration à six décimales. Les jetons à frais de transfert, à rebase ou malveillants ne font pas partie du périmètre validé. Les sessions multiples multi-utilisateur, la gouvernance et la migration des coffres restent hors périmètre.
