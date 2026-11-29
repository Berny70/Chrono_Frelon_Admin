// ── db.js — Toutes les requêtes Supabase (sans auth) ─────────
// Dépend de : config.js, supabase CDN (window.supabase)

const { createClient } = supabase;
const db = createClient(CONFIG.SUPABASE_URL, CONFIG.SUPABASE_KEY, {
  auth: { persistSession: false }
});

// ── HELPER TOKEN ──────────────────────────────────────────────

function _token() {
  return localStorage.getItem(CONFIG.SESSION_KEY);
}

function _parse(data) {
  return data ? (typeof data === 'string' ? JSON.parse(data) : data) : null;
}

// ── SIGNALEMENTS ──────────────────────────────────────────────

// offset/limit ne servent qu'au mode national (lat/lon absents) : la vue
// par rayon reste limitée côté SQL (signals_within_radius, LIMIT 500) et
// n'a pas besoin de pagination supplémentaire.
async function dbSignalsGetAll(lat, lon, radiusKm = 50, offset = 0, limit = CONFIG.MAX_SIGNALS) {
  if (lat && lon) {
    const { data } = await db.rpc('signals_within_radius', {
      admin_lat:    lat,
      admin_lon:    lon,
      admin_radius: radiusKm * 1000,
    });
    return data || [];
  }
  const { data } = await db
    .from('chrono_frelon_geo')
    .select('*')
    .order('created_at', { ascending: false })
    .range(offset, offset + limit - 1);
  return data || [];
}

async function dbSignalDelete(id) {
  const { data, error } = await db.rpc('chassnid_signal_delete', {
    p_token:     _token(),
    p_signal_id: id,
  });
  if (error) return { error };
  const result = _parse(data);
  return result?.error ? { error: { message: result.error } } : { ok: true };
}

async function dbSignalsDeleteByPhone(phone_id) {
  const { data, error } = await db.rpc('chassnid_signals_delete_by_phone', {
    p_token:    _token(),
    p_phone_id: phone_id,
  });
  if (error) return { error };
  const result = _parse(data);
  return result?.error ? { error: { message: result.error } } : { ok: true };
}

// ── PROFILS — LECTURE ─────────────────────────────────────────

async function dbAdminsGetAll() {
  const { data } = await db.rpc('chassnid_get_admins', { p_token: _token() });
  const result = _parse(data);
  return Array.isArray(result) ? result : [];
}

async function dbPilotsGetByParent() {
  const { data } = await db.rpc('chassnid_get_pilots', { p_token: _token() });
  const result = _parse(data);
  return Array.isArray(result) ? result : [];
}

// ── PROFILS — CRÉATION ────────────────────────────────────────

async function dbProfileCreate({ id, email, nom, prenom, role, departement, secteur, parent_id }) {
  const { data, error } = await db.rpc('chassnid_create_profile', {
    p_token:       _token(),
    p_id:          id,
    p_email:       email,
    p_nom:         nom,
    p_prenom:      prenom,
    p_role:        role,
    p_departement: departement || '—',
    p_secteur:     secteur || '—',
    p_parent_id:   parent_id,
  });
  if (error) return { error };
  const result = _parse(data);
  return result?.error ? { error: { message: result.error } } : { ok: true };
}

// ── PROFILS — MIGRATION ───────────────────────────────────────

async function dbProfileMigrate(oldId, newId) {
  const { data, error } = await db.rpc('chassnid_migrate_profile', {
    p_token:  _token(),
    p_old_id: oldId,
    p_new_id: newId,
  });
  if (error) return { error };
  const result = _parse(data);
  return result?.error ? { error: { message: result.error } } : { ok: true };
}

// ── PROFILS — MODIFICATION ────────────────────────────────────

async function dbProfileUpdateRole(id, role) {
  const { data, error } = await db.rpc('chassnid_update_role', {
    p_token:     _token(),
    p_target_id: id,
    p_role:      role,
  });
  if (error) return { error };
  const result = _parse(data);
  return result?.error ? { error: { message: result.error } } : { ok: true };
}

async function dbProfileDelete(id) {
  const { data, error } = await db.rpc('chassnid_delete_profile', {
    p_token:     _token(),
    p_target_id: id,
  });
  if (error) return { error };
  const result = _parse(data);
  return result?.error ? { error: { message: result.error } } : { ok: true };
}

async function dbProfileUpdateParams(id, { trait_length_m, validity_days }) {
  const { data, error, status } = await db.rpc('chassnid_update_params', {
    p_token:        _token(),
    p_pilot_id:     id,
    p_trait_length: trait_length_m,
    p_validity:     validity_days,
  });
  if (error) return { error };
  if (status === 204 || data === null) return { ok: true };
  const result = _parse(data);
  return result?.error ? { error: { message: result.error } } : { ok: true };
}

// ── UTILISATEURS BLOQUÉS ──────────────────────────────────────

async function dbBlockedGetAll() {
  const { data, error } = await db.rpc('chassnid_blocked_phones_get', { p_token: _token() });
  if (error) return new Set();
  const result = _parse(data);
  return new Set(Array.isArray(result) ? result : []);
}

async function dbBlockedAdd(phone_id) {
  const { data, error } = await db.rpc('chassnid_blocked_phone_add', {
    p_token:    _token(),
    p_phone_id: phone_id,
  });
  if (error) return { error };
  const result = _parse(data);
  return result?.error ? { error: { message: result.error } } : { ok: true };
}

async function dbBlockedRemove(phone_id) {
  const { data, error } = await db.rpc('chassnid_blocked_phone_remove', {
    p_token:    _token(),
    p_phone_id: phone_id,
  });
  if (error) return { error };
  const result = _parse(data);
  return result?.error ? { error: { message: result.error } } : { ok: true };
}

// ── SENTINELLES ───────────────────────────────────────────────

async function dbPilotUsersGet(pilotId) {
  const { data } = await db
    .from('pilot_user_stats')
    .select('*')
    .eq('pilot_id', pilotId)
    .order('rattachement_date', { ascending: false });
  return data || [];
}

// Toutes les sentinelles (pour superadmin)
async function dbAllSentinelsGet() {
  const { data } = await db
    .from('pilot_user_stats')
    .select('*')
    .order('rattachement_date', { ascending: false });
  return data || [];
}

// Sentinelles de tous les pilotes d'un admin — 1 seule RPC SQL
// Retourne : [{ pilot: {...}, users: [...] }, ...]
async function dbPilotUsersGetByAdmin() {
  const { data, error } = await db.rpc('chassnid_get_sentinels_by_admin', {
    p_token: _token(),
  });
  if (error) return [];
  const result = _parse(data);
  return Array.isArray(result) ? result : [];
}

// Bloquer / débloquer une sentinelle via RPC (contourne RLS)
async function dbPilotUserBlock(phone_id, pilotId) {
  const { data, error } = await db.rpc('chassnid_set_sentinel_blocked', {
    p_token:    _token(),
    p_phone_id: phone_id,
    p_pilot_id: pilotId,
    p_blocked:  true,
  });
  if (error) return { error };
  const result = _parse(data);
  return result?.error ? { error: { message: result.error } } : { ok: true };
}

async function dbPilotUserUnblock(phone_id, pilotId) {
  const { data, error } = await db.rpc('chassnid_set_sentinel_blocked', {
    p_token:    _token(),
    p_phone_id: phone_id,
    p_pilot_id: pilotId,
    p_blocked:  false,
  });
  if (error) return { error };
  const result = _parse(data);
  return result?.error ? { error: { message: result.error } } : { ok: true };
}

async function dbSentinelDelete(phone_id, pilotId) {
  const { data, error } = await db.rpc('chassnid_sentinel_delete', {
    p_token:    _token(),
    p_phone_id: phone_id,
    p_pilot_id: pilotId,
  });
  if (error) return { error };
  const result = _parse(data);
  return result?.error ? { error: { message: result.error } } : { ok: true };
}

async function dbDeletedSentinelsGet(pilotId) {
  const { data, error } = await db.rpc('chassnid_get_deleted_sentinels', {
    p_token:    _token(),
    p_pilot_id: pilotId,
  });
  if (error) return { error, sentinels: [] };
  const result = _parse(data);
  return result?.error
    ? { error: { message: result.error }, sentinels: [] }
    : { sentinels: result?.sentinels || [] };
}

async function dbSentinelRestore(phone_id, pilotId) {
  const { data, error } = await db.rpc('chassnid_sentinel_restore', {
    p_token:    _token(),
    p_phone_id: phone_id,
    p_pilot_id: pilotId,
  });
  if (error) return { error };
  const result = _parse(data);
  return result?.error ? { error: { message: result.error } } : { ok: true };
}

async function dbUpdatePseudo(phone_id, pilotId, pseudo) {
  const { data, error } = await db.rpc('chassnid_update_pseudo', {
    p_token:    _token(),
    p_phone_id: phone_id,
    p_pilot_id: pilotId,
    p_pseudo:   pseudo,
  });
  if (error) return { error };
  const result = _parse(data);
  return result?.error ? { error: { message: result.error } } : { ok: true };
}

// ── DEMANDES EN ATTENTE ───────────────────────────────────────

async function dbPendingGetAll() {
  const { data } = await db
    .from('admin_profiles')
    .select('id, email, nom, prenom, role, departement, canton, secteur, created_at')
    .eq('role', 'pending')
    .order('created_at', { ascending: false });
  return data || [];
}

async function dbPendingValidate(id, role = 'admin_dept') {
  return db.from('admin_profiles').update({ role }).eq('id', id);
}

async function dbPendingReject(id) {
  return db.from('admin_profiles').delete().eq('id', id);
}

// ── QR CODE ───────────────────────────────────────────────────

function dbQrCodeBuildUrl(pilotId) {
  return `${CONFIG.CHRONO_FRELON_URL}?pilot=${pilotId}`;
}

// ── NIDS TROUVÉS ──────────────────────────────────────────────

async function dbNestsGetAll() {
  const { data } = await db
    .from('nests')
    .select('*')
    .order('found_at', { ascending: false });
  return data || [];
}

async function dbNestAdd(lat, lon, foundAt, type = 'secondaire') {
  const { data, error } = await db.rpc('chassnid_nest_add', {
    p_token:    _token(),
    p_lat:      lat,
    p_lon:      lon,
    p_found_at: foundAt,
    p_type:     type,
  });
  if (error) return { error };
  const result = _parse(data);
  return result?.error ? { error: { message: result.error } } : { ok: true, id: result.id };
}

async function dbNestLinkSignals(nestId, signalIds) {
  if (!signalIds || !signalIds.length) return { ok: true, linked: 0 };
  const { data, error } = await db.rpc('chassnid_nest_link_signals', {
    p_token:      _token(),
    p_nest_id:    nestId,
    p_signal_ids: signalIds,
  });
  if (error) return { error };
  const result = _parse(data);
  return result?.error ? { error: { message: result.error } } : { ok: true, linked: result.linked };
}

// ── TRANSFERT DE SENTINELLES ──────────────────────────────────

async function dbTransferTargets() {
  const { data, error } = await db.rpc('chassnid_transfer_targets', { p_token: _token() });
  if (error) return { error, targets: [] };
  const result = _parse(data);
  return result?.error ? { error: { message: result.error }, targets: [] } : { targets: result?.targets || [] };
}

async function dbSentinelTransfer(phoneIds, fromPilotId, toPilotId) {
  const { data, error } = await db.rpc('chassnid_sentinel_transfer', {
    p_token:      _token(),
    p_phone_ids:  phoneIds,
    p_from_pilot: fromPilotId,
    p_to_pilot:   toPilotId,
  });
  if (error) return { error };
  const result = _parse(data);
  return result?.error ? { error: { message: result.error } } : { ok: true, moved: result.moved || 0 };
}

async function dbNestDelete(nestId) {
  const { data, error } = await db.rpc('chassnid_nest_delete', {
    p_token:   _token(),
    p_nest_id: nestId,
  });
  if (error) return { error };
  const result = _parse(data);
  return result?.error ? { error: { message: result.error } } : { ok: true };
}

// ── VIGIECHRONO (bornes) ──────────────────────────────────────
// Tables vc_sites / vc_events, accessibles seulement par les
// fonctions chassnid_vc_* (voir sql/vigiechrono.sql).

async function _vcRpc(name, params) {
  const { data, error } = await db.rpc(name, { p_token: _token(), ...params });
  if (error) return { error };
  const result = _parse(data);
  return result?.error ? { error: { message: result.error } } : result;
}

// ── Bilan : zones suivies (sql/bilan_zones.sql) ──
async function dbBzList() {
  const r = await _vcRpc('chassnid_bz_list', {});
  return r.error ? r : { zones: r.zones || [] };
}
async function dbBzCreate({ nom, lat, lon, surface }) {
  return _vcRpc('chassnid_bz_create', { p_nom: nom, p_lat: lat, p_lon: lon, p_surface: surface });
}
async function dbBzRename(id, nom) {
  return _vcRpc('chassnid_bz_rename', { p_zone_id: id, p_nom: nom });
}
async function dbBzDelete(id) {
  return _vcRpc('chassnid_bz_delete', { p_zone_id: id });
}

async function dbVcSites() {
  const r = await _vcRpc('chassnid_vc_sites', {});
  return r.error ? r : { sites: r.sites || [] };
}

async function dbVcSiteCreate({ borne, nom, lat, lon, annee, cap = null }) {
  return _vcRpc('chassnid_vc_site_create', {
    p_borne: borne, p_nom: nom, p_lat: lat, p_lon: lon, p_annee: annee, p_cap: cap,
  });
}

async function dbVcSiteDelete(siteId) {
  return _vcRpc('chassnid_vc_site_delete', { p_site_id: siteId });
}

async function dbVcImport(siteId, rows) {
  return _vcRpc('chassnid_vc_import', { p_site_id: siteId, p_rows: rows });
}

async function dbVcEvents(siteId) {
  const r = await _vcRpc('chassnid_vc_events', { p_site_id: siteId });
  return r.error ? r : { events: r.events || [] };
}
