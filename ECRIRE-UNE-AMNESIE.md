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

Les rôles sont tirés au sort. Sans `genre` sur le personnage, évite tout ce qui s'accorde avec le joueur : écris « tu arrivais » plutôt que « tu es arrivé », et « Dominique te faisait confiance » plutôt que « Dominique t'a trahi ». Donne aux personnages des prénoms mixtes, et n'utilise ni « il » ni « elle » pour eux. Le vérificateur signale les accords douteux, sans les trouver tous.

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
- **Choisis des mots qu'on remarque.** Les joueurs doivent repérer le mot à l'oreille pour penser à l'essayer. « Nuit », « clé » ou « soupe » passent inaperçus : préfère un mot concret, facile à placer mais un peu inattendu, comme « lanterne ». Évite les mots que l'on confond à l'oreille, comme « thym » et « teint ».
- Donne à chaque souvenir au moins un mot qui attire l'oreille, mais pas seulement cela : si tous les mots sonnaient bizarre, il suffirait de noter les mots étranges.
- Les mots ordinaires écartés vont bien dans `themes` : ils répondent « C'est proche ».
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

- `impression` s'affiche quand un mot juste vient de cette personne, ou quand les deux joueurs s'allient. Elle ne dit pas quel est le lien.
- `phrase` s'ajoute à la fiche, une fois le nom retrouvé.
- `scene` est la moitié reçue lors du face-à-face.
- Un lien avec un personnage non joué est ignoré.

## La fiche qui se remplit

Au départ, la fiche montre une silhouette et deux lignes vides. Chaque souvenir y écrit un trait, qui se précise à chaque cran. Un trait incertain porte un « ? ».

- `"genre": "f"` ou `"m"` sur un personnage choisit la silhouette, visible par son joueur seulement. Les textes qui lui sont adressés peuvent alors s'accorder. Mets aussi `genre` sur `mort` et `absents` : il n'est jamais montré, mais le vérificateur s'en sert pour garantir au moins trois noms de chaque genre dans la liste, à tout effectif.
- `"fiche": ["Souvent dehors la nuit", "Montre des choses aux autres", "Guide de montagne"]` dans un souvenir d'identité : un trait par cran, sans jamais le nom.
- `"trait"` sur chaque mot trompeur et chaque image de `sabotage` : `{ "mot": "fusée", "image": "…", "trait": "Aime les grandes fêtes" }`.

Tout est facultatif, mais dès qu'un souvenir a une `fiche`, tous les autres et toutes les fausses images doivent écrire sur la fiche. Sinon, un manque trahirait lesquelles sont fausses.

## Se tromper de nom

`"nomLibre": true`, en haut du fichier, change la réponse de l'app : elle accepte tout nom choisi, juste ou non, et répond toujours « C'est noté. » Le joueur peut changer d'avis trois fois, toutes les 10 minutes, jusqu'à sa première accusation. Le dénouement dit qui s'est trompé.

- Seuls le nom et la vie affichés (`bio`) dépendent du nom choisi. Le secret, les traits, les liens, les missions et les souvenirs viennent du vrai personnage. Les contradictions sont les seuls indices d'une erreur.
- Il faut une `bio` sur `mort` et sur chaque absent, et `"bioHorsListe"` en haut du fichier. Écris toutes les bios sur le même ton, sans accord de genre, et sans rien qui sente la mort ou l'absence.
- Aucun texte adressé à un personnage ne dit son propre prénom ni son nom : le vérificateur le refuse. Fais plutôt décrire chacun par les autres, avec son nom et son tic : « Alex, qui {tic:alex}, attendait sa lettre. »
- Une lettre du corbeau arrive à tous ceux qui portent le nom visé. Si personne ne le porte, elle attend le premier qui le prendra.
- `"epicene": true` sur un personnage, le mort ou un absent compte son nom dans les deux genres. Il n'est jamais envoyé aux téléphones.

Sans `nomLibre`, l'app dit au joueur si son nom est juste.

## Un personnage hors liste

Son nom n'est pas sur la liste des invités : le lire ailleurs le démasquerait. Dans les liens, la fiche des autres dit donc « Quelqu'un » à la place de son nom, et de même pour un absent qui n'est pas sur la liste. Ne l'écris pas non plus dans les textes : le vérificateur le signale.

## Se dévoiler

Rien à écrire dans l'histoire. Trois fois dans la partie, l'organisateur peut ouvrir un tour où chacun annonce à la table qui il est : à la moitié des cartes au dossier commun, aux trois quarts, puis quand elles y sont toutes ou dès la première accusation. L'annonce peut être fausse, et l'app ne la commente pas. Au dénouement, on lit pour chaque joueur le nom annoncé, le nom adopté et le vrai.

## Les trouvailles

Facultatif. Un souvenir d'identité peut cacher un objet, trouvé au premier mot qui le touche, mot trompeur compris. Chacun doit pouvoir douter de soi.

```json
"trouvaille": {
  "objet": "Une corde de guitare enroulée.",
  "idee": "On peut étrangler quelqu'un avec ça.",
  "doute": "Tu joues de la guitare. Mais pourquoi dans ta poche, cette nuit ?",
  "verite": { "besoin": ["PIOLET"], "texte": "C'est ta corde de rechange." }
}
```

- `idee` se lit dès la découverte et accuse plutôt le joueur.
- `doute` s'ajoute quand il retrouve son nom. Sans lui : « Rien dans ta vie n'explique cet objet. Rien ne t'innocente non plus. »
- `verite` est facultative : il faut son nom et les cartes de `besoin`. Elle est commune à toutes les vérités tirées, donc elle n'innocente ni n'accuse personne.
- `"proprietaire": { "id": "sacha", "texte": "C'est ton médiator…" }` est facultatif : l'objet appartient à quelqu'un d'autre. Si on le montre à ce joueur, il lit `texte` en privé, même s'il ignore encore son nom. Celui qui montre lit toujours « Objet montré. » Mets une marque dans le nom de l'objet, comme une initiale.
- Plusieurs personnages peuvent avoir le même objet.

## Les coups du coupable

Facultatif. Une fois son nom retrouvé et son souvenir `coupable` lu, le coupable peut brouiller les pistes : un coup toutes les 10 minutes, jamais deux fois de suite sur la même personne. Ses moyens suivent le nombre de cartes versées au dossier commun.

| Stade | Coup | Quand la cible le voit |
| --- | --- | --- |
| Tout de suite | Souffler une fausse image | Au prochain vrai mot qui ne la touche pas |
| Moitié des cartes | Glisser un objet dans une poche | Au prochain mot utile, carte, nom ou face-à-face |
| Trois quarts des cartes | Écrire « Demandez à… » sur une carte | Tout de suite, pour tous ceux qui ont la carte |

```json
"sabotage": {
  "images": [ { "image": "Une dispute derrière une porte.", "trait": "S'emporte facilement" } ],
  "objets": [ { "objet": "Un bouton de manche arraché.", "idee": "Il y a eu une lutte." } ]
}
```

- Chaque image et chaque objet sert une seule fois. Prévois-en quatre à six de chaque.
- Pour qu'un coup ne se repère pas, l'histoire doit contenir au moins trois trouvailles sans `doute` ni `verite`, et trois mots trompeurs.
- Une carte de `indices` peut avoir `"marge": "lou"` : elle affiche « Demandez à Lou… » toute seule aux trois quarts des cartes. Seuls un personnage indispensable, le mort ou le premier absent sont possibles.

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

Un fichier `.scelle` peut aussi être livré avec le jeu, dans `scenarios/` : le serveur visé l'ouvre au démarrage, et l'histoire apparaît dans la liste. Garde le même titre d'une version à l'autre : la plus récente remplace l'ancienne, même installée à la main.
