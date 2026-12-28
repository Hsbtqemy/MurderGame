// Les règles, en quelques écrans. Rien ici ne vient de l'histoire : ce qui est secret, ou réservé à un rôle, n'y figure pas.
const onglets = l => `<dl class="onglets">${l.map(([t, x]) => `<div><dt>${t}</dt><dd>${x}</dd></div>`).join('')}</dl>`;

/** Pour chaque joueur. Se lit dans la salle d'attente, ou au lancement. */
export const guideJoueur = ({ amnesie }) => [
  `<h1>Le but</h1>${amnesie
    ? '<p>Personne ne sait plus qui il est. Retrouve ton nom, puis trouve qui a tué.</p><p><b>C\'est peut-être toi.</b></p>'
    : '<p>Chacun joue un personnage, qui a ses secrets. Trouve qui est coupable.</p><p><b>C\'est peut-être toi, sans le savoir encore.</b></p>'}`,
  `<h1>Tout se joue entre vous</h1><p>Parle aux autres, pose des questions, écoute. Tu as le droit de te taire, et de mentir.</p><p>Ne montre pas ton écran. « Cacher », en haut, le masque.</p>`,
  `<h1>Ton téléphone</h1>${onglets([
    ['Moi', amnesie ? 'Ce que tu sais de toi' : 'Ton personnage et son secret'],
    amnesie ? ['Mémoire', "Les mots à dire, et ceux que tu entends"] : ['Missions', 'Ton mot à placer, ton signe, tes alliances'],
    ['Enquête', 'Tes indices et ton carnet'],
    ['Table', amnesie ? 'Les autres, et les face-à-face' : 'Les autres, et qui joue qui'],
    ['Accuser', 'Ta réponse, à la fin']])}<p>Un « ? » à côté d'un titre explique la règle.</p>`,
  `<h1>Jusqu'à la fin</h1><p>Les indices sont sur des cartes. Quand tu en as une, montre-la à tous, ou garde-la pour toi.</p><p>Quand tu penses savoir, accuse. Tu peux changer d'avis tant que le dénouement n'est pas ouvert.</p>`];

/** Pour l'organisateur : préparer la soirée, puis la mener. sansCartes n'est connu qu'une fois la partie lancée. */
export const guideOrga = ({ amnesie, sansCartes }) => [
  ...(sansCartes ? [] : [`<h1>Prépare les cartes</h1><p><b>Avec une imprimante :</b> ouvre « Cartes à imprimer », découpe, plie, puis cache les cartes dans la maison. Qui en trouve une entre son mot dans l'app et lit l'indice.</p><p>Les mots sont masqués à l'écran : tu peux jouer aussi.</p><p><b>Sans imprimante :</b> avant de lancer, choisis « Sans cartes » dans « Indices ». L'app donne les cartes aux joueurs, une à une.</p>`]),
  `<h1>Fais venir les joueurs</h1><p>Envoie le lien, ou montre le QR code. Chacun entre son prénom sur son propre téléphone.</p><p>${amnesie ? "Des gens arriveront plus tard ? Indique combien dans « Retardataires attendus », avant de lancer." : "Quelqu'un peut arriver plus tard, tant qu'il reste un personnage."}</p>`,
  `<h1>Pendant la partie</h1><p>« Organiser », en haut, sert à mener la soirée. Rien n'y dévoile l'histoire.</p><p><b>Quelqu'un s'en va ?</b> « Absent ». <b>La table cale ?</b> « Révéler un indice à tous ».</p>${amnesie ? '<p><b>« Tour possible » s\'affiche ?</b> Quand la table est réunie, lance le tour : chacun peut dire qui il pense être.</p>' : ''}`,
  `<h1>Pour finir</h1><p>Quand les joueurs ont accusé, ouvre le dénouement. Chacun le lit après avoir accusé.</p><p>Si tout est bloqué, ouvre « Urgence », tout en bas.</p>`];
