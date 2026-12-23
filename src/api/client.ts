import type {
  ApiKeyRecord,
  AutomationRule,
  GatewaySettings,
  JobLog,
  LibraryAsset,
  McpToolConfig,
  MuseAccount,
  PoolOverview,
  PromptTemplate,
  QuickLoginSlot,
  SharedMemoryItem,
  VaultItem,
} from '../../shared/types';

function getApiBase(): string {
  if (typeof window !== 'undefined') {
    const params = new URLSearchParams(window.location.search);
    const port = params.get('apiPort');
    if (port) return `http://127.0.0.1:${port}`;
  }
  return '';
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`${getApiBase()}${path}`, {
    ...init,
    headers: {
      'Content-Type': 'application/json',
      ...(init?.headers ?? {}),
    },
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.error || data.message || `HTTP ${res.status}`);
  }
  return data as T;
}

export interface OverviewResponse {
  overview: PoolOverview;
  settings: GatewaySettings;
  counts: {
    accounts: number;
    ready: number;
    mcpTools: number;
    library: number;
    vault: number;
  };
  host: {
    platform: string;
    cpus: number;
    totalMemGb: number;
    freeMemGb: number;
    vaultFingerprint: string;
  };
}

export const api = {
  getOverview: () => request<OverviewResponse>('/api/overview'),

  // Accounts
  listAccounts: () => request<{ accounts: MuseAccount[] }>('/api/accounts'),
  createAccount: (payload: Record<string, unknown>) =>
    request<{ account: MuseAccount }>('/api/accounts', { method: 'POST', body: JSON.stringify(payload) }),
  updateAccount: (id: string, payload: Record<string, unknown>) =>
    request<{ account: MuseAccount }>(`/api/accounts/${id}`, { method: 'PUT', body: JSON.stringify(payload) }),
  deleteAccount: (id: string) => request<{ ok: boolean }>(`/api/accounts/${id}`, { method: 'DELETE' }),
  importCookie: (payload: Record<string, unknown>) =>
    request<{ account: MuseAccount; cookieCount: number }>('/api/accounts/import-cookie', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  syncAllAccounts: () => request<{ syncedCount: number }>('/api/accounts/sync-all', { method: 'POST' }),
  syncAccount: (id: string) =>
    request<{ account: MuseAccount; message: string; latencyMs: number }>(`/api/accounts/${id}/sync`, {
      method: 'POST',
    }),
  sessionAction: (id: string, action: 'open' | 'close' | 'restart' | 'capture-cookie') =>
    request<{ account: MuseAccount; nativeWindow?: boolean; captured?: boolean }>(
      `/api/accounts/${id}/session/${action}`,
      { method: 'POST' },
    ),
  bulkAccountAction: (ids: string[], action: 'sync' | 'enable' | 'disable' | 'close_sessions' | 'delete') =>
    request<{ ok: boolean; affected: number }>('/api/accounts/bulk', {
      method: 'POST',
      body: JSON.stringify({ ids, action }),
    }),
  exportAccounts: () => request<Record<string, unknown>>('/api/accounts/export'),

  // Quick Login Slots
  listQuickSlots: () => request<{ slots: QuickLoginSlot[] }>('/api/quick-slots'),
  quickSlotAction: (provider: string, action: 'open' | 'close') =>
    request<{ slot: QuickLoginSlot; nativeWindow?: boolean }>(`/api/quick-slots/${provider}/${action}`, {
      method: 'POST',
    }),

  // API Gateway
  getGateway: () =>
    request<{ settings: GatewaySettings; apiKeys: ApiKeyRecord[]; nextAccount: MuseAccount | null }>('/api/gateway'),
  updateGatewaySettings: (patch: Partial<GatewaySettings>) =>
    request<{ settings: GatewaySettings }>('/api/gateway/settings', {
      method: 'PUT',
      body: JSON.stringify(patch),
    }),
  createApiKey: (name: string, rateLimitRpm: number) =>
    request<{ key: ApiKeyRecord }>('/api/gateway/keys', {
      method: 'POST',
      body: JSON.stringify({ name, rateLimitRpm }),
    }),
  toggleApiKey: (id: string, enabled: boolean) =>
    request<{ ok: boolean }>(`/api/gateway/keys/${id}`, {
      method: 'PATCH',
      body: JSON.stringify({ enabled }),
    }),
  deleteApiKey: (id: string) => request<{ ok: boolean }>(`/api/gateway/keys/${id}`, { method: 'DELETE' }),

  // Playground / Pool Request
  runPlayground: (payload: { prompt: string; mode: 'text' | 'image' | 'video'; accountId?: string; model?: string }) =>
    request<{
      id: string;
      accountId: string;
      accountName: string;
      proxyLabel: string;
      mode: string;
      model: string;
      output: string;
      tokensUsed: number;
      latencyMs: number;
      remainingQuotaPct: number;
    }>('/v1/muse/request', {
      method: 'POST',
      headers: { 'x-many-muse-internal': 'playground' },
      body: JSON.stringify(payload),
    }),

  // MCP
  listMcpTools: () => request<{ tools: McpToolConfig[]; endpoint: string }>('/api/mcp/tools'),
  toggleMcpTool: (id: string, enabled: boolean) =>
    request<{ ok: boolean }>(`/api/mcp/tools/${id}`, { method: 'PATCH', body: JSON.stringify({ enabled }) }),
  callMcpRpc: (method: string, params?: Record<string, unknown>) =>
    request<Record<string, unknown>>('/mcp', {
      method: 'POST',
      body: JSON.stringify({ jsonrpc: '2.0', id: Date.now(), method, params }),
    }),

  // Shared Memory
  listMemory: () => request<{ items: SharedMemoryItem[] }>('/api/memory'),
  upsertMemory: (payload: { key: string; value: string; scope: SharedMemoryItem['scope']; tags: string[] }) =>
    request<{ item: SharedMemoryItem }>('/api/memory', { method: 'POST', body: JSON.stringify(payload) }),
  deleteMemory: (id: string) => request<{ ok: boolean }>(`/api/memory/${id}`, { method: 'DELETE' }),

  // Library
  listLibrary: () => request<{ assets: LibraryAsset[] }>('/api/library'),
  deleteLibraryAsset: (id: string) => request<{ ok: boolean }>(`/api/library/${id}`, { method: 'DELETE' }),

  // Logs
  listLogs: (limit = 120) => request<{ logs: JobLog[] }>(`/api/logs?limit=${limit}`),
  clearLogs: () => request<{ ok: boolean }>('/api/logs', { method: 'DELETE' }),

  // Prompts
  listPrompts: () => request<{ prompts: PromptTemplate[] }>('/api/prompts'),
  createPrompt: (payload: { title: string; category: string; content: string; favorite?: boolean }) =>
    request<{ prompt: PromptTemplate }>('/api/prompts', { method: 'POST', body: JSON.stringify(payload) }),
  updatePrompt: (id: string, payload: Record<string, unknown>) =>
    request<{ prompt: PromptTemplate }>(`/api/prompts/${id}`, { method: 'PUT', body: JSON.stringify(payload) }),
  deletePrompt: (id: string) => request<{ ok: boolean }>(`/api/prompts/${id}`, { method: 'DELETE' }),

  // Vault
  listVault: () => request<{ items: VaultItem[]; fingerprint: string; algorithm: string }>('/api/vault'),
  createVaultItem: (payload: { title: string; kind: VaultItem['kind']; accountRef: string; secret: string }) =>
    request<{ item: VaultItem }>('/api/vault', { method: 'POST', body: JSON.stringify(payload) }),
  revealVaultSecret: (id: string) => request<{ secret: string }>(`/api/vault/${id}/reveal`, { method: 'POST' }),
  rotateVaultKey: () => request<{ fingerprint: string; reencryptedCount: number }>('/api/vault/rotate-key', { method: 'POST' }),
  deleteVaultItem: (id: string) => request<{ ok: boolean }>(`/api/vault/${id}`, { method: 'DELETE' }),

  // Automation
  listAutomations: () => request<{ rules: AutomationRule[] }>('/api/automations'),
  toggleAutomation: (id: string, enabled: boolean) =>
    request<{ rule: AutomationRule }>(`/api/automations/${id}`, { method: 'PATCH', body: JSON.stringify({ enabled }) }),
  runAutomation: (id: string) =>
    request<{ rule: AutomationRule; summary: string }>(`/api/automations/${id}/run`, { method: 'POST' }),
};
