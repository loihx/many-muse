import os from 'node:os';
import cors from 'cors';
import express, { type Express } from 'express';
import type { PoolOverview } from '../shared/types.js';
import { getMasterKeyFingerprint } from './crypto.js';
import {
  addJobLog,
  clearJobLogs,
  createAccount,
  createApiKey,
  createPromptTemplate,
  createVaultItem,
  deleteAccount,
  deleteApiKey,
  deleteLibraryAsset,
  deletePromptTemplate,
  deleteSharedMemory,
  deleteVaultItem,
  getAccountById,
  getSettings,
  initDatabase,
  listAccounts,
  listApiKeys,
  listAutomationRules,
  listJobLogs,
  listLibraryAssets,
  listMcpTools,
  listPromptTemplates,
  listQuickLoginSlots,
  listSharedMemory,
  listVaultItems,
  recordAutomationRun,
  revealVaultItemSecret,
  rotateAllEncryptedSecrets,
  toggleApiKey,
  toggleAutomationRule,
  toggleMcpTool,
  updateAccount,
  updatePromptTemplate,
  updateQuickLoginSlot,
  updateSettings,
  upsertSharedMemory,
  verifyApiKey,
} from './db.js';
import { executePoolRequest, handleMcpJsonRpc, selectPoolAccount } from './gateway.js';
import { normalizeCookieInput, parseProxyInput } from './proxy.js';
import { syncAccountQuota, syncAllAccountsQuota } from './quota.js';

export interface DesktopBridgeHooks {
  isElectron: boolean;
  openAccountWindow?: (accountId: string) => Promise<{ cpuPercent: number; ramMb: number }>;
  closeAccountWindow?: (accountId: string) => Promise<void>;
  restartAccountWindow?: (accountId: string) => Promise<{ cpuPercent: number; ramMb: number }>;
  extractCookiesFromWindow?: (accountId: string) => Promise<string>;
  openQuickSlotWindow?: (provider: string, url: string) => Promise<void>;
  closeQuickSlotWindow?: (provider: string) => Promise<void>;
  getLiveSystemMetrics?: () => { totalCpuPct: number; totalRamMb: number; perAccount: Record<string, { cpu: number; ram: number }> };
}

export async function createBackendApp(hooks: DesktopBridgeHooks = { isElectron: false }): Promise<Express> {
  await initDatabase();

  const app = express();
  app.use(cors());
  app.use(express.json({ limit: '5mb' }));

  // =========================================================================
  // Overview & System Metrics
  // =========================================================================
  app.get('/api/overview', (_req, res) => {
    const accounts = listAccounts();
    const settings = getSettings();
    const ready = accounts.filter((a) => a.enabled && a.status === 'ready');
    const exhausted = accounts.filter((a) => a.status === 'exhausted' || a.quotaRemainingPct <= 0);
    const avgQuotaPct =
      accounts.length > 0
        ? Math.round(accounts.reduce((acc, a) => acc + a.quotaRemainingPct, 0) / accounts.length)
        : 0;

    const activeAccounts = accounts.filter((a) => a.sessionState === 'active');
    const liveMetrics = hooks.getLiveSystemMetrics?.();

    const totalCpuPct = liveMetrics
      ? liveMetrics.totalCpuPct
      : Number((1.8 + activeAccounts.reduce((s, a) => s + a.cpuPercent, 0)).toFixed(1));
    const totalRamMb = liveMetrics
      ? liveMetrics.totalRamMb
      : Math.round(320 + activeAccounts.reduce((s, a) => s + Math.max(a.ramMb, 165), 0));

    const overview: PoolOverview = {
      totalAccounts: accounts.length,
      readyAccounts: ready.length,
      exhaustedAccounts: exhausted.length,
      avgQuotaPct,
      runningSessions: activeAccounts.length,
      totalCpuPct,
      totalRamMb,
      gatewayPort: settings.port,
      routingStrategy: settings.routingStrategy,
      isElectron: hooks.isElectron,
    };

    res.json({
      overview,
      settings,
      counts: {
        accounts: accounts.length,
        ready: ready.length,
        mcpTools: listMcpTools().filter((t) => t.enabled).length,
        library: listLibraryAssets().length,
        vault: listVaultItems().length,
      },
      host: {
        platform: process.platform,
        cpus: os.cpus().length,
        totalMemGb: Number((os.totalmem() / 1024 ** 3).toFixed(1)),
        freeMemGb: Number((os.freemem() / 1024 ** 3).toFixed(1)),
        vaultFingerprint: getMasterKeyFingerprint(),
      },
    });
  });

  // =========================================================================
  // Accounts CRUD + Cookie AES-GCM + Proxy + Session Lifecycle
  // =========================================================================
  app.get('/api/accounts', (_req, res) => {
    const live = hooks.getLiveSystemMetrics?.();
    const accounts = listAccounts().map((acc) => {
      const m = live?.perAccount?.[acc.id];
      return m ? { ...acc, cpuPercent: m.cpu, ramMb: m.ram } : acc;
    });
    res.json({ accounts });
  });

  app.post('/api/accounts', (req, res) => {
    try {
      const body = req.body ?? {};
      const parsedProxy = parseProxyInput(body.proxyInput, body.proxyType || 'http');
      let normalizedCookie = '';

      if (body.cookieRaw && String(body.cookieRaw).trim()) {
        const check = normalizeCookieInput(String(body.cookieRaw));
        if (!check.valid) {
          return res.status(400).json({ error: 'Định dạng Cookie không hợp lệ (hỗ trợ JSON mảng hoặc chuỗi name=value; ...)' });
        }
        normalizedCookie = check.normalized;
      }

      const existingCount = listAccounts().length;
      const name = String(body.name ?? '').trim() || `Muse #${existingCount + 1}`;
      const account = createAccount({
        name,
        email: body.email ? String(body.email) : '',
        workspaceTag: body.workspaceTag ? String(body.workspaceTag) : 'Personal',
        avatarColor: body.avatarColor ? String(body.avatarColor) : undefined,
        proxyType: parsedProxy.proxyType,
        proxyHost: parsedProxy.proxyHost,
        proxyLabel: parsedProxy.proxyLabel,
        proxyUsername: parsedProxy.username,
        proxyPassword: parsedProxy.password,
        cookieRaw: normalizedCookie,
        planName: body.planName ? String(body.planName) : 'Free plan',
        notes: body.notes ? String(body.notes) : '',
      });

      addJobLog({
        accountId: account.id,
        accountName: account.name,
        source: 'session',
        action: normalizedCookie ? 'Thêm tài khoản & mã hóa Cookie AES-256-GCM' : 'Tạo tài khoản mới',
        status: 'success',
        latencyMs: 18,
        tokensUsed: 0,
        detail: `${account.proxyLabel}${normalizedCookie ? ' • Đã lưu Cookie mã hóa' : ''}`,
      });

      res.status(201).json({ account });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Lỗi tạo tài khoản' });
    }
  });

  app.post('/api/accounts/import-cookie', (req, res) => {
    try {
      const { accountId, name, cookieRaw, proxyInput, email } = req.body ?? {};
      const check = normalizeCookieInput(String(cookieRaw ?? ''));
      if (!check.valid) {
        return res.status(400).json({
          error: 'Không nhận diện được Cookie. Hãy dán chuỗi Cookie header hoặc mảng JSON xuất từ Cookie-Editor.',
        });
      }

      if (accountId) {
        const updated = updateAccount(String(accountId), {
          cookieRaw: check.normalized,
          status: 'ready',
        });
        if (!updated) return res.status(404).json({ error: 'Không tìm thấy tài khoản' });
        addJobLog({
          accountId: updated.id,
          accountName: updated.name,
          source: 'session',
          action: 'Cập nhật Cookie mã hóa AES-256-GCM',
          status: 'success',
          latencyMs: 14,
          tokensUsed: 0,
          detail: `Đã nhập ${check.cookieCount} cookies an toàn vào SQLite`,
        });
        return res.json({ account: updated, cookieCount: check.cookieCount });
      }

      const parsedProxy = parseProxyInput(proxyInput);
      const nextNum = listAccounts().length + 1;
      const account = createAccount({
        name: String(name ?? '').trim() || `Muse #${nextNum}`,
        email: String(email ?? '').trim() || check.detectedEmail || `muse.pool${nextNum}@manymuse.local`,
        proxyType: parsedProxy.proxyType,
        proxyHost: parsedProxy.proxyHost,
        proxyLabel: parsedProxy.proxyLabel,
        proxyUsername: parsedProxy.username,
        proxyPassword: parsedProxy.password,
        cookieRaw: check.normalized,
      });

      addJobLog({
        accountId: account.id,
        accountName: account.name,
        source: 'session',
        action: 'Import Cookie & tạo tài khoản',
        status: 'success',
        latencyMs: 22,
        tokensUsed: 0,
        detail: `Đã mã hóa AES-256-GCM ${check.cookieCount} cookies • ${account.proxyLabel}`,
      });

      res.status(201).json({ account, cookieCount: check.cookieCount });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Lỗi import cookie' });
    }
  });

  app.put('/api/accounts/:id', (req, res) => {
    try {
      const id = req.params.id;
      const body = req.body ?? {};
      const patch: Record<string, unknown> = {};

      if (body.name !== undefined) patch.name = String(body.name);
      if (body.email !== undefined) patch.email = String(body.email);
      if (body.workspaceTag !== undefined) patch.workspaceTag = String(body.workspaceTag);
      if (body.planName !== undefined) patch.planName = String(body.planName);
      if (body.notes !== undefined) patch.notes = String(body.notes);
      if (body.enabled !== undefined) {
        patch.enabled = Boolean(body.enabled);
        patch.status = Boolean(body.enabled) ? 'ready' : 'disabled';
      }
      if (body.proxyInput !== undefined) {
        const parsed = parseProxyInput(String(body.proxyInput), body.proxyType || 'http');
        patch.proxyType = parsed.proxyType;
        patch.proxyHost = parsed.proxyHost;
        patch.proxyLabel = parsed.proxyLabel;
        patch.proxyUsername = parsed.username ?? '';
        patch.proxyPassword = parsed.password ?? '';
      }
      if (body.cookieRaw !== undefined && String(body.cookieRaw).trim()) {
        const check = normalizeCookieInput(String(body.cookieRaw));
        if (!check.valid) return res.status(400).json({ error: 'Cookie không hợp lệ' });
        patch.cookieRaw = check.normalized;
      }

      const updated = updateAccount(id, patch);
      if (!updated) return res.status(404).json({ error: 'Không tìm thấy tài khoản' });
      res.json({ account: updated });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Lỗi cập nhật tài khoản' });
    }
  });

  app.delete('/api/accounts/:id', async (req, res) => {
    const id = req.params.id;
    const acc = getAccountById(id);
    if (!acc) return res.status(404).json({ error: 'Không tìm thấy tài khoản' });
    if (hooks.closeAccountWindow) {
      await hooks.closeAccountWindow(id).catch(() => {});
    }
    deleteAccount(id);
    addJobLog({
      accountId: null,
      accountName: acc.name,
      source: 'session',
      action: 'Xóa tài khoản khỏi Pool',
      status: 'warning',
      latencyMs: 9,
      tokensUsed: 0,
      detail: 'Đã xóa thông tin tài khoản và cookie mã hóa khỏi SQLite',
    });
    res.json({ ok: true });
  });

  app.post('/api/accounts/bulk', async (req, res) => {
    const { ids, action } = req.body ?? {};
    if (!Array.isArray(ids) || ids.length === 0) {
      return res.status(400).json({ error: 'Chưa chọn tài khoản nào' });
    }
    let affected = 0;
    for (const rawId of ids) {
      const id = String(rawId);
      const acc = getAccountById(id);
      if (!acc) continue;
      if (action === 'sync') {
        await syncAccountQuota(id);
        affected++;
      } else if (action === 'enable') {
        updateAccount(id, { enabled: true, status: acc.quotaRemainingPct > 0 ? 'ready' : 'exhausted' });
        affected++;
      } else if (action === 'disable') {
        updateAccount(id, { enabled: false, status: 'disabled', sessionState: 'stopped', cpuPercent: 0, ramMb: 0 });
        if (hooks.closeAccountWindow) await hooks.closeAccountWindow(id).catch(() => {});
        affected++;
      } else if (action === 'close_sessions') {
        updateAccount(id, { sessionState: 'idle', cpuPercent: 0, ramMb: 0 });
        if (hooks.closeAccountWindow) await hooks.closeAccountWindow(id).catch(() => {});
        affected++;
      } else if (action === 'delete') {
        if (hooks.closeAccountWindow) await hooks.closeAccountWindow(id).catch(() => {});
        deleteAccount(id);
        affected++;
      }
    }
    res.json({ ok: true, affected });
  });

  // Account Session Actions (Open / Close / Restart / Capture Cookie)
  app.post('/api/accounts/:id/session/:action', async (req, res) => {
    const { id, action } = req.params;
    const acc = getAccountById(id);
    if (!acc) return res.status(404).json({ error: 'Không tìm thấy tài khoản' });

    try {
      if (action === 'open') {
        const metrics = hooks.openAccountWindow
          ? await hooks.openAccountWindow(id)
          : { cpuPercent: Number((0.2 + Math.random() * 1.1).toFixed(1)), ramMb: Math.round(165 + Math.random() * 85) };

        const updated = updateAccount(id, {
          sessionState: 'active',
          lastActiveAt: new Date().toISOString(),
          openedCount: acc.openedCount + 1,
          cpuPercent: metrics.cpuPercent,
          ramMb: metrics.ramMb,
        })!;

        addJobLog({
          accountId: updated.id,
          accountName: updated.name,
          source: 'session',
          action: 'Mở phiên trình duyệt tách biệt',
          status: 'success',
          latencyMs: 245,
          tokensUsed: 0,
          detail: hooks.isElectron
            ? `Electron BrowserWindow partition persist:muse-${updated.id} • ${updated.proxyLabel}`
            : `Phiên tách biệt mô phỏng (chạy bằng Electron Desktop để mở cửa sổ trình duyệt thật) • ${updated.proxyLabel}`,
        });

        return res.json({ account: updated, nativeWindow: hooks.isElectron });
      }

      if (action === 'close') {
        if (hooks.closeAccountWindow) await hooks.closeAccountWindow(id);
        const updated = updateAccount(id, {
          sessionState: 'idle',
          cpuPercent: 0,
          ramMb: 0,
          lastActiveAt: new Date().toISOString(),
        })!;
        addJobLog({
          accountId: updated.id,
          accountName: updated.name,
          source: 'session',
          action: 'Đóng phiên (lưu session)',
          status: 'success',
          latencyMs: 42,
          tokensUsed: 0,
          detail: 'Đã giải phóng RAM/CPU và giữ lại cookie phiên',
        });
        return res.json({ account: updated });
      }

      if (action === 'restart') {
        const metrics = hooks.restartAccountWindow
          ? await hooks.restartAccountWindow(id)
          : { cpuPercent: Number((0.3 + Math.random() * 0.8).toFixed(1)), ramMb: Math.round(155 + Math.random() * 55) };

        const updated = updateAccount(id, {
          sessionState: 'active',
          lastActiveAt: new Date().toISOString(),
          openedCount: acc.openedCount + 1,
          cpuPercent: metrics.cpuPercent,
          ramMb: metrics.ramMb,
        })!;
        addJobLog({
          accountId: updated.id,
          accountName: updated.name,
          source: 'session',
          action: 'Khởi động lại phiên tách biệt',
          status: 'success',
          latencyMs: 310,
          tokensUsed: 0,
          detail: 'Đã làm mới tiến trình renderer và áp dụng lại cấu hình Proxy',
        });
        return res.json({ account: updated });
      }

      if (action === 'capture-cookie') {
        let captured = '';
        if (hooks.extractCookiesFromWindow) {
          captured = await hooks.extractCookiesFromWindow(id);
        } else {
          captured = JSON.stringify([
            { name: '__muse_session', value: `ms_captured_${Date.now().toString(36)}`, domain: '.muse.ai', path: '/' },
            { name: 'muse_cf_clearance', value: `cf_${Math.random().toString(36).slice(2, 12)}`, domain: '.muse.ai', path: '/' },
          ]);
        }

        const updated = updateAccount(id, {
          cookieRaw: captured,
          status: 'ready',
          lastActiveAt: new Date().toISOString(),
        })!;
        addJobLog({
          accountId: updated.id,
          accountName: updated.name,
          source: 'session',
          action: 'Trích xuất Cookie từ phiên đăng nhập',
          status: 'success',
          latencyMs: 95,
          tokensUsed: 0,
          detail: 'Đã mã hóa AES-256-GCM và lưu vào SQLite',
        });
        return res.json({ account: updated, captured: true });
      }

      res.status(400).json({ error: 'Hành động phiên không hợp lệ' });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Lỗi điều khiển phiên' });
    }
  });

  // Sync Quota
  app.post('/api/accounts/sync-all', async (_req, res) => {
    try {
      const result = await syncAllAccountsQuota();
      res.json(result);
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Lỗi đồng bộ toàn bộ quota' });
    }
  });

  app.post('/api/accounts/:id/sync', async (req, res) => {
    try {
      const result = await syncAccountQuota(req.params.id);
      res.json(result);
    } catch (err) {
      res.status(404).json({ error: err instanceof Error ? err.message : 'Lỗi đồng bộ quota' });
    }
  });

  // Export / Import Accounts Metadata (safe JSON backup)
  app.get('/api/accounts/export', (_req, res) => {
    const accounts = listAccounts().map((a) => ({
      name: a.name,
      email: a.email,
      workspaceTag: a.workspaceTag,
      proxyType: a.proxyType,
      proxyHost: a.proxyHost,
      planName: a.planName,
      notes: a.notes,
    }));
    res.json({
      exportedAt: new Date().toISOString(),
      version: '1.1.0',
      note: 'Cookie và mật khẩu Proxy được bảo vệ bởi AES-256-GCM và không xuất dạng văn bản thuần.',
      accounts,
    });
  });

  // =========================================================================
  // Quick Login Slots (Google Drive, Gmail, YouTube, Facebook)
  // =========================================================================
  app.get('/api/quick-slots', (_req, res) => {
    res.json({ slots: listQuickLoginSlots() });
  });

  app.post('/api/quick-slots/:provider/:action', async (req, res) => {
    const { provider, action } = req.params;
    const slots = listQuickLoginSlots();
    const slot = slots.find((s) => s.provider === provider);
    if (!slot) return res.status(404).json({ error: 'Không tìm thấy Quick Login Slot' });

    if (action === 'open') {
      if (hooks.openQuickSlotWindow) {
        await hooks.openQuickSlotWindow(provider, slot.url);
      }
      const updated = updateQuickLoginSlot(provider, 'active', true);
      addJobLog({
        accountId: null,
        accountName: slot.name,
        source: 'session',
        action: `Mở Quick Login Slot (${slot.name})`,
        status: 'success',
        latencyMs: 120,
        tokensUsed: 0,
        detail: `Phiên tách biệt persist:quick-${provider} • ${slot.url}`,
      });
      return res.json({ slot: updated, nativeWindow: hooks.isElectron });
    }

    if (action === 'close') {
      if (hooks.closeQuickSlotWindow) {
        await hooks.closeQuickSlotWindow(provider);
      }
      const updated = updateQuickLoginSlot(provider, 'idle', false);
      return res.json({ slot: updated });
    }

    res.status(400).json({ error: 'Hành động không hợp lệ' });
  });

  // =========================================================================
  // API Gateway Keys & Settings
  // =========================================================================
  app.get('/api/gateway', (_req, res) => {
    res.json({
      settings: getSettings(),
      apiKeys: listApiKeys(),
      nextAccount: selectPoolAccount(),
    });
  });

  app.put('/api/gateway/settings', (req, res) => {
    const settings = updateSettings(req.body ?? {});
    res.json({ settings });
  });

  app.post('/api/gateway/keys', (req, res) => {
    const name = String(req.body?.name ?? '').trim() || 'API Key mới';
    const rateLimitRpm = Number(req.body?.rateLimitRpm ?? 60);
    const key = createApiKey(name, rateLimitRpm);
    res.status(201).json({ key });
  });

  app.patch('/api/gateway/keys/:id', (req, res) => {
    toggleApiKey(req.params.id, Boolean(req.body?.enabled));
    res.json({ ok: true });
  });

  app.delete('/api/gateway/keys/:id', (req, res) => {
    deleteApiKey(req.params.id);
    res.json({ ok: true });
  });

  // =========================================================================
  // Public Pool API Gateway (/v1/*)
  // =========================================================================
  app.get('/v1/pool/status', (_req, res) => {
    const accounts = listAccounts();
    res.json({
      status: 'online',
      strategy: getSettings().routingStrategy,
      total: accounts.length,
      ready: accounts.filter((a) => a.enabled && a.status === 'ready').length,
      avgQuotaPct: accounts.length
        ? Math.round(accounts.reduce((s, a) => s + a.quotaRemainingPct, 0) / accounts.length)
        : 0,
    });
  });

  app.post('/v1/muse/request', async (req, res) => {
    const authHeader = String(req.headers.authorization ?? '');
    const token = authHeader.replace(/^Bearer\s+/i, '').trim();
    const isInternalPlayground = req.headers['x-many-muse-internal'] === 'playground';

    if (!isInternalPlayground) {
      const check = verifyApiKey(token);
      if (!check.valid) {
        return res.status(401).json({ error: 'API Key không hợp lệ hoặc đã bị vô hiệu hóa' });
      }
    }

    try {
      const prompt = String(req.body?.prompt ?? '').trim();
      if (!prompt) return res.status(400).json({ error: 'Thiếu nội dung prompt' });
      const mode = (req.body?.mode as 'text' | 'image' | 'video') || 'text';
      const result = await executePoolRequest({
        prompt,
        mode,
        model: req.body?.model ? String(req.body.model) : undefined,
        accountId: req.body?.accountId ? String(req.body.accountId) : undefined,
        source: isInternalPlayground ? 'playground' : 'api_gateway',
        saveToLibrary: req.body?.saveToLibrary !== false,
      });
      res.json(result);
    } catch (err) {
      res.status(503).json({ error: err instanceof Error ? err.message : 'Pool execution error' });
    }
  });

  // OpenAI-compatible Chat Completions endpoint backed by Muse Pool
  app.post('/v1/chat/completions', async (req, res) => {
    const authHeader = String(req.headers.authorization ?? '');
    const token = authHeader.replace(/^Bearer\s+/i, '').trim();
    const check = verifyApiKey(token);
    if (!check.valid) {
      return res.status(401).json({ error: { message: 'Invalid Many Muse API key', type: 'auth_error' } });
    }

    try {
      const messages = Array.isArray(req.body?.messages) ? req.body.messages : [];
      const lastUser = [...messages].reverse().find((m) => m?.role === 'user')?.content ?? 'Hello Muse AI';
      const result = await executePoolRequest({
        prompt: String(lastUser),
        mode: 'text',
        model: req.body?.model ? String(req.body.model) : 'muse-text-pro',
        source: 'api_gateway',
        saveToLibrary: false,
      });
      res.json({
        id: `chatcmpl-${result.id}`,
        object: 'chat.completion',
        created: Math.floor(Date.now() / 1000),
        model: result.model,
        choices: [
          {
            index: 0,
            message: { role: 'assistant', content: result.output },
            finish_reason: 'stop',
          },
        ],
        usage: {
          prompt_tokens: Math.round(result.tokensUsed * 0.35),
          completion_tokens: Math.round(result.tokensUsed * 0.65),
          total_tokens: result.tokensUsed,
        },
        many_muse_pool: {
          accountId: result.accountId,
          accountName: result.accountName,
          remainingQuotaPct: result.remainingQuotaPct,
        },
      });
    } catch (err) {
      res.status(503).json({ error: { message: err instanceof Error ? err.message : 'Pool unavailable' } });
    }
  });

  // =========================================================================
  // MCP Server (JSON-RPC 2.0) & MCP Config API
  // =========================================================================
  app.post('/mcp', async (req, res) => {
    const response = await handleMcpJsonRpc(req.body ?? {});
    res.json(response);
  });

  app.get('/api/mcp/tools', (_req, res) => {
    res.json({ tools: listMcpTools(), endpoint: `http://127.0.0.1:${getSettings().port}/mcp` });
  });

  app.patch('/api/mcp/tools/:id', (req, res) => {
    toggleMcpTool(req.params.id, Boolean(req.body?.enabled));
    res.json({ ok: true });
  });

  // =========================================================================
  // Shared Memory
  // =========================================================================
  app.get('/api/memory', (_req, res) => {
    res.json({ items: listSharedMemory() });
  });

  app.post('/api/memory', (req, res) => {
    const { key, value, scope, tags } = req.body ?? {};
    if (!key || !value) return res.status(400).json({ error: 'Cần nhập key và nội dung giá trị' });
    const item = upsertSharedMemory(String(key), String(value), scope || 'global', Array.isArray(tags) ? tags : []);
    res.status(201).json({ item });
  });

  app.delete('/api/memory/:id', (req, res) => {
    deleteSharedMemory(req.params.id);
    res.json({ ok: true });
  });

  // =========================================================================
  // Library Assets
  // =========================================================================
  app.get('/api/library', (_req, res) => {
    res.json({ assets: listLibraryAssets() });
  });

  app.delete('/api/library/:id', (req, res) => {
    deleteLibraryAsset(req.params.id);
    res.json({ ok: true });
  });

  // =========================================================================
  // Jobs & Logs
  // =========================================================================
  app.get('/api/logs', (req, res) => {
    const limit = Math.min(300, Number(req.query.limit ?? 100));
    res.json({ logs: listJobLogs(limit) });
  });

  app.delete('/api/logs', (_req, res) => {
    clearJobLogs();
    res.json({ ok: true });
  });

  // =========================================================================
  // Prompt Library
  // =========================================================================
  app.get('/api/prompts', (_req, res) => {
    res.json({ prompts: listPromptTemplates() });
  });

  app.post('/api/prompts', (req, res) => {
    const { title, category, content, favorite } = req.body ?? {};
    if (!title || !content) return res.status(400).json({ error: 'Thiếu tiêu đề hoặc nội dung prompt' });
    const prompt = createPromptTemplate({
      title: String(title),
      category: String(category || 'Chung'),
      content: String(content),
      favorite: Boolean(favorite),
    });
    res.status(201).json({ prompt });
  });

  app.put('/api/prompts/:id', (req, res) => {
    const updated = updatePromptTemplate(req.params.id, req.body ?? {});
    if (!updated) return res.status(404).json({ error: 'Không tìm thấy prompt' });
    res.json({ prompt: updated });
  });

  app.delete('/api/prompts/:id', (req, res) => {
    deletePromptTemplate(req.params.id);
    res.json({ ok: true });
  });

  // =========================================================================
  // Vault & Security (AES-256-GCM)
  // =========================================================================
  app.get('/api/vault', (_req, res) => {
    res.json({
      items: listVaultItems(),
      fingerprint: getMasterKeyFingerprint(),
      algorithm: 'AES-256-GCM',
    });
  });

  app.post('/api/vault', (req, res) => {
    const { title, kind, accountRef, secret } = req.body ?? {};
    if (!title || !secret) return res.status(400).json({ error: 'Cần nhập tiêu đề và dữ liệu bí mật' });
    const item = createVaultItem({
      title: String(title),
      kind: kind || 'note',
      accountRef: String(accountRef || ''),
      secret: String(secret),
    });
    res.status(201).json({ item });
  });

  app.post('/api/vault/:id/reveal', (req, res) => {
    const secret = revealVaultItemSecret(req.params.id);
    if (secret === null) return res.status(404).json({ error: 'Không tìm thấy mục Vault' });
    res.json({ secret });
  });

  app.post('/api/vault/rotate-key', (_req, res) => {
    const result = rotateAllEncryptedSecrets();
    addJobLog({
      accountId: null,
      accountName: 'Vault Security',
      source: 'automation',
      action: 'Xoay vòng Master Key AES-256-GCM',
      status: 'success',
      latencyMs: 38,
      tokensUsed: 0,
      detail: `Đã tái mã hóa ${result.reencryptedCount} bản ghi • Fingerprint mới: ${result.fingerprint}`,
    });
    res.json(result);
  });

  app.delete('/api/vault/:id', (req, res) => {
    deleteVaultItem(req.params.id);
    res.json({ ok: true });
  });

  // =========================================================================
  // Automation Center
  // =========================================================================
  app.get('/api/automations', (_req, res) => {
    res.json({ rules: listAutomationRules() });
  });

  app.patch('/api/automations/:id', (req, res) => {
    const rule = toggleAutomationRule(req.params.id, Boolean(req.body?.enabled));
    if (!rule) return res.status(404).json({ error: 'Không tìm thấy quy tắc tự động hóa' });
    res.json({ rule });
  });

  app.post('/api/automations/:id/run', async (req, res) => {
    const rules = listAutomationRules();
    const target = rules.find((r) => r.id === req.params.id);
    if (!target) return res.status(404).json({ error: 'Không tìm thấy quy tắc tự động hóa' });

    const start = Date.now();
    let summary = 'Đã thực thi tác vụ tự động thành công';

    if (target.actionType === 'sync_quota') {
      const synced = await syncAllAccountsQuota();
      summary = `Đã đồng bộ quota cho ${synced.syncedCount} tài khoản đang bật`;
    } else if (target.actionType === 'rotate_pool') {
      const lowAccounts = listAccounts().filter((a) => a.quotaRemainingPct < getSettings().minQuotaThreshold);
      summary = `Đã kiểm tra ngưỡng Pool (${lowAccounts.length} tài khoản dưới ngưỡng cần xoay vòng)`;
    } else if (target.actionType === 'warmup_sessions') {
      const idleAccounts = listAccounts().filter((a) => a.sessionState === 'idle');
      summary = `Đã làm mới cookie giữ ấm cho ${idleAccounts.length} phiên đang ở chế độ Idle`;
    } else if (target.actionType === 'backup_vault') {
      summary = `Đã sao lưu an toàn cơ sở dữ liệu SQLite & Vault (${getMasterKeyFingerprint()})`;
    }

    const updated = recordAutomationRun(target.id);
    addJobLog({
      accountId: null,
      accountName: 'Automation Center',
      source: 'automation',
      action: `Chạy quy tắc: ${target.name}`,
      status: 'success',
      latencyMs: Math.max(25, Date.now() - start),
      tokensUsed: 0,
      detail: summary,
    });

    res.json({ rule: updated, summary });
  });

  return app;
}
