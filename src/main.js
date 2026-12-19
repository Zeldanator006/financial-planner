// Financial Planner desktop app: main process.
// Keeps your plan in a file on this computer and talks to Plaid with keys that never leave it.
const { app, BrowserWindow, ipcMain, safeStorage, shell } = require('electron');
const path = require('path');
const fs = require('fs');
const crypto = require('crypto');

const file = name => path.join(app.getPath('userData'), name);
const PLAN = () => file('plan.json');
const PLAID = () => file('plaid.json');

function readJson(f, fallback) {
  try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch { return fallback; }
}
function writeJson(f, obj) {
  fs.mkdirSync(path.dirname(f), { recursive: true });
  const tmp = f + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify(obj), { mode: 0o600 });
  fs.renameSync(tmp, f); // atomic replace so a crash never leaves half a file
}

// Secrets (Plaid secret, bank access tokens) are encrypted with the OS keychain
// (Keychain on macOS, DPAPI on Windows, libsecret/kwallet on Linux).
const enc = s => (safeStorage.isEncryptionAvailable()
  ? { e: safeStorage.encryptString(s).toString('base64') }
  : { p: s });
const dec = o => (!o ? '' : o.e ? safeStorage.decryptString(Buffer.from(o.e, 'base64')) : (o.p || ''));

/* ---------------- Plaid ---------------- */
const HOSTS = { sandbox: 'https://sandbox.plaid.com', production: 'https://production.plaid.com' };
const cfg = () => {
  const c = readJson(PLAID(), {});
  c.env ??= 'sandbox'; c.items ??= []; c.userId ??= crypto.randomUUID();
  return c;
};

async function plaid(c, endpoint, body) {
  if (!c.clientId || !c.secret) throw new Error('Add your Plaid keys first.');
  const res = await fetch(HOSTS[c.env] + endpoint, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ client_id: c.clientId, secret: dec(c.secret), ...body }),
  });
  const j = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(j.display_message || j.error_message || `Plaid error ${res.status}`);
  return j;
}

ipcMain.handle('plaid:status', () => {
  const c = cfg();
  return {
    env: c.env, clientId: c.clientId || '', hasSecret: !!c.secret,
    configured: !!(c.clientId && c.secret),
    items: c.items.filter(i => i.env === c.env)
      .map(({ itemId, institution, env, lastSync }) => ({ itemId, institution, env, lastSync })),
  };
});

ipcMain.handle('plaid:saveKeys', (_e, { env, clientId, secret }) => {
  if (!HOSTS[env]) throw new Error('Unknown environment.');
  if (!clientId) throw new Error('Enter your Client ID.');
  const c = cfg();
  c.env = env; c.clientId = clientId;
  if (secret) c.secret = enc(secret);
  if (!c.secret) throw new Error('Enter your Secret.');
  writeJson(PLAID(), c);
  return { encrypted: !!c.secret.e };
});

ipcMain.handle('plaid:linkToken', async () => {
  const c = cfg();
  writeJson(PLAID(), c); // keeps the generated userId stable
  const j = await plaid(c, '/link/token/create', {
    client_name: 'Financial Planner',
    user: { client_user_id: c.userId },
    products: ['transactions'],
    transactions: { days_requested: 730 },
    country_codes: ['US', 'CA'],
    language: 'en',
  });
  return j.link_token;
});

ipcMain.handle('plaid:exchange', async (_e, publicToken, institution) => {
  const c = cfg();
  const j = await plaid(c, '/item/public_token/exchange', { public_token: publicToken });
  c.items.push({ itemId: j.item_id, institution, env: c.env, token: enc(j.access_token), cursor: null, lastSync: null });
  writeJson(PLAID(), c);
  return true;
});

// Pulls everything new since each bank's last cursor. Cursors are only saved after
// the window confirms it stored the transactions (plaid:commit), so nothing is lost.
ipcMain.handle('plaid:sync', async () => {
  const c = cfg();
  const out = { added: [], modified: [], removed: [], cursors: {} };
  const map = t => ({
    pid: t.transaction_id, date: t.date, amount: -t.amount, // Plaid: positive = money out
    desc: t.merchant_name || t.name, acct: t.account_id, pending: t.pending,
    pfc: t.personal_finance_category && { primary: t.personal_finance_category.primary, detailed: t.personal_finance_category.detailed },
  });
  for (const it of c.items.filter(i => i.env === c.env)) {
    let cursor = it.cursor || undefined, more = true, tries = 0;
    const a = [], m = [], r = [];
    while (more) {
      try {
        const j = await plaid(c, '/transactions/sync', { access_token: dec(it.token), cursor, count: 500 });
        a.push(...j.added.map(map)); m.push(...j.modified.map(map)); r.push(...j.removed.map(x => x.transaction_id));
        cursor = j.next_cursor; more = j.has_more;
      } catch (e) {
        // Plaid asks clients to restart the whole page loop if data changed mid-way.
        if (/MUTATION_DURING_PAGINATION|changed during pagination/i.test(e.message) && tries++ < 3) {
          cursor = it.cursor || undefined; a.length = m.length = r.length = 0; continue;
        }
        throw new Error(`${it.institution}: ${e.message}`);
      }
    }
    out.added.push(...a); out.modified.push(...m); out.removed.push(...r);
    out.cursors[it.itemId] = cursor;
  }
  return out;
});

ipcMain.handle('plaid:commit', (_e, cursors) => {
  const c = cfg();
  for (const it of c.items) if (it.itemId in cursors) { it.cursor = cursors[it.itemId]; it.lastSync = Date.now(); }
  writeJson(PLAID(), c);
  return true;
});

ipcMain.handle('plaid:remove', async (_e, itemId) => {
  const c = cfg();
  const it = c.items.find(i => i.itemId === itemId);
  if (it) {
    try { await plaid(c, '/item/remove', { access_token: dec(it.token) }); } catch { /* still forget it locally */ }
    c.items = c.items.filter(i => i !== it);
    writeJson(PLAID(), c);
  }
  return true;
});

/* ---------------- Plan storage ---------------- */
ipcMain.handle('plan:load', () => readJson(PLAN(), null));
ipcMain.handle('plan:save', (_e, state) => { writeJson(PLAN(), state); return true; });

/* ---------------- Startup safety ---------------- */
// Some Windows graphics drivers show only the background colour. If the page
// doesn't report in, the app restarts once with hardware acceleration turned off.
const GPU_FLAG = () => file('disable-gpu');
if (process.argv.includes('--disable-gpu') || fs.existsSync(path.join(app.getPath('userData'), 'disable-gpu'))) app.disableHardwareAcceleration();
const log = msg => { try { fs.appendFileSync(file('app.log'), `${new Date().toISOString()} ${msg}\n`); } catch { /* ignore */ } };
let pageReady = false;
ipcMain.on('app:ready', () => { pageReady = true; });

/* ---------------- Window ---------------- */
function createWindow() {
  const win = new BrowserWindow({
    width: 1240, height: 880, minWidth: 380, minHeight: 500,
    title: 'Financial Planner', backgroundColor: '#00463c', autoHideMenuBar: true,
    webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, sandbox: true, nodeIntegration: false },
  });
  win.loadFile(path.join(__dirname, 'renderer', 'index.html'));

  win.webContents.on('did-fail-load', (_e, code, desc, url) => log(`load failed ${code} ${desc} ${url}`));
  win.webContents.on('render-process-gone', (_e, d) => { log(`renderer gone: ${d.reason}`); if (d.reason !== 'clean-exit') win.reload(); });
  win.webContents.on('console-message', (_e, level, message) => { if (level >= 3) log(`console: ${message}`); });
  // Check that the window really drew something, not just its background colour.
  const fallback = why => {
    log(why);
    if (!fs.existsSync(GPU_FLAG())) { fs.writeFileSync(GPU_FLAG(), '1'); app.relaunch(); app.exit(0); }
  };
  setTimeout(() => { if (!pageReady) fallback('page did not start within 15s'); }, 15000);
  setTimeout(async () => {
    if (!pageReady || win.isDestroyed() || win.isMinimized() || !win.isVisible()) return;
    try {
      const img = await win.webContents.capturePage();
      const { width, height } = img.getSize();
      const px = img.toBitmap();
      if (!width || !height || !px.length) return fallback('window captured empty');
      let differs = 0;
      for (let i = 0; i < px.length; i += 4 * 97) if (Math.abs(px[i] - px[0]) + Math.abs(px[i + 1] - px[1]) + Math.abs(px[i + 2] - px[2]) > 30) differs++;
      if (differs < 5) fallback('window is a single colour after start');
    } catch (e) { log('capture failed: ' + e.message); }
  }, 8000);

  // Plaid opens some banks' sign-in (OAuth) in a popup from its own frame: allow those.
  // Every other link opens in your normal browser.
  win.webContents.setWindowOpenHandler(({ url, referrer }) => {
    const fromPlaid = /^https:\/\/([a-z0-9-]+\.)*plaid\.com\//.test(referrer?.url || '');
    if (fromPlaid && url.startsWith('https://')) return { action: 'allow' };
    if (/^https?:\/\//.test(url)) shell.openExternal(url);
    return { action: 'deny' };
  });
  win.webContents.on('will-navigate', (e, url) => {
    if (!url.startsWith('file://')) { e.preventDefault(); if (/^https?:\/\//.test(url)) shell.openExternal(url); }
  });
}

app.whenReady().then(() => {
  createWindow();
  app.on('activate', () => { if (BrowserWindow.getAllWindows().length === 0) createWindow(); });
});
app.on('window-all-closed', () => { if (process.platform !== 'darwin') app.quit(); });
