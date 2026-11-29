// ── pages/bilan.js — Bilan d'efficacité VigieNid ──────────────
// Confronte les directions de vol signalées et les nids trouvés :
// indice par année, note 0–100 par carré (10 km² par défaut), réglages.
// Les calculs sont dans bilan_calc.js ; les données sont celles déjà
// chargées par le tableau de bord (même rayon que la carte).

const Bilan = (() => {

  const CLE_PARAMS = 'bilan_params';
  let _annee = null;      // année affichée dans la liste des carrés
  let _derniere = null;   // dernière évaluation (pour le bouton « Voir »)
  let _zones = [];        // zones suivies (carrés nommés, enregistrés dans Supabase)
  let _zonesErreur = null;
  let _zonesChargees = false;

  const esc = v => String(v ?? '').replace(/[&<>"']/g,
    c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  function params() {
    let p = {};
    try { p = JSON.parse(localStorage.getItem(CLE_PARAMS) || '{}') || {}; } catch { p = {}; }
    return Object.assign({}, BilanCalc.DEFAUTS, p);
  }

  function _enregistrer(p) {
    try { localStorage.setItem(CLE_PARAMS, JSON.stringify(p)); } catch { /* sans importance */ }
  }

  function _evaluer() {
    const d = Dashboard.getBilanData();
    return BilanCalc.evaluer(d.signals, d.nests, params(), {
      bloques: d.bloques,
      longueurDefaut: d.longueurDefaut,
    });
  }

  function _fmt(v, suffixe = ' %') { return v == null ? '—' : v + suffixe; }

  function _pastille(note) {
    return `<span class="bl-note" style="background:${BilanCalc.couleurNote(note)}">${note == null ? '–' : note}</span>`;
  }

  // ── RENDU ──────────────────────────────────────────────────

  function render() {
    const zone = document.getElementById('bilan-contenu');
    if (!zone) return;
    const ev = _evaluer();
    _derniere = ev;
    const ans = BilanCalc.annees(ev);

    if (!ans.length) {
      zone.innerHTML = `<div class="empty-state"><div class="empty-icon">📊</div>
        <p>Pas encore de signalement ni de nid dans le rayon affiché.</p></div>`;
      return;
    }

    if (_annee == null || !ans.some(a => a.annee === _annee)) _annee = ans[0].annee;
    const sel = document.getElementById('bilan-annee');
    sel.innerHTML = ans.map(a => `<option value="${a.annee}"${a.annee === _annee ? ' selected' : ''}>${a.annee}</option>`).join('');

    const a = ans.find(x => x.annee === _annee);
    const p = ev.params;
    const zs = BilanCalc.zones(ev, { annee: _annee });
    const notees = zs.filter(z => z.note != null);
    const autres = zs.filter(z => z.note == null && (z.justes + z.faux + z.attente + z.nids) > 0);

    zone.innerHTML = `
      <div class="bl-cartes">
        <div class="bl-carte bl-carte--indice">
          <div class="bl-chiffre">${_fmt(a.indice, '')}<small>/100</small></div>
          <div class="bl-libelle">Indice ${a.annee}</div>
        </div>
        <div class="bl-carte">
          <div class="bl-chiffre">${_fmt(a.precision)}</div>
          <div class="bl-libelle">Précision<br><small>${a.justes} signalement${a.justes > 1 ? 's' : ''} juste${a.justes > 1 ? 's' : ''} sur ${a.justes + a.faux}</small></div>
        </div>
        <div class="bl-carte">
          <div class="bl-chiffre">${_fmt(a.detection)}</div>
          <div class="bl-libelle">Détection<br><small>${a.nidsSignales} nid${a.nidsSignales > 1 ? 's' : ''} signalé${a.nidsSignales > 1 ? 's' : ''} sur ${a.nids}</small></div>
        </div>
        <div class="bl-carte">
          <div class="bl-chiffre">${a.zonesNotees}</div>
          <div class="bl-libelle">Carrés notés<br><small>note moyenne ${_fmt(a.noteMoyenne, '')}</small></div>
        </div>
      </div>
      ${a.attente ? `<p class="bl-aide">⏳ ${a.attente} signalement${a.attente > 1 ? 's' : ''} de moins de ${p.delaiJours} jours sans nid trouvé pour l'instant : en attente, ils ne comptent pas encore.</p>` : ''}

      <h3 class="bl-titre">Comparaison des années</h3>
      <div class="bl-tableau-boite">
        <table class="bl-tableau">
          <thead><tr>
            <th>Année</th><th>Indice</th><th>Précision</th><th>Détection</th>
            <th>Signalements</th><th>Nids</th><th>Carrés notés</th>
          </tr></thead>
          <tbody>${ans.map(r => `
            <tr${r.annee === _annee ? ' class="bl-ligne-active"' : ''} data-annee="${r.annee}">
              <td><strong>${r.annee}</strong></td>
              <td>${_pastille(r.indice)}</td>
              <td>${_fmt(r.precision)}</td>
              <td>${_fmt(r.detection)}</td>
              <td>${r.signaux}<small> (${r.justes} ✓ · ${r.faux} ✗${r.attente ? ' · ' + r.attente + ' ⏳' : ''})</small></td>
              <td>${r.nids}<small> (${r.nidsSignales} signalés)</small></td>
              <td>${r.zonesNotees}${r.noteMoyenne != null ? '<small> · moy. ' + r.noteMoyenne + '</small>' : ''}</td>
            </tr>`).join('')}
          </tbody>
        </table>
      </div>

      ${_htmlZonesSuivies(ev, ans)}

      <h3 class="bl-titre">Carrés de ${BilanCalc.libelleTaille(p.surfaceKm2)} notés en ${_annee}
        <button class="vc-btn bl-voir-tout" id="bilan-voir-carte">🗺 Voir sur la carte</button></h3>
      ${notees.length ? notees.map(_ligneZone).join('') :
        `<p class="bl-aide">Aucun carré n'a encore ${p.minSignaux} signalements jugés (justes ou faux).</p>`}
      ${autres.length ? `<details class="bl-autres"><summary>${autres.length} carré${autres.length > 1 ? 's' : ''} sans note (moins de ${p.minSignaux} signalements jugés)</summary>
        ${autres.map(_ligneZone).join('')}</details>` : ''}

      <details class="bl-autres bl-explication"><summary>Comment sont calculés ces chiffres ?</summary>
        <ul>
          <li>Un signalement est <strong>juste</strong> si un nid a été trouvé à moins de ${p.tolDeg}° de sa direction,
              pas plus loin que ${String(p.facteurDist).replace('.', ',')} fois la distance annoncée
              (ou la longueur de trait du pilote), et dans les ${p.delaiJours} jours qui suivent.</li>
          <li>Il est <strong>faux</strong> si aucun nid ne répond et que ce délai est passé ; sinon il est <strong>en attente</strong>.</li>
          <li><strong>Précision</strong> = signalements justes ÷ (justes + faux).
              <strong>Détection</strong> = nids trouvés qui avaient été signalés ÷ nids trouvés.
              <strong>Indice</strong> = moyenne des deux.</li>
          <li>Chaque signalement est rangé dans le carré de ${BilanCalc.libelleTaille(p.surfaceKm2)} où il <em>pointe</em> (point présumé du nid) ;
              un nid dans le carré où il a été trouvé. <strong>Note du carré</strong> : 0 = aucun signalement
              n'a mené à un nid, 100 = tous ont mené à un nid.</li>
          <li>Les carrés forment une grille fixe, la même chaque année. Pour noter une zone précise,
              utilisez sur la carte l'outil <strong>🎯 Noter ici</strong> (tiroir ⚙️ Choix) : le carré se centre là où vous touchez.</li>
          <li>Les sentinelles bloquées ne comptent pas. Les données sont celles du rayon choisi sur la carte.</li>
        </ul>
      </details>`;

    zone.querySelectorAll('tr[data-annee]').forEach(tr =>
      tr.addEventListener('click', () => { _annee = parseInt(tr.dataset.annee, 10); render(); }));
    zone.querySelectorAll('[data-zone]').forEach(b =>
      b.addEventListener('click', () => _voir(b.dataset.zone)));
    document.getElementById('bilan-voir-carte')?.addEventListener('click', () => _voir(null));
    zone.querySelectorAll('[data-bz-voir]').forEach(b =>
      b.addEventListener('click', () => _voirZoneSuivie(b.dataset.bzVoir)));
    zone.querySelectorAll('[data-bz-renommer]').forEach(b =>
      b.addEventListener('click', () => _renommer(b.dataset.bzRenommer)));
    zone.querySelectorAll('[data-bz-suppr]').forEach(b =>
      b.addEventListener('click', () => _supprimer(b.dataset.bzSuppr)));
  }

  // ── ZONES SUIVIES ──────────────────────────────────────────
  // Carrés nommés (« Les Jurins »), posés avec 🎯 Noter ici et gardés
  // d'une année à l'autre : un tableau zone × année permet de comparer.

  async function chargerZones() {
    const r = await dbBzList();
    _zonesChargees = true;
    if (r.error) {
      _zonesErreur = /function|does not exist|schema cache/i.test(r.error.message || '')
        ? 'Les zones suivies ne sont pas encore installées : lancez une fois sql/bilan_zones.sql dans Supabase.'
        : 'Impossible de charger les zones suivies : ' + (r.error.message || 'erreur');
      _zones = [];
    } else {
      _zonesErreur = null;
      _zones = r.zones;
    }
    if (typeof mapRefreshBilan === 'function') mapRefreshBilan();
    return _zones;
  }

  function zonesSuivies() { return _zones; }

  function _htmlZonesSuivies(ev, ans) {
    const annees = ans.map(a => a.annee);
    let corps;
    if (!_zonesChargees) {
      corps = '<p class="bl-aide">Chargement…</p>';
    } else if (_zonesErreur) {
      corps = `<p class="bl-aide">${esc(_zonesErreur)}</p>`;
    } else if (!_zones.length) {
      corps = `<p class="bl-aide">Aucune zone suivie pour l'instant. Sur la carte, ouvrez ⚙️ Choix → <strong>🎯 Noter ici</strong>,
        touchez le centre de la zone, puis <strong>💾 Enregistrer cette zone</strong> en lui donnant un nom.</p>`;
    } else {
      corps = `<div class="bl-tableau-boite"><table class="bl-tableau">
        <thead><tr><th>Zone</th>${annees.map(y => `<th>${y}</th>`).join('')}<th></th></tr></thead>
        <tbody>${_zones.map(z => `
          <tr>
            <td><strong>${esc(z.nom)}</strong><br><small>${esc(BilanCalc.libelleTaille(Number(z.surface_km2)))} · ${esc(z.pilot_nom || '')}</small></td>
            ${annees.map(y => {
              const c = BilanCalc.noterCentre(ev, z.lat, z.lon, { annee: y }, Number(z.surface_km2));
              const juges = c.justes + c.faux;
              return `<td>${_pastille(c.note)}<br><small>${juges ? c.justes + '/' + juges : '—'} · ${c.nids} nid${c.nids > 1 ? 's' : ''}</small>
                <br><small class="bl-densite" style="color:${BilanCalc.couleurDensite(c.densite, ev.params.seuilDensite)}">${BilanCalc.texteDensite(c.densite)}</small></td>`;
            }).join('')}
            <td class="bl-actions">
              <button class="vc-btn" data-bz-voir="${esc(z.id)}" title="Voir sur la carte">🗺</button>
              ${z.editable ? `<button class="vc-btn" data-bz-renommer="${esc(z.id)}" title="Renommer">✏️</button>
              <button class="vc-btn vc-btn--danger" data-bz-suppr="${esc(z.id)}" title="Supprimer">🗑</button>` : ''}
            </td>
          </tr>`).join('')}
        </tbody></table></div>
        <p class="bl-aide">Note sur 100 de chaque zone, année par année · « 4/6 » = 4 signalements justes sur 6 jugés ·
          nids/km² = nids primaires + secondaires trouvés dans la zone, divisés par sa surface.</p>`;
    }
    return `<h3 class="bl-titre">📌 Zones suivies</h3>${corps}`;
  }

  function _voirZoneSuivie(id) {
    const z = _zones.find(x => x.id === id);
    if (!z) return;
    switchTab('map');
    if (typeof mapShowZoneSuivie === 'function') mapShowZoneSuivie(z, _annee);
  }

  // Appelé depuis la carte (bouton 💾 de « Noter ici »)
  function enregistrerZone(lat, lon) {
    const surface = params().surfaceKm2;
    showModal('Enregistrer cette zone',
      `Carré de ${esc(BilanCalc.libelleTaille(surface))} centré sur ${lat.toFixed(5)}, ${lon.toFixed(5)}.<br><br>
       <input id="bz-nom-saisie" type="text" maxlength="80" placeholder="Nom de la zone, ex. Les Jurins"
              style="width:100%;padding:8px 10px;border:1px solid var(--border);border-radius:8px;font:inherit">`,
      'Enregistrer', async () => {
        const nom = (document.getElementById('bz-nom-saisie')?.value || '').trim();
        if (!nom) { showToast('Donnez un nom à la zone.'); return; }
        const r = await dbBzCreate({ nom, lat, lon, surface });
        if (r.error) { showToast('Erreur : ' + r.error.message, 5000); return; }
        showToast(`Zone « ${nom} » enregistrée.`);
        await chargerZones();
        render();
      });
    setTimeout(() => document.getElementById('bz-nom-saisie')?.focus(), 100);
  }

  function _renommer(id) {
    const z = _zones.find(x => x.id === id);
    if (!z) return;
    showModal('Renommer la zone',
      `<input id="bz-nom-saisie" type="text" maxlength="80" value="${esc(z.nom)}"
              style="width:100%;padding:8px 10px;border:1px solid var(--border);border-radius:8px;font:inherit">`,
      'Renommer', async () => {
        const nom = (document.getElementById('bz-nom-saisie')?.value || '').trim();
        if (!nom) { showToast('Donnez un nom à la zone.'); return; }
        const r = await dbBzRename(id, nom);
        if (r.error) { showToast('Erreur : ' + r.error.message, 5000); return; }
        await chargerZones();
        render();
      });
  }

  function _supprimer(id) {
    const z = _zones.find(x => x.id === id);
    if (!z) return;
    showModal('Supprimer cette zone ?',
      `La zone suivie <strong>${esc(z.nom)}</strong> sera supprimée. Les signalements et les nids ne sont pas touchés.`,
      'Supprimer', async () => {
        const r = await dbBzDelete(id);
        if (r.error) { showToast('Erreur : ' + r.error.message, 5000); return; }
        showToast('Zone supprimée.');
        await chargerZones();
        render();
      });
  }

  function _ligneZone(z) {
    const juges = z.justes + z.faux;
    return `
      <div class="bl-zone">
        ${_pastille(z.note)}
        <div class="bl-zone-texte">
          <div class="bl-zone-nom">Carré ${z.centre[0].toFixed(3)} N, ${z.centre[1].toFixed(3)} E</div>
          <div class="bl-zone-ligne">${juges ? `${z.justes} juste${z.justes > 1 ? 's' : ''} sur ${juges}` : 'aucun signalement jugé'}${z.attente ? ` · ${z.attente} en attente` : ''}
            · ${z.nids ? `${z.nids} nid${z.nids > 1 ? 's' : ''} trouvé${z.nids > 1 ? 's' : ''} (${z.nidsSignales} signalé${z.nidsSignales > 1 ? 's' : ''})` : 'aucun nid trouvé'}
            · <strong style="color:${BilanCalc.couleurDensite(z.densite, params().seuilDensite)}">${BilanCalc.texteDensite(z.densite)}</strong></div>
        </div>
        <button class="vc-btn" data-zone="${z.id}" title="Voir ce carré sur la carte">🗺</button>
      </div>`;
  }

  function _voir(zoneId) {
    switchTab('map');
    if (typeof mapShowBilan === 'function') mapShowBilan(zoneId, _annee);
  }

  // ── RÉGLAGES ───────────────────────────────────────────────

  function _initReglages() {
    const p = params();
    const champs = { 'bilan-surface': 'surfaceKm2', 'bilan-seuil-densite': 'seuilDensite', 'bilan-tol': 'tolDeg', 'bilan-facteur': 'facteurDist', 'bilan-delai': 'delaiJours', 'bilan-min': 'minSignaux' };
    Object.entries(champs).forEach(([id, cle]) => {
      const el = document.getElementById(id);
      if (!el) return;
      el.value = p[cle];
      el.addEventListener('change', () => {
        const v = parseFloat(String(el.value).replace(',', '.'));
        const q = params();
        if (Number.isFinite(v) && v > 0) q[cle] = v; else el.value = q[cle];
        _enregistrer(q);
        render();
        if (typeof mapRefreshBilan === 'function') mapRefreshBilan();
      });
    });
    document.getElementById('bilan-defauts')?.addEventListener('click', () => {
      _enregistrer({});
      Object.entries(champs).forEach(([id, cle]) => {
        const el = document.getElementById(id); if (el) el.value = BilanCalc.DEFAUTS[cle];
      });
      render();
      if (typeof mapRefreshBilan === 'function') mapRefreshBilan();
    });
  }

  function init() {
    _initReglages();
    document.querySelector('.nav-tab[data-tab="bilan"]')?.addEventListener('click', async () => {
      render();
      await chargerZones();
      render();
    });

    document.getElementById('bilan-annee')?.addEventListener('change', e => {
      _annee = parseInt(e.target.value, 10);
      render();
    });
  }

  return { init, render, params, chargerZones, zonesSuivies, enregistrerZone };
})();
