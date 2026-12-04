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
      (j.ops || j).forEach(function (o) { apply_(d, o); });
    } catch (e) { console.error('inbox', f.getName(), e); }
    f.setTrashed(true);
  });
  return files.length;
}

function doPost(e) {
  let req;
  try { req = JSON.parse(e.postData.contents); } catch (err) { return out_({ ok: false, error: 'json' }); }
  if (req.key !== KEY) return out_({ ok: false, error: 'cle' });
  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    const d = read_();
    let changed = inbox_(d) > 0;
    (req.ops || []).forEach(function (o) { apply_(d, o); changed = true; });
    if (changed) write_(d);
    return out_({ ok: true, data: d });
  } finally { lock.releaseLock(); }
}

function doGet() { return out_({ ok: true, app: 'Finances A&J' }); }

function out_(o) { return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON); }
