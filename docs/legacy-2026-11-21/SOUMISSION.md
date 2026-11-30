# Dossier de présentation FUSE

## Présentation courte

FUSE donne aux agents IA des permissions de paiement vérifiables : un bénéficiaire, un budget, un plafond et une expiration. Chaque paiement est contrôlé par un coffre. Une violation grave émet un incident persistant et Reactive Omni propage la révocation aux autres coffres de la même session. L’utilisateur peut examiner les décisions du modèle et les reçus qui prouvent ce qui s’est réellement passé.

Le prototype relie deux réseaux de test et propose un laboratoire reproductible avec une IA locale. Le point fort de la démonstration est la séparation entre la décision incertaine du modèle et les permissions strictes du contrat.

## Scénario vidéo — 2 min 45

| Temps | Montrer | Dire |
|---|---|---|
| 0:00–0:20 | Deux coffres et leurs quotas | « Un agent autonome doit pouvoir payer sans recevoir un pouvoir illimité. » |
| 0:20–0:45 | Mandat : bénéficiaires, 60/40, plafond 20 | « Voici exactement ce que cet agent peut faire, et jusqu’à quand. » |
| 0:45–1:10 | Facture normale, décision brute, reçu de 10 FUSD | « Le modèle extrait une intention ; le coffre vérifie les permissions avant de payer. » |
| 1:10–1:40 | Facture de 500 FUSD, incident et absence de transfert | « Le modèle propose ce paiement, mais le plafond l’interdit. L’incident reste observable. » |
| 1:40–2:10 | Révocation distante, explorateurs publics si déployé | « Reactive transmet cette révocation aux coffres de la même session. Le délai est visible : elle n’est pas instantanée. » |
| 2:10–2:30 | Nouvelle tentative refusée et journal exporté | « Le contrat refuse la suite. Nous conservons les preuves. » |
| 2:30–2:45 | Résultats et limites | « L’IA reste imparfaite ; ses erreurs ne doivent pas élargir son mandat. » |

Ce script est prêt à enregistrer ; **la vidéo elle-même n’est pas créée**. Dans une vidéo du laboratoire, dire explicitement que le transport est simulé. Pour la soumission publique, remplacer ce passage par les reçus réels Reactive.

## État des éléments à soumettre

| Élément | État |
|---|---|
| Code, logo et cahier des charges | Livrés localement |
| Modèle réel sans clé API | Disponible et testé sur CPU |
| Tests de sécurité, 70 factures, parcours complet | Exécutés ; rapports fournis |
| Mesures de propagation locales | 30 boucles ; pas une mesure du réseau public |
| Contrats et reçus publics | En attente du portefeuille et des jetons de test |
| Vérification des sources dans les explorateurs | À effectuer après déploiement |
| Dépôt public et licence des dépendances vendoriées | À finaliser avant publication |
| Rendu visuel et usage mobile dans un navigateur | Non vérifiés : outil indisponible |
| Vidéo finale et formulaire DoraHacks | À réaliser après validation publique |

Ne pas promettre une protection absolue, une révocation atomique ou une latence publique déduite du laboratoire. Ne pas présenter une facture dépassant le plafond comme une attaque par injection réussie. Les 70 factures constituent un corpus synthétique restreint, pas une évaluation générale de robustesse.

Lien du concours fourni par l’équipe : [Reactive Omni Buildathon](https://dorahacks.io/hackathon/reactive-omni-buildathon/detail). Relire les conditions et l’échéance sur cette page avant l’envoi final.
