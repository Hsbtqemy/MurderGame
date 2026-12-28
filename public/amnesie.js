// Écrans propres au mode amnésie. Tout ce qui est commun (carnet, indices, dénouement) reste dans app.js.
export function amnesie({ E, K, choix, choixMort, choixCorbeau, cles, esc, s, nom, face, autres, avis, chk, erreur, journal, dossier, confirmer, hd, heure, retardataire, relire, guideOrganiser, orgaCartes, fin, urgence, P }) {
  const HORS = 'Je ne suis pas sur la liste';
  const entracte = () => !!E().scene && !E().scene.active;
  // Pendant l'entracte, les attentes sont figées à leur valeur de réception.
  const attend = f => { const d = f - (entracte() ? E().recu : Date.now()); return d > 0 ? Math.ceil(d / 60_000) : 0; };
  const options = (l, choisi) => l.map(n => `<option value="${esc(n)}" ${n === choisi ? 'selected' : ''}>${esc(n)}</option>`).join('');
  const personnes = () => autres().map(p => `<option value="${p.id}">${esc(p.nom)}</option>`).join('');
  const mots = m => `<ul class="mots">${m.mots.map(x => `<li>${esc(x)}</li>`).join('')}</ul>`;
  /** Ce que le joueur suppose de quelqu'un : une note du carnet, que l'app ne confirme jamais. */
  const hypothese = i => `<label for="hypo-${i}">C'est peut-être</label><select id="hypo-${i}" data-hypo="${i}" style="margin-bottom:12px"><option value="">Je ne sais pas</option>${options([...E().liste, 'Hors liste'], K().noms[i])}</select>`;

  const WIZ = [
    m => `${silhouette(m.genre)}<h1>Qui es-tu ?</h1><p>${esc(E().reveil)}</p><p>À lire seul.</p>`,
    m => `<h1>Dans ta poche</h1><p>${esc(m.objet)}</p><h3>Ton tic</h3><p>${esc(m.tic)}</p><p>Joue-le sans en parler.</p>`,
    m => `<h1>Une image floue</h1><p>${esc(m.image)}</p>`,
    m => `<h1>Tes trois mots</h1>${mots(m)}<p>Glisse-les dans la conversation, plusieurs fois et dans des phrases différentes. Ils peuvent réveiller quelqu'un.</p>`,
    () => `<h1>Écoute les autres</h1><p>Un mot t'intrigue, ou revient souvent ? Essaie-le, avec le prénom de la personne qui l'a dit. Un souvenir peut remonter, ou un objet au fond de ta poche.</p><p><b>Tout ce que tu trouves n'est pas vrai.</b></p>`,
    () => `<h1>Les invités</h1><p>L'un de ces noms est peut-être le tien.</p><p>${E().liste.map(esc).join('<br>')}</p>`,
    () => `<h1>${esc(E().question)}</h1><p>${E().sansCartes ? "Retrouve ton nom. Des cartes t'arriveront au fil de la soirée : montre-les à tous, ou garde-les pour toi." : 'Retrouve ton nom, puis cherche les cartes cachées et entre leur mot.'}</p><p><b>Tant que l'enquête n'est pas finie, le coupable, c'est peut-être toi.</b></p>`];

  const TETES = {
    f: '<path d="M28 58q-6-40 22-40t22 40q1 9 5 13H23q4-4 5-13z"/><path d="M12 100q2-26 28-28h20q26 2 28 28z"/>',
    m: '<path d="M31 40q0-22 19-22t19 22q0 26-19 28-19-2-19-28z"/><path d="M8 100q2-26 30-30l12 6 12-6q28 4 30 30z"/>' };
  const QUI = { f: 'Une femme', m: 'Un homme' };
  const silhouette = g => `<svg class="ombre" viewBox="0 0 100 100" aria-hidden="true">${TETES[g] ?? '<circle cx="50" cy="42" r="21"/><path d="M12 100q2-28 38-28t38 28z"/>'}</svg>`;
  /** Ce que le joueur sait de lui-même. Un trait incertain porte un « ? », qu'il soit vrai ou faux. */
  const traits = m => m.traits.length ? `<ul class="traits">${m.traits.map(x => `<li${x.texte ? '' : ' class="vide" aria-label="Encore inconnu"'}>${x.texte ? `${esc(x.texte)}${x.sur ? '' : ' ?'}` : ''}</li>`).join('')}</ul>` : '';
  const nommer = m => {
    if (!m.peutNommer) return '<div class="hole">Tu ne sais pas encore qui tu es</div>';
    const n = attend(m.nomApres);
    return `<div class="paper"><h3>Qui es-tu ?</h3>${E().nomLibre ? '<p>Rien ne te dira si tu as raison.</p>' : ''}${n ? `<p>Nouvel essai dans ${n} min</p>` : `<form id="f-nom"><label for="i-monnom">Ton nom</label><select id="i-monnom" data-garde style="margin-bottom:12px"><option value="">Choisis</option>${options(E().liste)}<option value="-">${HORS}</option></select><button>C'est moi</button></form>`}</div>`;
  };
  /** Avec un nom libre, on peut revenir sur son choix sans jamais savoir s'il était juste. */
  const changer = m => {
    if (!E().nomLibre || E().fin) return '';
    const n = attend(m.nomApres), k = m.fiche.changements;
    return `<details id="d-nom"><summary>Changer d'avis sur ton nom</summary>${!k ? '<p>Ton choix est définitif.</p>' : n ? `<p>Possible dans ${n} min</p>` : `<form id="f-nom" class="paper"><p>${k > 1 ? `Encore ${k} changements possibles` : 'Dernier changement possible'}</p><select id="i-monnom" data-garde aria-label="Ton nom" style="margin-bottom:12px"><option value="">Choisis</option>${options(E().liste.filter(x => x !== m.fiche.nom))}${m.fiche.nom === null ? '' : `<option value="-">${HORS}</option>`}</select><button>C'est moi</button></form>`}</details>`;
  };
  const annonce = a => a.nom === null ? 'dit ne pas être sur la liste' : `dit être ${esc(a.nom)}`;
  /** Se dévoiler : un formulaire pendant un tour, puis l'historique des annonces. */
  const devoiler = () => {
    const r = E().tours, l = r.annonces;
    if (E().fin || (!r.active && !l.length)) return '';
    return `${hd('h2', 'devoiler', 'Qui dit être qui', r.active && !r.fait && !r.complet)}${!r.active ? '' : r.fait ? '<div class="hole">Ton annonce est faite</div>' : r.complet ? '<div class="hole">Deux personnes se sont dévoilées. Ce sera ton tour plus tard.</div>' : `<form id="f-devoiler" class="paper"><label for="i-devoiler">Tu dis être</label><select id="i-devoiler" data-garde style="margin-bottom:12px"><option value="">Choisis</option>${options(E().liste)}<option value="-">${HORS}</option></select><button>Me dévoiler</button></form>`}
      ${l.length ? `<ul>${l.slice().reverse().map(a => `<li style="padding:6px 0"><span class="stat">${heure(a.t)}</span><br><b>${nom(a.id)}</b> ${annonce(a)}</li>`).join('')}</ul>` : ''}`;
  };
  const alliance = m => {
    const al = Object.keys(m.allies), possibles = autres().filter(p => !m.allies[p.id]);
    return `${hd('h2', 'pacte', 'Alliance', !al.length && !m.envoyees.length)}
    ${m.offres.map(i => `<div class="paper"><h3>${nom(i)} te propose une alliance</h3><div class="row"><button class="go" style="flex:1" data-yes="${i}">Accepter</button><button class="line" style="flex:1" data-no="${i}">Refuser</button></div></div>`).join('')}
    ${al.map(i => `<div class="pers">${face(i)}<div><h3>${nom(i)}</h3><p>${m.allies[i] === 2 ? 'Trahison secrète' : 'Indices partagés'}</p>${m.impressions[i] ? `<p>${esc(m.impressions[i])}</p>` : ''}</div>${m.allies[i] === 1 ? `<button class="line full" data-bet="${i}">${confirmer('t' + i, 'Trahir en secret', 'Confirmer la trahison')}</button>` : ''}</div>`).join('')}
    ${al.some(i => m.allies[i] === 1) ? '' : m.envoyees.length ? `<div class="row"><p style="flex:1;margin:0">Proposition envoyée à ${m.envoyees.map(nom).join(', ')}</p><button id="a-annuler">Annuler</button></div>` : possibles.length ? `<label for="i-ally">Proposer à</label><div class="row"><select id="i-ally" data-garde style="flex:1 1 150px;width:auto">${possibles.map(p => `<option value="${p.id}">${esc(p.nom)}</option>`).join('')}</select><button class="ice" id="a-send">Proposer</button></div>` : ''}`;
  };
  const tete = (p, i) => {
    const m = p.faces[i.id], demande = p.demandes.includes(i.id), n = attend(p.faceApres);
    if (m !== undefined) return `<div class="full ${m ? 'paper ice-p' : 'hole'}"><h3>Votre face-à-face</h3><p style="margin:0">${m ? esc(m) : 'Rien ne vient.'}</p></div>`;
    if (demande) return `<div class="full paper"><h3>${esc(i.nom)} veut un face-à-face</h3><div class="row"><button class="go" style="flex:1" data-face="${i.id}" ${n ? 'disabled' : ''}>${n ? `Dans ${n} min` : 'Accepter'}</button><button class="line" style="flex:1" data-nonface="${i.id}">Refuser</button></div></div>`;
    if (p.face === i.id) return `<div class="full row"><p style="flex:1">Face-à-face proposé</p><button id="f-annuler">Annuler</button></div>`;
    return `<button class="line full" data-face="${i.id}" ${n ? 'disabled' : ''}>${n ? `Face-à-face dans ${n} min` : p.refus.includes(i.id) ? 'Refusé. Redemander' : 'Face-à-face'}</button>`;
  };

  const corbeau = m => {
    const c = m.corbeau; if (!c) return '';
    const n = attend(c.reste), dernier = c.envoyees.at(-1)?.a;
    return `<h3 style="margin-top:20px">Tu es le corbeau</h3><p>${esc(c.fiche)}</p>
    ${entracte() ? '<div class="hole">Tu pourras écrire à la prochaine scène</div>' : n ? `<div class="hole">Prochain message dans ${n} min</div>` : `<form id="f-corbeau" class="paper"><label for="i-cnom">À qui ?</label><select id="i-cnom" data-garde><option value="">Choisis un nom</option>${options(c.noms.map(x => x.nom).filter(x => x !== dernier))}</select>
    <label for="i-ctexte" style="margin-top:12px">Ton message</label><textarea id="i-ctexte" rows="3" maxlength="140" data-garde></textarea><div class="chips" role="group" aria-label="Messages prêts">${c.phrases.map(x => `<button type="button" data-phrase="${esc(x)}">${esc(x)}</button>`).join('')}</div><button>Envoyer sans signer</button></form>`}
    <ul>${m.missions.map((x, i) => x.corbeau ? chk('miss', i, x.texte, x.fait) : '').join('')}</ul>
    <details id="d-rumeurs"><summary>Les rumeurs</summary>${c.noms.map(x => `<p><b>${esc(x.nom)}</b><br>${esc(x.rumeur)}</p>`).join('')}</details>
    ${c.envoyees.length ? `<details id="d-envoyes"><summary>Tes messages envoyés</summary>${c.envoyees.slice().reverse().map(x => `<p><b>${esc(x.a)}</b><br>${esc(x.texte)}</p>`).join('')}</details>` : ''}`;
  };

  /** Les objets trouvés, puis ceux qu'on nous a montrés. L'objet de départ peut aussi se montrer. */
  const poches = m => `${hd('h2', 'poche', 'Dans tes poches')}
    ${[{ objet: m.objet, i: -1 }, ...m.poche.map((x, i) => ({ ...x, i }))].map(x => `<div class="paper"><h3>${esc(x.objet)}</h3>${x.idee ? `<p>${esc(x.idee)}</p>` : ''}${x.doute ? `<p>${esc(x.doute)}</p>` : ''}${x.verite ? `<p><b>${esc(x.verite)}</b></p>` : ''}
      <div class="row"><select id="i-montre-${x.i}" data-garde aria-label="Montrer à" style="flex:1 1 130px;width:auto"><option value="">Montrer à…</option>${personnes()}</select><button class="line" data-montrer="${x.i}">Montrer</button></div></div>`).join('')}
    ${m.montres.length ? `<h3 style="margin:20px 0 8px">On t'a montré</h3>${m.montres.map(x => `<p><b>${nom(x.de)}</b> : ${esc(x.objet)}${x.texte ? `<br>${esc(x.texte)}` : ''}</p>`).join('')}` : ''}`;
  const sabotage = m => {
    const c = m.sabotage; if (!c) return '';
    const n = attend(c.reste), cibles = autres().filter(p => p.id !== c.derniere).map(p => `<option value="${p.id}">${esc(p.nom)}</option>`).join('');
    const choix = (id, titre, l) => `<select id="${id}" data-garde aria-label="${titre}" style="margin-bottom:8px"><option value="">${titre}</option>${l}</select>`;
    const liste = l => l.map(x => `<option value="${x.n}">${esc(x.texte)}</option>`).join('');
    const coup = (type, titre, corps, bouton) => `<div class="paper"><h3>${titre}</h3>${c.stades[type] ? `${corps}<button class="line" data-coup="${type}">${bouton}</button>` : '<p>Quand le dossier commun sera plus fourni</p>'}</div>`;
    return `<h3 style="margin-top:20px">Brouille les pistes</h3>${entracte() ? '<div class="hole">Tu pourras agir à la prochaine scène</div>' : n ? `<div class="hole">Prochain coup dans ${n} min</div>` :
      coup('image', 'Souffler un faux souvenir', choix('i-c-image', 'Quelle image ?', liste(c.images)) + choix('i-q-image', 'À qui ?', cibles), 'Souffler')
      + coup('objet', 'Glisser un objet dans une poche', choix('i-c-objet', 'Quel objet ?', liste(c.objets)) + choix('i-q-objet', 'À qui ?', cibles), 'Glisser')
      + coup('note', 'Écrire sur une carte', choix('i-c-note', 'Quelle carte ?', c.cartes.map(x => `<option value="${esc(x)}">${esc(m.indices.find(i => i.mot === x).titre)}</option>`).join('')) + choix('i-q-note', 'Demandez à…', options(E().liste)), 'Griffonner')}`;
  };

  const V = {
    moi: () => {
      const m = E().moi, f = m.fiche;
      return `<div class="who">${silhouette(m.genre)}<div><h1 style="font-size:34px">${f ? esc(f.nom ?? 'Hors liste') : 'Qui suis-je ?'}</h1>${QUI[m.genre] ? `<p>${QUI[m.genre]}</p>` : ''}</div></div>${erreur()}${traits(m)}
      ${f ? `${f.surListe ? '' : '<p class="stat">Ton nom n\'est pas sur la liste</p>'}<p>${esc(f.bio)}</p>${changer(m)}` : nommer(m)}
      <div class="paper"><h3>Ton tic</h3><p>${esc(m.tic)}</p></div>
      ${f ? `<details id="d-secret"><summary>Ton secret</summary><div class="paper"><p>${esc(f.secret)}</p></div>${sabotage(m)}${corbeau(m)}</details>` : ''}
      ${poches(m)}
      ${f ? `<h2>Tes liens</h2>${f.liens.map(l => `<div class="pers seul"><h3>${esc(l.avec)}</h3><p>${esc(l.phrase)}</p></div>`).join('')}
      <h2>Cette nuit-là</h2>${m.souvenirs.map(x => `<div class="paper ice-p"><h3>${esc(x.titre)}</h3><p>${esc(x.texte)}</p></div>`).join('')}${E().fin ? '' : '<div class="hole">Il te manque peut-être encore quelque chose</div>'}
      ${hd('h2', 'ruse', 'Tes missions')}<ul>${m.missions.map((x, i) => x.corbeau ? '' : chk('miss', i, x.texte, x.fait)).join('')}</ul>` : ''}
      ${m.lettres.length ? `${hd('h2', 'corbeau', 'Lettres anonymes')}${m.lettres.slice().reverse().map(l => `<div class="paper"><p>${esc(l.texte)}</p></div>`).join('')}` : ''}
      ${alliance(m)}<button class="line" id="w-again" style="width:100%;margin-top:24px">Revoir la présentation</button>${relire()}`;
    },
    mis: () => {
      const m = E().moi, n = attend(m.saisie);
      return `<h1 style="margin:24px 0 16px">Ta mémoire</h1>
      ${hd('h2', 'dire', 'Tes mots à placer')}${mots(m)}
      ${hd('h2', 'entendre', 'Un mot te trouble ?', m.identite.every(x => x.etat === 'sensation'))}${n ? `<p>Ta tête tourne. Reviens dans ${n} min.</p>${erreur()}` : `<form id="f-entendre"><label for="i-entendu">Le mot entendu</label><input type="text" id="i-entendu" data-garde autocomplete="off" autocapitalize="off" maxlength="40"><label for="i-quia" style="margin-top:12px">Dit par</label><div class="row"><select id="i-quia" data-garde style="flex:1 1 150px;width:auto"><option value="">Choisis</option>${personnes()}</select><button class="ice">Entrer</button></div>${erreur()}</form>`}
      <h2>Tes souvenirs</h2><div class="hole">${esc(m.image)}</div>
      ${m.identite.map(x => x.etat === 'net' ? `<div class="paper ice-p"><h3>Souvenir net</h3><p>${esc(x.texte)}</p></div>` : `<div class="hole"><h3>${x.etat === 'trouble' ? 'Encore trouble' : 'Une sensation'}</h3><p style="margin:6px 0 0">${esc(x.texte)}</p></div>`).join('')}
      ${m.peutNommer && !m.fiche ? '<button class="go" data-tab="moi">Je crois savoir qui je suis</button>' : ''}`;
    },
    table: () => {
      const m = E().moi;
      return `<h1 style="margin:24px 0 8px">Autour de la table</h1>${erreur()}${devoiler()}${hd('h2', 'face', 'Face-à-face', !Object.keys(m.faces).length)}
      ${autres().map(p => { const r = m.relais[p.id], h = K().noms[p.id]; return `<div class="pers">${face(p.id)}<div class="row"><div><h3>${esc(p.nom)}</h3><p>${h ? `${esc(h)} ? ` : ''}<span class="stat">${p.etat}</span></p></div><button data-note="who|${p.id}" aria-label="Noter sur ${esc(p.nom)}">Noter</button></div>
      ${m.impressions[p.id] ? `<p class="full">${esc(m.impressions[p.id])}</p>` : ''}
      ${r === undefined ? '' : `<div class="full ${r ? 'paper ice-p' : 'hole'}"><h3>${esc(E().depot)}</h3><p style="margin:0">${r ? esc(r) : 'Il te manque un indice pour comprendre'}</p></div>`}
      ${tete(m, p)}</div>`; }).join('')}
      <h2>Les invités</h2><p>${E().liste.map(esc).join('<br>')}</p>
      <h2>Pause</h2><button class="line" id="b-pause" style="width:100%">Faire une pause</button>
      <h2>Journal de la partie</h2>${journal(E().journal.slice().reverse())}`;
    },
    acc: () => {
      if (E().fin) return fin();
      const m = E().moi, c = choix() ?? m.accuse;
      return `<h1 style="margin:24px 0 8px">${esc(E().question)}</h1>${E().ouvert ? '<p class="stat">Accuse pour lire le dénouement</p>' : ''}
      <div class="pick" role="group" aria-label="Suspects">${autres().map(p => `<button data-acc="${p.id}" aria-pressed="${c === p.id}">${face(p.id)}${esc(p.nom)}</button>`).join('')}</div>${dossier(c)}
      <label for="i-mort">Qui est mort ?</label><select id="i-mort" data-garde style="margin-bottom:12px"><option value="">Je ne sais pas</option>${options(E().liste, choixMort() ?? m.accuseMort)}</select>
      ${E().avecCorbeau ? `<label for="i-corbeau">Qui est le corbeau ?</label><select id="i-corbeau" data-garde style="margin-bottom:12px"><option value="">Je ne sais pas</option>${autres().map(p => `<option value="${p.id}" ${(choixCorbeau() ?? m.accuseCorbeau) === p.id ? 'selected' : ''}>${esc(p.nom)}</option>`).join('')}</select>` : ''}
      <label for="i-why">Ce qui t'a convaincu</label><textarea id="i-why" rows="3">${esc(K().why)}</textarea>${erreur()}
      <button class="go" id="b-seal">${m.accuse ? 'Modifier mon accusation' : 'Sceller mon accusation'}</button>${m.accuse ? `<p style="margin-top:14px">Accusation scellée : <b>${nom(m.accuse)}</b></p>` : ''}`;
    },
    orga: () => {
      const e = E(), o = e.orga;
      return `<h1 style="margin:24px 0 8px">Organisation</h1>${guideOrganiser()}${retardataire()}${erreur()}
      ${e.scene ? `<h2>${e.scene.active ? `Scène ${e.scene.n}` : 'Entracte'}</h2><p class="stat">Depuis ${heure(e.scene.depuis)}</p><button class="go" id="b-scene">${e.scene.active ? 'Terminer la scène' : `Lancer la scène ${e.scene.n + 1}`}</button>` : ''}
      ${e.tours.active ? `<h2>Se dévoiler, tour ${e.tours.n} sur 3</h2><button class="go" id="b-tour">Terminer le tour</button>` : o.tour ? `<h2>Se dévoiler, tour ${o.tour.n} sur 3</h2>${o.tour.possible ? '<p>Choisis un moment calme, avec toute la table.</p><button class="go" id="b-tour">Lancer le tour</button>' : `<p>Possible ${['à la moitié des cartes au dossier commun', 'aux trois quarts des cartes au dossier commun', 'quand toutes les cartes sont au dossier commun, ou dès la première accusation'][o.tour.n - 1]}.</p>`}` : ''}
      <h2>Les joueurs</h2>${o.membres.filter(m => m.joue || m.id !== e.toi.id).map(m => `<div class="pers">${P(m.id) ? face(m.id) : '<span class="face"></span>'}<div><h3>${esc(m.nom)}</h3><p>${m.etat}${m.accuse ? ', a accusé' : ''}${m.enLigne ? '' : ', déconnecté'}</p></div>
        <div class="full row">${m.joue && m.id !== e.toi.id ? `<button style="flex:1" data-abs="${m.id}">${m.pause ? 'De retour' : 'Absent'}</button>` : ''}${m.id === e.toi.id ? '' : e.essai && m.enLigne && m.joue ? `<a class="btn" style="flex:1" href="/p/${e.code}?comme=${m.id}" target="_blank">Son téléphone</a>` : `<button class="line" style="flex:1" data-acces="${m.id}">Nouveau téléphone</button>`}</div>
        ${m.joue ? `<button class="line full" data-aider="${m.id}">${confirmer('a' + m.id, 'Envoyer un souvenir', 'Confirmer l\'envoi')}</button>` : ''}
        ${cles()[m.id] ? `<div class="full paper"><p>Code d'accès, valable 30 min</p><p class="big">${cles()[m.id]}</p></div>` : ''}</div>`).join('')}
      ${orgaCartes()}
      <h2>Table bloquée</h2><button class="ice" id="b-help" style="width:100%" ${o.reste ? '' : 'disabled'}>Révéler un indice à tous</button>
      <h2>Dénouement</h2><p>${s(o.scelles, 'accusation')} scellée${o.scelles > 1 ? 's' : ''} sur ${e.table.length}</p><button class="go" id="b-open" ${e.ouvert || !o.scelles ? 'disabled' : ''}>${e.ouvert ? 'Dénouement ouvert' : confirmer('fin', 'Ouvrir le dénouement', 'Confirmer, plus de retour possible')}</button>
      ${urgence()}
      ${e.moi ? '<p style="margin-top:20px"><button class="line" id="b-back" style="width:100%">Revenir à ma fiche</button></p>' : e.fin ? fin() : ''}`;
    },
  };
  return { V, WIZ, hypothese, annonce };
}
