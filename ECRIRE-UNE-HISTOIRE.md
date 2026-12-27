# Écrire une histoire

Une histoire est un dossier. Le plus simple est de copier `scenarios/belvedere` et de remplacer les textes.

```
mon-histoire/
  scenario.json
  couverture.svg          facultatif (svg, webp, png ou jpg)
  portraits/<id>.svg      facultatif ; sans image, l'initiale s'affiche
```

Le nom du dossier n'utilise que des minuscules sans accent, des chiffres et des tirets.

Vérifie ton fichier à tout moment : `npm run verifier -- chemin/mon-histoire`. L'outil dit en français ce qui manque.

## Général

| Champ | Rôle |
|---|---|
| `titre`, `intro` | Lus par tous avant de rejoindre. Pas de spoiler ici. |
| `question` | Titre de l'écran d'accusation : « Qui a tué Armand ? » |
| `consigne` | Dernier écran de la découverte |
| `depot` | Titre de ce que laisse un joueur absent : « Laissé à la réception » |
| `coupables` | Liste d'un ou plusieurs personnages, tous indispensables. Pour un coupable qui change, voir « Plusieurs vérités » |
| `missionCoupable` | Facultatif. Mission en plus, une fois que le coupable sait |
| `questions` | Les questions du carnet |
| `denouement` | Les paragraphes de la solution |

## Personnages

Ceux marqués `"indispensable": true` sont toujours joués : leur nombre est le minimum de joueurs. Les autres s'ajoutent dans l'ordre du fichier. Le format de base est de 10 personnages ; il en faut 12 pour jouer à 12. L'enquête doit pouvoir se résoudre avec les seuls indispensables.

| Champ | Rôle |
|---|---|
| `id`, `nom`, `metier` | L'`id` sert dans les relations et pour le nom du portrait |
| `bio`, `jeu`, `montrer` | Qui il est, comment le jouer, ce que les autres doivent remarquer |
| `secret`, `nuit` | Son secret et son trou de mémoire |
| `relations` | Ce qu'il sait des autres, par `id`. Masqué si l'autre n'est pas joué |
| `mot` | Son mot à placer |
| `cercle`, `motDePasse` | Son groupe secret et son mot de passe, différent pour chacun |
| `missions` | Tromperies et défis |
| `souvenirs` | Reviennent quand il connaît tous les indices de `besoin` |
| `relais` | Ce qu'il laisse s'il s'absente, lisible par qui connaît les indices de `besoin` |

**Quand le coupable l'apprend-il ?** C'est l'histoire qui décide. Son souvenir porte `"coupable": true`. Avec `"besoin": ["VERGLAS", "SONATE"]`, il le découvre en cours de partie. Avec `"besoin": []`, il le sait dès le début.

## Plusieurs vérités

Une histoire peut avoir plusieurs coupables possibles. Le jeu en tire une version au hasard à la création de la partie, sans le dire à personne. Un groupe peut donc rejouer la même histoire.

`coupables` et `denouement` s'écrivent alors dans chaque version, et plus en haut du fichier :

```json
"versions": [
  {
    "id": "medecin",
    "coupables": ["basile"],
    "denouement": ["Basile a…"],
    "indices": { "SONATE": { "titre": "Le métronome", "texte": "…" } },
    "personnages": { "basile": { "souvenirs": [ … ], "relais": { … } } }
  },
  { "id": "niece", … }
]
```

Une version ne donne que ce qui change. Le reste vient de la partie commune.

- **Peuvent changer** : le texte des indices, les souvenirs, les relais, les coupables et la fin.
- **Restent communs** : tout ce qui se voit au lancement ou sur les cartes, comme les fiches, les secrets, les relations, les missions et les mots des cartes. Le vérificateur refuse le reste.
- La fiche d'un suspect doit être vraie, qu'il soit coupable ou non. Un innocent a besoin d'un souvenir qui l'explique.
- Donne à un même personnage autant de souvenirs dans chaque version, avec les mêmes `besoin`. Sinon, le moment où ils reviennent trahit la version.
- Un souvenir avec `"besoin": []` s'affiche dès le lancement : mieux vaut l'éviter ici.
- Le tirage peut retomber deux fois de suite sur la même version. À partir de trois versions, rejouer devient bien plus intéressant.

## Indices et cercles

- `indices` : `mot` (imprimé sur la carte cachée), `titre`, `texte`. Si la table est bloquée, l'organisateur les révèle dans l'ordre du fichier.
- `cercles` : `titre`, `signe` (le geste) et `secret`, lu quand deux membres se reconnaissent.

## Équilibrer pour 10 joueurs

L'histoire d'exemple sert de repère :

- 5 personnages indispensables et 5 facultatifs, pour jouer aussi à moins de 10 ;
- 8 indices, dont 2 fausses pistes ;
- 2 cercles de 5, chacun avec au moins 2 indispensables ;
- un nombre pair de joueurs, pour que chacun puisse avoir un allié ;
- 3 à 6 relations par personnage, dont plusieurs avec des indispensables.
