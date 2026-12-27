# Écrire une histoire d'amnésie

Dans ce mode, personne ne sait qui il est. Le fichier `scenario.json` commence par `"mode": "amnesie"`. L'exemple à copier est `scenarios/refuge`.

Vérifie ton fichier : `npm run verifier -- chemin/mon-histoire`.

## Vue d'ensemble

```json
{
  "mode": "amnesie",
  "titre": "…", "intro": "…", "reveil": "Tu te réveilles. Tu ne sais pas qui tu es.",
  "question": "Qui a tué ?", "depot": "Laissé dans la poche",
  "personnages": [ … ],
  "mort": { "id": "dominique", "nom": "Dominique Vial" },
  "absents": [ { "id": "alix", "nom": "Alix Moreau" } ],
  "tics": [ … ], "objets": [ … ], "themes": { … }, "liens": [ … ],
  "indices": [ … ], "questions": [ … ],
  "coupables": [ … ], "denouement": [ … ]
}
```

`intro` est lue par tous avant de rejoindre. `versions`, `indices`, `questions`, `coupables` et `denouement` s'écrivent comme dans [ECRIRE-UNE-HISTOIRE.md](ECRIRE-UNE-HISTOIRE.md).

## La liste des invités

L'app la compose : les personnages joués, le mort et des absents, par ordre alphabétique. Elle compte **toujours deux noms de plus que de joueurs**.

- Un personnage avec `"horsListe": true` n'y figure pas : sa bonne réponse est « Je ne suis pas sur la liste ». Un absent de plus prend sa place, pour que le compte ne le trahisse pas.
- Il faut donc un absent, plus un par personnage hors liste. Le premier absent est toujours sur la liste.
- Les noms des personnages non joués disparaissent.

## Un personnage

```json
{
  "id": "camille", "nom": "Camille Roche", "indispensable": true,
  "image": "Une porte qui bat, et du froid.",
  "bio": "…", "secret": "…", "missions": ["…", "…"],
  "autresLiens": [ { "avec": "dominique", "phrase": "Dominique te devait de l'argent." } ],
  "identite": [ souvenir, souvenir ],
  "souvenirs": [ { "id": "c1", "titre": "…", "texte": "…", "besoin": ["GIVRE"] } ],
  "relais": { "besoin": ["GIVRE"], "texte": "…" }
}
```

- `image` est lue dès le lancement. `bio`, `secret`, `missions` et les liens s'ouvrent quand le joueur retrouve son nom.
- `autresLiens` relie au mort ou à un absent. Rien ne dit au joueur que cette personne n'est pas à table.
- `souvenirs` est la partie enquête : il faut avoir retrouvé son nom **et** connaître les cartes de `besoin`. C'est là que va le souvenir `"coupable": true`.
- `relais` est facultatif. Il s'affiche sous le prénom du joueur en pause : n'y écris pas de nom de personnage.

## Écrire pour n'importe qui

Les rôles sont tirés au sort. Évite tout ce qui s'accorde avec le joueur : écris « tu arrivais » plutôt que « tu es arrivé », et « Dominique te faisait confiance » plutôt que « Dominique t'a trahi ». Donne aux personnages des prénoms mixtes, et n'utilise ni « il » ni « elle » pour eux. Le vérificateur signale les accords douteux, sans les trouver tous.

## Un souvenir d'identité

Deux par personnage, ni plus ni moins.

```json
{
  "id": "camille-ciel", "theme": "ciel",
  "sensation": "Il y avait quelque chose, là-haut.",
  "crans": ["Vous étiez deux dehors, la tête levée.", "Tu montrais un point du doigt.", "Tu montrais les constellations à Sacha. Tu les connais toutes."],
  "coeur": ["étoile"], "voisins": ["nuage", "soleil", "lune"],
  "trompeurs": [ { "mot": "fusée", "image": "Un feu d'artifice. Les gens criaient." } ]
}
```

- `sensation` se lit au départ, puis `crans` va du plus trouble au net. Un voisin fait gagner un cran, le cœur deux.
- Il faut au moins un mot au cœur et deux voisins, trois de préférence.
- `trompeurs` est facultatif.
- Tous ces mots sont confiés aux joueurs. Réutilise-les d'un personnage à l'autre : environ 4 mots par joueur au total. Un joueur ne reçoit jamais un mot qui touche ses propres souvenirs, donc un mot ne doit pas toucher tout le monde.
- Les identifiants ne sont jamais envoyés aux téléphones.
- Ne nomme dans ces textes que des personnages indispensables, le mort ou le premier absent. Les autres peuvent ne pas être joués.

`themes` donne, pour chaque thème, les mots improvisés qui affichent « C'est proche » : `{ "ciel": ["arc-en-ciel", "horizon"] }`.

## Tics et objets

```json
"tics": [ { "toi": "Tu comptes les gens à voix basse.", "autre": "compte toujours tout" } ],
"objets": [ { "toi": "Une bague trop grande, à ton doigt.", "autre": "une bague trop grande" } ]
```

L'app les tire au sort. Dans tous les textes, `{tic:camille}` et `{objet:camille}` donnent la forme `autre` de ce que Camille a reçu : « Camille {tic:camille}. » s'affiche « Camille compte toujours tout. » Il en faut au moins un par personnage, plus un pour le mort et pour chaque absent cités de cette façon.

## Les liens

```json
"liens": [ { "entre": ["camille", "sacha"],
  "camille": { "impression": "Cette voix te rassure.", "phrase": "Sacha t'a menti pendant des années.", "scene": "…" },
  "sacha":   { "impression": "Cette voix te met en colère.", "phrase": "Camille ne t'a jamais pardonné.", "scene": "…" } } ]
```

- `impression` s'affiche quand un mot juste vient de cette personne.
- `phrase` s'ajoute à la fiche, une fois le nom retrouvé.
- `scene` est la moitié reçue lors du face-à-face.
- Un lien avec un personnage non joué est ignoré.

## Le corbeau

Facultatif. Un joueur tiré au sort, coupable compris, apprend qu'il est le corbeau en retrouvant son nom. Il envoie des messages anonymes à un nom de la liste, un toutes les 10 minutes.

```json
"corbeau": {
  "fiche": "Les lettres anonymes, c'est toi. …",
  "missions": ["Obtiens qu'une personne fasse ce que ton message exige."],
  "phrases": ["Je sais ce que tu as fait."],
  "rumeurs": { "camille": "On dit que…", "dominique": "On dit que…", "alix": "On dit que…" }
}
```

- `phrases` : des messages prêts à envoyer, 140 caractères au plus.
- `rumeurs` : une par nom de la liste, **le mort et tous les absents compris**. Écris-les toutes sur le même ton, au présent, sans rien qui dise qui est mort ou absent, ni qui a tué.
- Un personnage hors liste ne reçoit jamais de lettre et n'a pas besoin de rumeur.
- Dans une partie d'essai, l'organisateur est toujours le corbeau s'il joue.

## Ce qui ne change jamais d'une vérité à l'autre

Avec `versions`, seuls changent `coupables`, `denouement`, le texte des `indices`, et pour un personnage ses `souvenirs` et son `relais`. Tout le reste est commun, dont le mort, les noms, l'identité et les liens.

## Garder l'histoire secrète

Une histoire peut être scellée pour un serveur précis. Le fichier obtenu n'est lisible que par ce serveur, et peut donc circuler.

1. L'organisateur ouvre `/sceau` sur son serveur et copie la clé. Elle n'est pas secrète.
2. L'auteur vérifie l'histoire, puis la scelle : `node outils/sceller.js mon-histoire histoire.scelle CLE`. On peut donner plusieurs clés, par exemple la sienne pour garder une copie relisible (`node outils/sceller.js --nouvelle-cle`).
3. L'organisateur choisit « Installer une histoire » sur la page d'accueil et envoie le fichier. En cas d'erreur, l'app ne montre aucun détail de l'histoire.
