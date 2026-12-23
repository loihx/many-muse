import type http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { BrowserWindow, app, ipcMain, session } from 'electron';
import { createBackendApp, type DesktopBridgeHooks } from '../server/app.js';
import { getAccountById, getAccountDecryptedSecrets, getSettings, updateAccount, updateQuickLoginSlot } from '../server/db.js';
import { parseProxyInput } from '../server/proxy.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

let mainWindow: BrowserWindow | null = null;
let backendServer: http.Server | null = null;

const accountWindows = new Map<string, BrowserWindow>();
const quickSlotWindows = new Map<string, BrowserWindow>();
const windowProxyCredentials = new Map<number, { username: string; password: string }>();

async function applySessionProxyAndCookies(accountId: string, ses: Electron.Session): Promise<{ username?: string; password?: string }> {
  const account = getAccountById(accountId);
  if (!account) return {};

  const { cookieRaw, proxyAuth } = getAccountDecryptedSecrets(accountId);
  const proxyRaw = account.proxyType === 'system' ? 'system' : `${account.proxyType}://${account.proxyHost}`;
  const parsed = parseProxyInput(proxyRaw, account.proxyType);

  if (parsed.proxyType === 'system') {
    await ses.setProxy({ mode: 'system' });
  } else {
    await ses.setProxy({ proxyRules: parsed.proxyRules });
  }

  // Inject stored cookies if present and not placeholder demo tokens
  if (cookieRaw && !cookieRaw.includes('ms_live_demo_session_token')) {
    try {
      const cookies = JSON.parse(cookieRaw);
      if (Array.isArray(cookies)) {
        for (const c of cookies) {
          if (!c?.name || typeof c.value !== 'string') continue;
          const domain = String(c.domain || '.muse.ai').replace(/^\./, '');
          await ses.cookies
            .set({
              url: `https://${domain}${c.path || '/'}`,
              name: c.name,
              value: c.value,
              domain: c.domain || '.muse.ai',
              path: c.path || '/',
              secure: c.secure ?? true,
              httpOnly: c.httpOnly ?? false,
            })
            .catch(() => {});
        }
      }
    } catch {
      // ignore malformed cookie JSON
    }
  }

  return proxyAuth ?? {};
}

async function openAccountWindow(accountId: string): Promise<{ cpuPercent: number; ramMb: number }> {
  const existing = accountWindows.get(accountId);
  if (existing && !existing.isDestroyed()) {
    existing.show();
    existing.focus();
    return getWindowProcessMetrics(existing);
  }

  const account = getAccountById(accountId);
  if (!account) throw new Error('Tài khoản không tồn tại');

  const partition = `persist:muse-${accountId}`;
  const ses = session.fromPartition(partition);
  const creds = await applySessionProxyAndCookies(accountId, ses);

  const win = new BrowserWindow({
    width: 1220,
    height: 820,
    title: `${account.name} — Muse AI (${account.proxyLabel})`,
    autoHideMenuBar: true,
    webPreferences: {
      partition,
      contextIsolation: true,
      nodeIntegration: false,
    },
  });

  if (creds.username || creds.password) {
    windowProxyCredentials.set(win.webContents.id, {
      username: creds.username ?? '',
      password: creds.password ?? '',
    });
  }

  accountWindows.set(accountId, win);

  win.on('closed', () => {
    windowProxyCredentials.delete(win.webContents.id);
    accountWindows.delete(accountId);
    updateAccount(accountId, {
      sessionState: 'idle',
      cpuPercent: 0,
      ramMb: 0,
      lastActiveAt: new Date().toISOString(),
    });
  });

  await win.loadURL('https://muse.ai');
  return getWindowProcessMetrics(win);
}

async function closeAccountWindow(accountId: string): Promise<void> {
  const win = accountWindows.get(accountId);
  if (win && !win.isDestroyed()) {
    win.close();
  }
  accountWindows.delete(accountId);
}

async function restartAccountWindow(accountId: string): Promise<{ cpuPercent: number; ramMb: number }> {
  await closeAccountWindow(accountId);
  await new Promise((r) => setTimeout(r, 180));
  return openAccountWindow(accountId);
}

async function extractCookiesFromWindow(accountId: string): Promise<string> {
  const partition = `persist:muse-${accountId}`;
  const ses = session.fromPartition(partition);
  const museCookies = await ses.cookies.get({ domain: 'muse.ai' });
  const list = museCookies.length > 0 ? museCookies : await ses.cookies.get({});
  const cleaned = list.map((c) => ({
    name: c.name,
    value: c.value,
    domain: c.domain,
    path: c.path,
    secure: c.secure,
    httpOnly: c.httpOnly,
  }));
  return JSON.stringify(cleaned);
}

async function openQuickSlotWindow(provider: string, url: string): Promise<void> {
  const existing = quickSlotWindows.get(provider);
  if (existing && !existing.isDestroyed()) {
    existing.show();
    existing.focus();
    return;
  }

  const partition = `persist:quick-${provider}`;
  const win = new BrowserWindow({
    width: 1180,
    height: 780,
    title: `Many Muse Quick Slot — ${provider.toUpperCase()}`,
    autoHideMenuBar: true,
    webPreferences: {
      partition,
      contextIsolation: true,
      nodeIntegration: false,
    },
  });

  quickSlotWindows.set(provider, win);
  win.on('closed', () => {
    quickSlotWindows.delete(provider);
    updateQuickLoginSlot(provider, 'idle', false);
  });

  await win.loadURL(url);
}

async function closeQuickSlotWindow(provider: string): Promise<void> {
  const win = quickSlotWindows.get(provider);
  if (win && !win.isDestroyed()) {
    win.close();
  }
  quickSlotWindows.delete(provider);
}

function getWindowProcessMetrics(win: BrowserWindow): { cpuPercent: number; ramMb: number } {
  try {
    const pid = win.webContents.getOSProcessId();
    const metrics = app.getAppMetrics();
    const found = metrics.find((m) => m.pid === pid);
    if (found) {
      return {
        cpuPercent: Number(found.cpu.percentCPUUsage.toFixed(1)),
        ramMb: Math.round((found.memory.workingSetSize ?? 140_000) / 1024),
      };
    }
  } catch {
    // fallback if process not ready yet
  }
  return { cpuPercent: 0.4, ramMb: 175 };
}

function getLiveSystemMetrics() {
  const metrics = app.getAppMetrics();
  let totalCpuPct = 0;
  let totalRamMb = 0;
  for (const m of metrics) {
    totalCpuPct += m.cpu.percentCPUUsage;
    totalRamMb += (m.memory.workingSetSize ?? 0) / 1024;
  }

  const perAccount: Record<string, { cpu: number; ram: number }> = {};
  for (const [accId, win] of accountWindows.entries()) {
    if (!win.isDestroyed()) {
      const m = getWindowProcessMetrics(win);
      perAccount[accId] = { cpu: m.cpuPercent, ram: m.ramMb };
    }
  }

  return {
    totalCpuPct: Number(totalCpuPct.toFixed(1)),
    totalRamMb: Math.round(totalRamMb),
    perAccount,
  };
}

// Handle HTTP/SOCKS5 proxy authentication for isolated account windows
app.on('login', (event, webContents, _request, authInfo, callback) => {
  if (!authInfo.isProxy || !webContents) return;
  const creds = windowProxyCredentials.get(webContents.id);
  if (creds) {
    event.preventDefault();
    callback(creds.username, creds.password);
  }
});

async function createMainWindow(apiPort: number) {
  mainWindow = new BrowserWindow({
    width: 1440,
    height: 920,
    minWidth: 1080,
    minHeight: 700,
    title: 'Many Muse — Quản lý đa tài khoản Muse AI',
    backgroundColor: '#F7F8FA',
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });

  const isDev = !app.isPackaged;
  if (isDev) {
    await mainWindow.loadURL('http://127.0.0.1:5173');
  } else {
    const distHtml = path.resolve(__dirname, '../../dist/index.html');
    await mainWindow.loadFile(distHtml, { query: { apiPort: String(apiPort) } });
  }

  mainWindow.on('closed', () => {
    mainWindow = null;
  });
}

app.whenReady().then(async () => {
  process.env.MANY_MUSE_DATA_DIR = path.join(app.getPath('userData'), 'data');

  const hooks: DesktopBridgeHooks = {
    isElectron: true,
    openAccountWindow,
    closeAccountWindow,
    restartAccountWindow,
    extractCookiesFromWindow,
    openQuickSlotWindow,
    closeQuickSlotWindow,
    getLiveSystemMetrics,
  };

  const expressApp = await createBackendApp(hooks);
  const port = Number(process.env.PORT ?? getSettings().port ?? 3847);
  backendServer = expressApp.listen(port, '127.0.0.1');

  ipcMain.handle('desktop:info', () => ({
    isElectron: true,
    platform: process.platform,
    apiBaseUrl: `http://127.0.0.1:${port}`,
    version: app.getVersion(),
  }));

  await createMainWindow(port);

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      void createMainWindow(port);
    }
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    backendServer?.close();
    app.quit();
  }
});
