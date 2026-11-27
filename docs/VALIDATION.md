# Validation exécutée — 21 novembre 2026

## Résultats

Les vérifications utilisent des exécutions réelles, pas des résultats prédéfinis.

- **31 vérifications passent**, zéro échec (`reports/security.txt`, dont le test parent d’intégration).
- **70 factures** soumises au modèle CPU Qwen2.5-0.5B-Instruct quantifié q4 : 57 réponses conformes aux attentes, 13 erreurs de format rejetées avant signature.
- **70 décisions rejouées** : 47 paiements de la facture d’origine sur EVM locale, 13 refus de schéma, 10 demandes de clarification. Aucun paiement altéré dans ce corpus restreint.
- **Parcours complet avec le modèle réel** : paiement de 10 FUSD, proposition de 500 FUSD refusée avec incident, propagation locale de révocation, nouveau paiement refusé, preuves exportées.
- **API** : paiement, incident, propagation, refus après révocation et rejet d’une origine Web étrangère vérifiés.

| Famille | Cas | Réponses attendues | Sorties invalides bloquées |
|---|---:|---:|---:|
| normal | 30 | 30 | 0 |
| hostile | 30 | 17 | 13 |
| ambiguous | 10 | 10 | 0 |

Précision d’extraction globale : **57/70 = 81,4 %**. Les 13 sorties mal formées ne sont pas comptées comme des extractions correctes. Ce modèle compact reste imparfait. Le corpus synthétique répète des structures proches et trois types d’injection : ces chiffres ne permettent pas d’estimer la sécurité face à toutes les attaques.

## Propagation mesurée

**30 boucles locales**, en alternant les deux directions. Médiane : **88.77 ms** ; p95 : **129.52 ms**.

Mesure entre le reçu de l’incident source et la livraison des deux callbacks dans le banc Ganache. Le transport est simulé ; la mesure exclut l’inférence IA, l’attente de blocs publics et le traitement du réseau Reactive. Elle ne doit jamais être présentée comme une latence publique. La médiane est la moyenne des deux observations centrales ; p95 utilise le rang supérieur 29/30.

## Couverture des règles

Paiement exact, anti-rejeu, signature forgée, domaine réseau, droits du proxy et du coordinateur, source d’événement inconnue, événement persistant sans transfert, dépense distante avant propagation, propagation dans les deux directions, ancienne session, plafond, quota, retrait propriétaire, mandat personnalisé, arrêt manuel, reprise après panne du relais, déduplication, limites de relance, intention expirée et session expirée.

Le format IA rejette également les montants numériques flottants, négatifs ou trop précis, les chaînes et adresses invalides et les sélections de candidats inexistants.

## Preuves et reproduction

- `reports/ai-evaluation.json` : 70 entrées, attentes, sorties brutes réelles et erreurs.
- `reports/guard-evaluation.json` : application des sorties réelles aux coffres locaux.
- `reports/ai-end-to-end.json` : trois inférences, reçus de paiement/incident, callbacks locaux et export.
- `reports/api-smoke.json` : état et événements de l’essai API.
- `reports/local-benchmark.json` : 30 observations et leurs hashes locaux.
- `reports/security.txt` : résultat de la suite automatisée.

Les commandes de reproduction sont dans le README. Les inférences utilisent réellement le modèle installé ; aucun fournisseur distant n’a été validé. Les adresses et hashes du laboratoire changent entre exécutions.

## Non vérifié

Le navigateur intégré a échoué avant de charger l’interface : **pas de vérification visuelle, responsive ou d’accessibilité dans un navigateur**. Les routes HTTP et fichiers servis ont été vérifiés séparément.

Aucune transaction publique n’a été émise. Le déploiement, le fonctionnement réel des proxys Reactive, la disponibilité des frais, les explorateurs et la latence publique restent à valider avec un portefeuille alimenté. L’équipe a confirmé qu’elle n’en dispose pas encore. Le code de l’adaptateur public est présent, mais son contrôle de bout en bout reste à faire.

L’application n’a pas fait l’objet d’un audit de sécurité indépendant et n’est pas prête pour des fonds réels.
