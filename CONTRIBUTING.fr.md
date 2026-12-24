# Contribuer

[English](CONTRIBUTING.md) · Français

Merci de vouloir améliorer le projet. Voici ce qu'il faut savoir pour qu'une modification soit acceptée sans aller-retour.

## Avant de commencer

Pour une correction simple (une coquille, un bug avec le test qui le montre), proposez directement votre modification. Pour une nouvelle fonction, ou tout ce qui touche au chiffrement, au format du lien ou au protocole entre le navigateur et le Worker, ouvrez d'abord une issue : on en discute avant que vous y passiez du temps.

Les issues et les propositions sont bienvenues en français comme en anglais.

Ne signalez jamais une faille de sécurité dans une issue publique. La marche à suivre est dans [SECURITY.fr.md](SECURITY.fr.md).

## Préparer votre poste

Il faut Node 22.18 ou plus récent (`.nvmrc` donne la version de la CI), et pnpm par Corepack (`corepack enable`). Depuis sa version 25, Node ne fournit plus Corepack : installez-le d'abord avec `npm install -g corepack`.

```bash
pnpm install
cp .dev.vars.example .dev.vars
pnpm dev
```

Le site tourne sur <http://localhost:8787> et se reconstruit à chaque modification.

## Ce qui est vérifié

`pnpm check` doit passer avant toute proposition : il lance les types, le linter (oxlint, avec les règles de SonarQube pour JavaScript, sécurité comprise), les tests sous Node, les tests du Worker dans le runtime de Cloudflare et la construction, comme la CI. La CI lance aussi `pnpm e2e`, qui joue le parcours d'un secret dans Google Chrome : lancez-le si vous touchez à l'interface. Chaque bug corrigé arrive avec le test qui l'aurait attrapé. Une exception au linter tient sur une ligne, nomme sa règle et dit pourquoi après deux tirets.

`test/worker/model.test.ts` tire au hasard des suites d'actions, les joue sur le Worker (ouvrir à plusieurs, répondre, reprendre, en pleine panne ou à l'instant de l'échéance) et compare chaque réponse à un modèle du service, écrit dans `test/worker/model/`. `pnpm check` rejoue toujours les mêmes ; un échec affiche sa graine, et la suite la plus courte qui le produit. Pour en essayer beaucoup d'autres, ou rejouer une seule graine avec `DRAWS=1` :

```bash
SEED=5000 DRAWS=2000 pnpm vitest run --config vitest.worker.config.ts test/worker/model.test.ts
```

Si vous changez ce que répond le Worker, changez aussi le modèle.

## Règles du code

Chaque bibliothèque livrée au navigateur est du code qui voit les secrets en clair : n'en ajoutez pas sans une raison solide, à discuter dans l'issue. Les dépendances livrées sont épinglées à une version exacte, et Dependabot propose leurs mises à jour une fois par mois.

Le format du lien (`v1`) ne change pas en place : un lien déjà envoyé doit pouvoir s'ouvrir jusqu'à son expiration. Un nouveau format devient `v2`, et la lecture de `v1` reste possible pendant les 7 jours où d'anciens liens peuvent encore servir. L'API ne change pas en place non plus : une page ouverte avant une mise à jour continue d'appeler les anciennes adresses. Gardez-les aussi longtemps.

`test/node/architecture.test.ts` fait respecter les frontières du code. S'il refuse un de vos imports, c'est que le code est au mauvais endroit : le README explique où va quoi.

La politique de sécurité du contenu (CSP) interdit le HTML inséré par chaîne et les styles en ligne : pas de `dangerouslySetInnerHTML`, pas de `setAttribute("style", …)`. Les propriétés `style` de React restent possibles, sauf dans une page qui se lit sans JavaScript : là, elles finiraient dans le HTML.

Tout ce qui définit l'application (nom, langues, durées, limites, réglages) vient de `src/project/config/index.ts`, jamais d'une valeur écrite en dur ailleurs.

Les commentaires du code et les noms des tests sont en français pour l'instant. Les scripts parlent la langue du système : chaque message passe par `say(fr, en)` de `scripts/language.mjs`, dans les deux langues.

## L'interface

L'interface existe en français et en anglais. Chaque feature range ses textes dans `messages/fr.ts` et `messages/en.ts` : un texte ajouté ou modifié dans une langue l'est aussi dans l'autre, dans la même modification. Le design system ne porte aucun texte, chaque écran lui passe les siens. L'accueil se lit aussi sans JavaScript (`src/client/features/landing/components/PlainHome.tsx`) : un texte ajouté à l'un l'est à l'autre, et un test le vérifie.

Les textes s'adressent à quelqu'un qui n'a jamais vu le code : des phrases courtes, des mots de tous les jours, aucun terme technique comme « fragment » ou « jeton ». En français, mettez une espace insécable (`\u00a0`) avant « : ; ! ? » et entre un nombre et son unité ; en anglais, entre un nombre et son unité. Un titre qui change sur place (les étapes de l'écran d'ouverture) tient en deux lignes sur un ordinateur, dans les deux langues.

Pour corriger la comparaison avec d'autres services, changez la réponse dans `src/project/comparison.ts`, dans les deux langues, avec l'adresse où vous l'avez lue. « Non trouvé » veut dire cherché sans résultat, et les questions où ce service perd y restent.

Chaque composant gère tous ses états : chargement, désactivé, erreur, focus visible au clavier, et mouvement réduit (`prefers-reduced-motion`). Une animation d'interaction dure moins de 300 ms ; ce qui disparaît s'efface entièrement, sans coupure.

Avant de proposer un changement visible, essayez-le dans le navigateur, dans les deux langues, en thème clair et en thème sombre, sur un écran de téléphone et sur un écran d'ordinateur.

## Proposer la modification

Une proposition traite un seul sujet. Les messages de commit, en français ou en anglais, disent ce que fait le commit (« Corrige… », « Ajoute… »). Dans la description, dites ce qui change pour la personne qui utilise le service et comment vous l'avez vérifié.

En contribuant, vous acceptez que votre contribution soit publiée sous la licence MIT du projet.
