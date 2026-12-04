/**
 * Finances A&J : petit serveur qui relie l'app au fichier donnees.json sur Google Drive.
 * A coller dans script.google.com, puis Déployer > Nouveau déploiement > Application Web
 * (Exécuter en tant que : moi ; Qui a accès : Tout le monde).
 */
const FILE_ID = '160sSmKZXQ1Y35_UGjDHqB60x5H4cCZvz';   // donnees.json
const FOLDER_ID = '1eDGAmgUBWR40vuyLxKCS5flaWpa57LY9'; // dossier "Finances A&J"
const KEY = 'CLE_SECRETE'; // la vraie clé n'est jamais dans ce dépôt
const COLS = ['tx', 'fixed', 'accts', 'goals'];
const KEYS = ['budgets', 'conseils'];

function read_() { return JSON.parse(DriveApp.getFileById(FILE_ID).getBlob().getDataAsString() || '{}'); }

function write_(d) {
  d.rev = (d.rev || 0) + 1;
  d.updated = new Date().toISOString();
  DriveApp.getFileById(FILE_ID).setContent(JSON.stringify(d));
}

function apply_(d, o) {
  if (!o || !o.op) return;
  if (o.op === 'put' && COLS.indexOf(o.col) >= 0 && o.item && o.item.id) {
    const a = d[o.col] = d[o.col] || [];
    const i = a.findIndex(function (x) { return x.id === o.item.id; });
    if (i >= 0) a[i] = o.item; else a.push(o.item);
  } else if (o.op === 'merge' && COLS.indexOf(o.col) >= 0) {
    const a = d[o.col] || [];
    const i = a.findIndex(function (x) { return x.id === o.id; });
    if (i >= 0) Object.assign(a[i], o.fields || {});
  } else if (o.op === 'del' && COLS.indexOf(o.col) >= 0) {
    d[o.col] = (d[o.col] || []).filter(function (x) { return x.id !== o.id; });
  } else if (o.op === 'set' && KEYS.indexOf(o.key) >= 0) {
    d[o.key] = o.value;
  } else if (o.op === 'resetpwd' && o.fromClaude && USERS.indexOf(o.user) >= 0) {
    reset_(o.user);
  }
}

/** Claude dépose ses mises à jour dans le dossier sous forme de fichiers claude-*.json : on les applique puis on les met à la corbeille. */
function inbox_(d) {
  const it = DriveApp.getFolderById(FOLDER_ID).getFiles();
  const files = [];
  while (it.hasNext()) { const f = it.next(); if (/^claude-.*\.json$/.test(f.getName())) files.push(f); }
  files.sort(function (a, b) { return a.getName() < b.getName() ? -1 : 1; });
  files.forEach(function (f) {
    try {
      const j = JSON.parse(f.getBlob().getDataAsString());
      (j.ops || j).forEach(function (o) { if (o) o.fromClaude = true; apply_(d, o); if (o) delete o.fromClaude; });
    } catch (e) { console.error('inbox', f.getName(), e); }
    f.setTrashed(true);
  });
  return files.length;
}

/* ---------- Connexion : un mot de passe par personne ---------- */
const USERS = ['Johann', 'Andrea'];
const PROPS = PropertiesService.getScriptProperties();
const DAY = 86400000;
function hash_(salt, pwd) { return Utilities.base64Encode(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, salt + ':' + pwd, Utilities.Charset.UTF_8)); }
function getJ_(k) { return JSON.parse(PROPS.getProperty(k) || '{}'); }
function setJ_(k, v) { PROPS.setProperty(k, JSON.stringify(v)); }
function newToken_() { return (Utilities.getUuid() + Utilities.getUuid()).replace(/-/g, ''); }

function login_(req) {
  const u = req.user, pwd = String(req.pwd || '');
  if (USERS.indexOf(u) < 0) return { ok: false, error: 'user' };
  const users = getJ_('users'), fails = getJ_('fails');
  const f = fails[u] || { n: 0, until: 0 };
  if (f.until > Date.now()) return { ok: false, error: 'bloque', until: f.until };
  if (!users[u]) {                                   // premier passage : la personne choisit son mot de passe
    if (pwd.length < 6) return { ok: false, error: 'court' };
    const salt = Utilities.getUuid();
    users[u] = { salt: salt, h: hash_(salt, pwd) };
    setJ_('users', users);
  } else if (hash_(users[u].salt, pwd) !== users[u].h) {
    f.n++; if (f.n >= 5) { f.until = Date.now() + 15 * 60000; f.n = 0; }
    fails[u] = f; setJ_('fails', fails);
    return { ok: false, error: 'mdp' };
  }
  delete fails[u]; setJ_('fails', fails);
  const sessions = getJ_('sessions'), now = Date.now();
  Object.keys(sessions).forEach(function (t) { if (sessions[t].exp < now) delete sessions[t]; });
  const tok = newToken_();
  sessions[tok] = { u: u, exp: now + 180 * DAY };
  setJ_('sessions', sessions);
  return { ok: true, token: tok, user: u };
}

function session_(tok) { const s = getJ_('sessions')[tok || '']; return s && s.exp > Date.now() ? s.u : null; }

/** Op spéciale déposée par Claude si quelqu'un oublie son mot de passe. */
function reset_(u) {
  const users = getJ_('users'); delete users[u]; setJ_('users', users);
  const sessions = getJ_('sessions');
  Object.keys(sessions).forEach(function (t) { if (sessions[t].u === u) delete sessions[t]; });
  setJ_('sessions', sessions);
}

function doPost(e) {
  let req;
  try { req = JSON.parse(e.postData.contents); } catch (err) { return out_({ ok: false, error: 'json' }); }
  if (req.key !== KEY) return out_({ ok: false, error: 'cle' });
  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    if (req.action === 'status') { const users = getJ_('users'); return out_({ ok: true, users: USERS.map(function (u) { return { name: u, ready: !!users[u] }; }) }); }
    if (req.action === 'login') return out_(login_(req));
    const who = session_(req.token);
    if (req.action === 'logout') { const s = getJ_('sessions'); delete s[req.token]; setJ_('sessions', s); return out_({ ok: true }); }
    if (!who) return out_({ ok: false, error: 'session' });
    const d = read_();
    let changed = inbox_(d) > 0;
    (req.ops || []).forEach(function (o) {
      if (o) delete o.fromClaude;
      if (o && o.op === 'put' && o.item && o.col === 'tx' && !o.item.by) o.item.by = who;
      apply_(d, o); changed = true;
    });
    if (changed) write_(d);
    return out_({ ok: true, data: d, user: who });
  } finally { lock.releaseLock(); }
}

function doGet() { return out_({ ok: true, app: 'Finances A&J' }); }

function out_(o) { return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON); }
