export type AccountStatus = 'ready' | 'exhausted' | 'disabled' | 'error';
export type SessionState = 'active' | 'idle' | 'stopped';
export type ProxyType = 'system' | 'http' | 'https' | 'socks5';
export type RoutingStrategy = 'highest_quota' | 'round_robin' | 'least_used';

export interface MuseAccount {
  id: string;
  name: string;
  email: string;
  workspaceTag: string;
  avatarColor: string;
  status: AccountStatus;
  sessionState: SessionState;
  enabled: boolean;

  // Proxy settings
  proxyType: ProxyType;
  proxyHost: string;
  proxyLabel: string;
  hasProxyAuth: boolean;

  // Cookie security metadata (never expose raw plaintext in list responses)
  hasCookie: boolean;
  cookieUpdatedAt: string | null;
  cookieEncryption: string; // e.g. 'AES-256-GCM'

  // Quota metrics (Photo 1)
  planName: string;
  quotaRemainingPct: number; // 0-100
  weeklyResetLabel: string;
  reqCount: number;
  imgCount: number;
  vidCount: number;
  tokensUsedPct: number; // 0-100
  tokensLeftLabel: string;

  // Desktop Session metrics (Photo 2)
  lastActiveAt: string | null;
  openedCount: number;
  cpuPercent: number;
  ramMb: number;

  notes: string;
  createdAt: string;
  updatedAt: string;
}

export interface QuickLoginSlot {
  id: string;
  provider: 'gdrive' | 'gmail' | 'youtube' | 'facebook';
  name: string;
  url: string;
  description: string;
  sessionState: SessionState;
  lastActiveAt: string | null;
  openedCount: number;
}

export interface ApiKeyRecord {
  id: string;
  name: string;
  keyPrefix: string;
  rawKey?: string; // only returned on creation
  enabled: boolean;
  rateLimitRpm: number;
  totalRequests: number;
  lastUsedAt: string | null;
  createdAt: string;
}

export interface McpToolConfig {
  id: string;
  name: string;
  description: string;
  category: string;
  enabled: boolean;
  callCount: number;
  lastCalledAt: string | null;
}

export interface SharedMemoryItem {
  id: string;
  key: string;
  value: string;
  scope: 'global' | 'pool' | 'mcp';
  tags: string[];
  updatedAt: string;
}

export interface LibraryAsset {
  id: string;
  accountId: string;
  accountName: string;
  title: string;
  type: 'image' | 'video' | 'text';
  prompt: string;
  model: string;
  sizeLabel: string;
  previewUrl: string;
  createdAt: string;
}

export interface JobLog {
  id: string;
  accountId: string | null;
  accountName: string;
  source: 'api_gateway' | 'playground' | 'mcp' | 'sync' | 'session' | 'automation';
  action: string;
  status: 'success' | 'warning' | 'error' | 'running';
  latencyMs: number;
  tokensUsed: number;
  detail: string;
  createdAt: string;
}

export interface PromptTemplate {
  id: string;
  title: string;
  category: string;
  content: string;
  variables: string[];
  favorite: boolean;
  usageCount: number;
  updatedAt: string;
}

export interface VaultItem {
  id: string;
  title: string;
  kind: 'cookie' | 'proxy' | 'api_secret' | 'note';
  accountRef: string;
  algorithm: string;
  maskedPreview: string;
  createdAt: string;
  updatedAt: string;
}

export interface AutomationRule {
  id: string;
  name: string;
  description: string;
  triggerType: 'interval' | 'quota_threshold' | 'startup' | 'manual';
  scheduleLabel: string;
  actionType: 'sync_quota' | 'rotate_pool' | 'warmup_sessions' | 'backup_vault';
  enabled: boolean;
  runCount: number;
  lastRunAt: string | null;
}

export interface PoolOverview {
  totalAccounts: number;
  readyAccounts: number;
  exhaustedAccounts: number;
  avgQuotaPct: number;
  runningSessions: number;
  totalCpuPct: number;
  totalRamMb: number;
  gatewayPort: number;
  routingStrategy: RoutingStrategy;
  isElectron: boolean;
}

export interface GatewaySettings {
  port: number;
  routingStrategy: RoutingStrategy;
  autoFailover: boolean;
  minQuotaThreshold: number;
  defaultProxyUrl: string;
  userEmail: string;
  theme: 'light' | 'dark';
}
