# Murder party

Une enquête jouée en vrai, chacun avec son téléphone. Le téléphone garde le personnage, les missions, les indices et le carnet de chaque joueur.

Node 20 ou plus, aucune dépendance à installer.

```sh
npm start        # http://127.0.0.1:3000
npm test
npm run verifier -- scenarios/belvedere
```

## Jouer

1. L'organisateur crée la partie, imprime les cartes et les cache. Sans imprimante, il choisit « Sans cartes » dans « Indices » avant de lancer : l'app confie alors chaque carte à un joueur, au rythme choisi. Une carte gardée secrète finit par arriver aussi chez quelqu'un d'autre. « Organiser » permet d'en donner une tout de suite, ou de mettre la distribution en pause. Elle s'arrête seule quand aucun téléphone n'est connecté.
2. Les autres ouvrent le lien et entrent leur prénom. Un guide des règles s'affiche au lancement, ou dès la salle d'attente avec « Comment on joue ». L'organisateur a le sien, « Préparer la soirée ». Les textes sont dans `public/guide.js`.
3. L'organisateur lance. Chacun découvre son personnage, attribué au hasard.
4. Un retardataire peut rejoindre ensuite, tant qu'il reste un personnage libre. En mode amnésie, indique avant de lancer combien de retardataires tu attends : leurs noms sont alors dans la liste des invités dès le début. Au-delà, ouvre une place depuis « Organiser », « Inviter un retardataire ». Un nom peut alors s'ajouter à la liste, et la table le verra.

**Partie d'essai** : cette case, à la création, permet d'ajouter des joueurs fictifs et d'ouvrir leur téléphone dans un autre onglet. Pratique pour tester seul.

## Écrire une histoire

Voir [ECRIRE-UNE-HISTOIRE.md](ECRIRE-UNE-HISTOIRE.md).

Il existe deux modes. Le mode classique est décrit dans [ECRIRE-UNE-HISTOIRE.md](ECRIRE-UNE-HISTOIRE.md). Dans le mode amnésie, personne ne sait qui il est : voir [ECRIRE-UNE-AMNESIE.md](ECRIRE-UNE-AMNESIE.md) et l'exemple `scenarios/refuge`.

**Ce dépôt est public.** Une vraie histoire se place dans `donnees/scenarios/`, qui n'est pas versionné. Sinon, les joueurs peuvent lire la solution ici.

## Ce que chaque téléphone reçoit

Le serveur calcule une vue par joueur (`vue()` dans `serveur/partie.js`). Les secrets des autres, leurs mots et les indices non trouvés n'y sont jamais. Les tests le vérifient à plusieurs moments d'une partie. L'organisateur reçoit seulement les noms, l'état des joueurs et le nombre d'accusations.

## Installer sur un serveur

Il faut Docker, nginx et un nom de domaine qui pointe vers le serveur.

```sh
git clone https://github.com/Hsbtqemy/MurderGame.git && cd MurderGame
cp .env.exemple .env && nano .env          # choisir CLE_ORGA
sudo ss -tlnp | grep 8090                  # ne doit rien afficher, sinon changer PORT_LOCAL
mkdir -p donnees/scenarios && sudo chown -R 1000:1000 donnees
docker compose up -d --build
curl http://127.0.0.1:8090/sante           # {"ok":true}
```

Puis nginx, après avoir mis le bon domaine (et le bon port) dans le fichier :

```sh
sudo cp deploiement/nginx.conf /etc/nginx/sites-available/jeu
sudo nano /etc/nginx/sites-available/jeu
sudo ln -s /etc/nginx/sites-available/jeu /etc/nginx/sites-enabled/jeu
sudo nginx -t && sudo systemctl reload nginx
sudo certbot --nginx -d jeu.example.fr
```

- **Mettre à jour** : `git pull && docker compose up -d --build`. Les parties en cours reprennent.
- **Partie bloquée** : « Organiser », tout en bas, « Urgence ». Tu peux lever les attentes, rendre les souvenirs, montrer toutes les cartes, lancer un tour pour se dévoiler, donner la solution à tous, ou abandonner la partie : elle se ferme alors pour tout le monde, sans rien dévoiler. Chaque geste demande une confirmation.
- **Se dévoiler** (mode amnésie) : « Organiser » signale quand un tour est possible. Tu le lances et le termines, pendant une scène ou un entracte.
- **Jouer en scènes** (mode amnésie) : choisis « En scènes » dans « Déroulé » avant de lancer. Tu termines chaque scène et lances la suivante depuis « Organiser ». Pendant l'entracte, les attentes sont figées, et les lettres du corbeau et les coups du coupable sont bloqués.
- **Installer une histoire scellée** : sur la page d'accueil, « Créer une partie » puis « Installer une histoire ». Il faut le PIN, ou `CLE_ORGA`. L'histoire s'installe sans se montrer. Une fois une partie créée, son texte est en clair dans `donnees/parties/` : n'ouvre pas ces fichiers si tu joues.
- **Clé du serveur** : `donnees/sceau.json` ouvre les histoires scellées. Ne la partage pas, et garde-la avec tes sauvegardes.
- **Ajouter une histoire** : la copier dans `donnees/scenarios/`, puis `docker compose restart`. Une partie garde l'histoire telle qu'elle était à sa création.
- **Sauvegarder** : `sudo tar czf jeu-$(date +%F).tar.gz donnees`. Tout l'état est dans ce dossier.
- **Restaurer** : `docker compose down && sudo tar xzf jeu-DATE.tar.gz && docker compose up -d`, depuis le dossier du jeu.
- **Choisir un PIN** : `sudo docker compose exec jeu node outils/pin.js`. Il remplace `CLE_ORGA` partout, tout de suite. Relancer la commande le change et oublie les téléphones reconnus ; avec `--retirer`, la clé est de nouveau demandée. Après 5 erreurs, un téléphone attend 15 minutes. Après 20 erreurs en un jour, tous téléphones confondus, seuls les téléphones où le PIN a déjà servi peuvent encore l'utiliser. `CLE_ORGA` marche toujours en secours, si elle fait au moins 16 caractères.
- **`CLE_ORGA`** : sans le signe `$`, que Docker interpréterait dans `.env`.
- **Partie d'essai à plus de six onglets** : ajoute `http2` à la ligne `listen 443 ssl` que certbot a écrite, sinon le septième onglet ne charge pas.
- **Organisateur sans téléphone** : ouvrir le lien de la partie et entrer le PIN, ou `CLE_ORGA`, comme code d'accès.
