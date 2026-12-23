import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import initSqlJs, { type Database, type SqlValue } from 'sql.js';
import type {
  ApiKeyRecord,
  AutomationRule,
  GatewaySettings,
  JobLog,
  LibraryAsset,
  McpToolConfig,
  MuseAccount,
  PromptTemplate,
  QuickLoginSlot,
  RoutingStrategy,
  SharedMemoryItem,
  VaultItem,
} from '../shared/types.js';
import {
  decryptSecret,
  encryptSecret,
  getDataDir,
  maskSecret,
  rotateMasterKeyOnDisk,
} from './crypto.js';

let dbInstance: Database | null = null;
let dbFilePath = '';

function uid(prefix: string): string {
  return `${prefix}_${crypto.randomBytes(6).toString('hex')}`;
}

function nowIso(): string {
  return new Date().toISOString();
}

export async function initDatabase(): Promise<Database> {
  if (dbInstance) return dbInstance;

  const SQL = await initSqlJs();
  dbFilePath = path.join(getDataDir(), 'many-muse.sqlite');

  if (fs.existsSync(dbFilePath)) {
    const buffer = fs.readFileSync(dbFilePath);
    dbInstance = new SQL.Database(buffer);
  } else {
    dbInstance = new SQL.Database();
  }

  createSchema(dbInstance);
  seedInitialDataIfEmpty(dbInstance);
  persistDatabase();

  return dbInstance;
}

export function getDb(): Database {
  if (!dbInstance) {
    throw new Error('Cơ sở dữ liệu SQLite chưa được khởi tạo');
  }
  return dbInstance;
}

export function persistDatabase(): void {
  if (!dbInstance || !dbFilePath) return;
  const data = dbInstance.export();
  const tmpPath = `${dbFilePath}.tmp`;
  fs.writeFileSync(tmpPath, Buffer.from(data));
  fs.renameSync(tmpPath, dbFilePath);
}

function queryAll<T = Record<string, SqlValue>>(sql: string, params: SqlValue[] = []): T[] {
  const db = getDb();
  const stmt = db.prepare(sql);
  stmt.bind(params);
  const rows: T[] = [];
  while (stmt.step()) {
    rows.push(stmt.getAsObject() as T);
  }
  stmt.free();
  return rows;
}

function queryOne<T = Record<string, SqlValue>>(sql: string, params: SqlValue[] = []): T | null {
  const rows = queryAll<T>(sql, params);
  return rows.length > 0 ? rows[0] : null;
}

function execRun(sql: string, params: SqlValue[] = []): void {
  const db = getDb();
  db.run(sql, params);
  persistDatabase();
}

function createSchema(db: Database): void {
  db.exec(`
    CREATE TABLE IF NOT EXISTS accounts (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      email TEXT DEFAULT '',
      workspace_tag TEXT DEFAULT 'Personal',
      avatar_color TEXT DEFAULT '#10B981',
      status TEXT DEFAULT 'ready',
      session_state TEXT DEFAULT 'stopped',
      enabled INTEGER DEFAULT 1,
      proxy_type TEXT DEFAULT 'system',
      proxy_host TEXT DEFAULT '',
      proxy_label TEXT DEFAULT 'Proxy hệ thống (US • Tự động)',
      encrypted_proxy_auth TEXT DEFAULT '',
      encrypted_cookie TEXT DEFAULT '',
      cookie_updated_at TEXT,
      plan_name TEXT DEFAULT 'Free plan',
      quota_remaining_pct INTEGER DEFAULT 100,
      weekly_reset_label TEXT DEFAULT 'Weekly limit resets on Dec 30',
      req_count INTEGER DEFAULT 0,
      img_count INTEGER DEFAULT 0,
      vid_count INTEGER DEFAULT 0,
      tokens_used_pct INTEGER DEFAULT 0,
      tokens_left_label TEXT DEFAULT '1B tokens left',
      last_active_at TEXT,
      opened_count INTEGER DEFAULT 0,
      cpu_percent REAL DEFAULT 0,
      ram_mb INTEGER DEFAULT 0,
      notes TEXT DEFAULT '',
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS quick_login_slots (
      id TEXT PRIMARY KEY,
      provider TEXT NOT NULL UNIQUE,
      name TEXT NOT NULL,
      url TEXT NOT NULL,
      description TEXT NOT NULL,
      session_state TEXT DEFAULT 'stopped',
      last_active_at TEXT,
      opened_count INTEGER DEFAULT 0
    );

    CREATE TABLE IF NOT EXISTS api_keys (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      key_prefix TEXT NOT NULL,
      encrypted_key TEXT NOT NULL,
      key_hash TEXT NOT NULL UNIQUE,
      enabled INTEGER DEFAULT 1,
      rate_limit_rpm INTEGER DEFAULT 60,
      total_requests INTEGER DEFAULT 0,
      last_used_at TEXT,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS mcp_tools (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL UNIQUE,
      description TEXT NOT NULL,
      category TEXT NOT NULL,
      enabled INTEGER DEFAULT 1,
      call_count INTEGER DEFAULT 0,
      last_called_at TEXT
    );

    CREATE TABLE IF NOT EXISTS shared_memory (
      id TEXT PRIMARY KEY,
      mem_key TEXT NOT NULL UNIQUE,
      mem_value TEXT NOT NULL,
      scope TEXT DEFAULT 'global',
      tags_json TEXT DEFAULT '[]',
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS library_assets (
      id TEXT PRIMARY KEY,
      account_id TEXT NOT NULL,
      account_name TEXT NOT NULL,
      title TEXT NOT NULL,
      asset_type TEXT NOT NULL,
      prompt TEXT NOT NULL,
      model TEXT NOT NULL,
      size_label TEXT NOT NULL,
      preview_url TEXT DEFAULT '',
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS jobs_logs (
      id TEXT PRIMARY KEY,
      account_id TEXT,
      account_name TEXT NOT NULL,
      source TEXT NOT NULL,
      action TEXT NOT NULL,
      status TEXT NOT NULL,
      latency_ms INTEGER DEFAULT 0,
      tokens_used INTEGER DEFAULT 0,
      detail TEXT DEFAULT '',
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS prompt_templates (
      id TEXT PRIMARY KEY,
      title TEXT NOT NULL,
      category TEXT NOT NULL,
      content TEXT NOT NULL,
      variables_json TEXT DEFAULT '[]',
      favorite INTEGER DEFAULT 0,
      usage_count INTEGER DEFAULT 0,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS vault_items (
      id TEXT PRIMARY KEY,
      title TEXT NOT NULL,
      kind TEXT NOT NULL,
      account_ref TEXT DEFAULT '',
      encrypted_secret TEXT NOT NULL,
      masked_preview TEXT NOT NULL,
      algorithm TEXT DEFAULT 'AES-256-GCM',
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS automation_rules (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      description TEXT NOT NULL,
      trigger_type TEXT NOT NULL,
      schedule_label TEXT NOT NULL,
      action_type TEXT NOT NULL,
      enabled INTEGER DEFAULT 1,
      run_count INTEGER DEFAULT 0,
      last_run_at TEXT
    );

    CREATE TABLE IF NOT EXISTS settings (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL
    );
  `);
}

function seedInitialDataIfEmpty(db: Database): void {
  const countRes = db.exec('SELECT COUNT(*) as cnt FROM accounts');
  const existingAccounts = Number(countRes[0]?.values?.[0]?.[0] ?? 0);
  if (existingAccounts > 0) return;

  const now = nowIso();
  const sampleCookieEncrypted = encryptSecret(
    JSON.stringify([
      { name: '__muse_session', value: 'ms_live_demo_session_token_9821', domain: '.muse.ai', path: '/' },
      { name: 'muse_uid', value: 'usr_demo_001', domain: '.muse.ai', path: '/' },
    ]),
  );

  // Seed 8 Muse AI accounts matching Photo 1 & Photo 2
  const avatarColors = ['#10B981', '#3B82F6', '#0EA5E9', '#14B8A6', '#6366F1', '#F59E0B', '#EC4899', '#10B981'];
  for (let i = 8; i >= 1; i--) {
    const isOne = i === 1;
    const isTwo = i === 2;
    const id = `acc_muse_${i}`;
    const createdAt = new Date(Date.now() - (9 - i) * 3600_000).toISOString();
    const lastActive = isOne
      ? new Date(Date.now() - 20_000).toISOString()
      : isTwo
        ? new Date(Date.now() - 600_000).toISOString()
        : new Date(Date.now() - i * 1800_000).toISOString();

    db.run(
      `INSERT INTO accounts (
        id, name, email, workspace_tag, avatar_color, status, session_state, enabled,
        proxy_type, proxy_host, proxy_label, encrypted_proxy_auth, encrypted_cookie, cookie_updated_at,
        plan_name, quota_remaining_pct, weekly_reset_label, req_count, img_count, vid_count,
        tokens_used_pct, tokens_left_label, last_active_at, opened_count, cpu_percent, ram_mb,
        notes, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        id,
        `Muse #${i}`,
        `muse.pool${i}@manymuse.local`,
        i <= 2 ? 'Personal' : 'Pool Worker',
        avatarColors[(i - 1) % avatarColors.length],
        'ready',
        isOne ? 'active' : isTwo ? 'idle' : 'stopped',
        1,
        'system',
        '',
        'Proxy hệ thống (US • Tự động)',
        '',
        sampleCookieEncrypted,
        createdAt,
        'Free plan',
        isOne ? 76 : 100,
        isOne ? 'Weekly limit resets on Dec 29' : 'Weekly limit resets on Dec 30',
        isOne ? 2 : 0,
        0,
        isOne ? 2 : 0,
        0,
        '1B tokens left',
        lastActive,
        isOne ? 6 : isTwo ? 2 : 1,
        isOne ? 0.4 : 0,
        isOne ? 190 : 0,
        isOne ? 'Tài khoản chính đang chạy phiên trực tiếp' : 'Sẵn sàng nhận request từ Pool API',
        createdAt,
        now,
      ],
    );
  }

  // Seed 4 Quick Login Slots (Photo 2)
  const slots = [
    ['slot_gdrive', 'gdrive', 'Google Drive', 'https://drive.google.com', 'Phiên tách biệt • Lưu trữ & đồng bộ tài nguyên', 'stopped', null, 3],
    ['slot_gmail', 'gmail', 'Gmail', 'https://mail.google.com', 'Phiên tách biệt • Nhận OTP & quản lý tài khoản', 'stopped', null, 5],
    ['slot_youtube', 'youtube', 'YouTube', 'https://studio.youtube.com', 'Phiên tách biệt • Quản lý kênh & xuất bản video', 'stopped', null, 2],
    ['slot_facebook', 'facebook', 'Facebook', 'https://www.facebook.com', 'Phiên tách biệt • Đăng tải & quảng bá nội dung', 'stopped', null, 1],
  ];
  for (const s of slots) {
    db.run(
      `INSERT INTO quick_login_slots (id, provider, name, url, description, session_state, last_active_at, opened_count)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      s,
    );
  }

  // Seed default Local API Key
  const defaultRawKey = 'mm_live_pool_9a8f4c2e1b7d6053a1f9c8e2';
  const defaultKeyHash = crypto.createHash('sha256').update(defaultRawKey).digest('hex');
  db.run(
    `INSERT INTO api_keys (id, name, key_prefix, encrypted_key, key_hash, enabled, rate_limit_rpm, total_requests, last_used_at, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      'key_default_local',
      'Local Dev & Cursor Gateway Key',
      'mm_live_pool_9a8f...',
      encryptSecret(defaultRawKey),
      defaultKeyHash,
      1,
      120,
      48,
      now,
      now,
    ],
  );

  // Seed 6 MCP Tools (matching badge 6 in Photo 1)
  const mcpTools = [
    ['mcp_list', 'muse_list_accounts', 'Liệt kê danh sách tài khoản Muse AI, trạng thái phiên và phần trăm quota còn lại.', 'Pool', 1, 24],
    ['mcp_pick', 'muse_pick_best_account', 'Tự động chọn tài khoản Muse AI tối ưu theo chiến lược định tuyến của Pool.', 'Routing', 1, 19],
    ['mcp_sync', 'muse_sync_quota', 'Đồng bộ lại hạn mức tuần, token bổ sung và trạng thái cookie của tài khoản.', 'Quota', 1, 14],
    ['mcp_run', 'muse_generate_media', 'Gửi yêu cầu tạo nội dung (văn bản, hình ảnh, video) qua Pool API Gateway.', 'Generation', 1, 11],
    ['mcp_mem_get', 'muse_shared_memory_get', 'Đọc ngữ cảnh dùng chung từ Bộ nhớ chung để giữ phong cách nhất quán giữa các tài khoản.', 'Memory', 1, 31],
    ['mcp_mem_set', 'muse_shared_memory_set', 'Ghi hoặc cập nhật ngữ cảnh mới vào Bộ nhớ chung của toàn bộ Pool.', 'Memory', 1, 9],
  ];
  for (const t of mcpTools) {
    db.run(
      `INSERT INTO mcp_tools (id, name, description, category, enabled, call_count, last_called_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
      [...t, now],
    );
  }

  // Seed Shared Memory
  const memories = [
    ['mem_brand', 'brand_voice', 'Phong cách tối giản, hiện đại, ánh sáng studio dịu nhẹ, tông màu trung tính sang trọng.', 'global', '["brand","style"]'],
    ['mem_ratio', 'default_video_spec', '16:9 • 24fps • thời lượng 8 giây • chuyển động mượt cinematic.', 'pool', '["video","preset"]'],
    ['mem_prompt', 'negative_prompt_default', 'blurry, lowres, watermark, distorted text, oversaturated artifacts', 'mcp', '["quality","filter"]'],
    ['mem_webhook', 'notify_quota_floor', 'Ngưỡng cảnh báo tự động xoay vòng khi tài khoản dưới 15% quota tuần.', 'pool', '["automation","quota"]'],
  ];
  for (const m of memories) {
    db.run(
      `INSERT INTO shared_memory (id, mem_key, mem_value, scope, tags_json, updated_at)
       VALUES (?, ?, ?, ?, ?, ?)`,
      [...m, now],
    );
  }

  // Seed 8 Library Assets (matching badge 8 in Photo 1)
  const assets = [
    ['ast_1', 'acc_muse_1', 'Muse #1', 'Video intro sản phẩm tối giản', 'video', 'Minimalist studio product reveal with soft warm rim light, 4K smooth dolly in', 'muse-video-v2', '18.4 MB'],
    ['ast_2', 'acc_muse_1', 'Muse #1', 'Clip quảng cáo ngắn 15s', 'video', 'Kinetic typography promo with clean white backdrop and tactile paper shadows', 'muse-video-v2', '14.2 MB'],
    ['ast_3', 'acc_muse_2', 'Muse #2', 'Banner thương hiệu SaaS', 'image', 'Clean isometric workspace illustration on warm alabaster canvas', 'muse-img-hd', '2.1 MB'],
    ['ast_4', 'acc_muse_3', 'Muse #3', 'Mascot 3D phong cách pastel', 'image', 'Cute cream plush mascot waving in studio softbox light', 'muse-img-hd', '1.8 MB'],
    ['ast_5', 'acc_muse_4', 'Muse #4', 'Kịch bản giới thiệu tính năng', 'text', 'Viết kịch bản voice-over 45 giây giới thiệu công cụ AI đa tài khoản', 'muse-text-pro', '4.6 KB'],
    ['ast_6', 'acc_muse_5', 'Muse #5', 'Ảnh bìa YouTube công nghệ', 'image', 'Ultra clean tech review thumbnail layout with subtle depth of field', 'muse-img-hd', '2.4 MB'],
    ['ast_7', 'acc_muse_6', 'Muse #6', 'Storyboard TVC mùa lễ hội', 'text', 'Phân cảnh 6 shot cho video chiến dịch cuối năm', 'muse-text-pro', '6.1 KB'],
    ['ast_8', 'acc_muse_7', 'Muse #7', 'Concept UI ứng dụng di động', 'image', 'Minimal fintech mobile dashboard mockup on soft marble desk', 'muse-img-hd', '1.9 MB'],
  ];
  for (let idx = 0; idx < assets.length; idx++) {
    const a = assets[idx];
    const created = new Date(Date.now() - idx * 4200_000).toISOString();
    db.run(
      `INSERT INTO library_assets (id, account_id, account_name, title, asset_type, prompt, model, size_label, preview_url, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [a[0], a[1], a[2], a[3], a[4], a[5], a[6], a[7], '/muse-mascot.jpg', created],
    );
  }

  // Seed Jobs & Logs
  const logs = [
    ['log_1', 'acc_muse_1', 'Muse #1', 'api_gateway', 'POST /v1/muse/request (video)', 'success', 1420, 4800, 'Định tuyến tự động qua Pool (chiến lược: Quota cao nhất)'],
    ['log_2', 'acc_muse_1', 'Muse #1', 'session', 'Mở phiên trình duyệt tách biệt', 'success', 310, 0, 'Partition persist:muse-acc_muse_1 • Proxy hệ thống'],
    ['log_3', 'acc_muse_8', 'Muse #8', 'sync', 'Đồng bộ Quota & Token', 'success', 485, 0, 'Còn 100% tuần • 1B tokens bổ sung khả dụng'],
    ['log_4', null, 'MCP Server', 'mcp', 'tools/call muse_pick_best_account', 'success', 42, 0, 'Trả về tài khoản Muse #8 (100% quota)'],
    ['log_5', 'acc_muse_2', 'Muse #2', 'automation', 'Auto-Sync Quota định kỳ', 'success', 512, 0, 'Đã cập nhật trạng thái phiên: Idle — session saved'],
  ];
  for (let idx = 0; idx < logs.length; idx++) {
    const l = logs[idx];
    const created = new Date(Date.now() - idx * 900_000).toISOString();
    db.run(
      `INSERT INTO jobs_logs (id, account_id, account_name, source, action, status, latency_ms, tokens_used, detail, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [...l, created],
    );
  }

  // Seed Prompt Templates
  const prompts = [
    [
      'prm_1',
      'Video giới thiệu sản phẩm chuẩn Studio',
      'Video',
      'Tạo video 16:9 giới thiệu {{product_name}} với ánh sáng studio mềm, góc máy dolly mượt, nhấn mạnh điểm nổi bật: {{key_feature}}. Tông màu: {{tone}}.',
      '["product_name","key_feature","tone"]',
      1,
      18,
    ],
    [
      'prm_2',
      'Ảnh minh họa sản phẩm tối giản',
      'Hình ảnh',
      'Minimalist studio photography of {{subject}}, warm alabaster background, soft natural shadow, ultra sharp commercial quality, no text.',
      '["subject"]',
      1,
      27,
    ],
    [
      'prm_3',
      'Kịch bản Shorts / Reels 30 giây',
      'Nội dung',
      'Viết kịch bản 30 giây cho chủ đề "{{topic}}" gồm Hook 3 giây đầu, 3 ý chính ngắn gọn và Call-to-Action tự nhiên dành cho đối tượng {{audience}}.',
      '["topic","audience"]',
      0,
      12,
    ],
    [
      'prm_4',
      'Chuyển đổi bài viết thành chuỗi storyboard',
      'Storyboard',
      'Chia nội dung sau thành 5 phân cảnh video có mô tả hình ảnh, góc máy và lời dẫn ngắn: {{source_text}}',
      '["source_text"]',
      0,
      7,
    ],
  ];
  for (const p of prompts) {
    db.run(
      `INSERT INTO prompt_templates (id, title, category, content, variables_json, favorite, usage_count, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      [...p, now],
    );
  }

  // Seed Vault items (AES-256-GCM encrypted)
  const vaultSeeds = [
    ['vlt_1', 'Cookie phiên Muse #1', 'cookie', 'Muse #1', '__muse_session=ms_live_demo_session_token_9821; muse_uid=usr_demo_001'],
    ['vlt_2', 'API Key Local Gateway chính', 'api_secret', 'Gateway Pool', defaultRawKey],
    ['vlt_3', 'Proxy dân cư US dự phòng', 'proxy', 'Pool Backup', 'socks5://muse_user:s3cr3t_p@ss@us-res.proxy.example:1080'],
  ];
  for (const v of vaultSeeds) {
    db.run(
      `INSERT INTO vault_items (id, title, kind, account_ref, encrypted_secret, masked_preview, algorithm, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, 'AES-256-GCM', ?, ?)`,
      [v[0], v[1], v[2], v[3], encryptSecret(v[4]), maskSecret(v[4]), now, now],
    );
  }

  // Seed Automation Rules
  const rules = [
    ['auto_1', 'Tự động đồng bộ Quota toàn Pool', 'Kiểm tra hạn mức tuần và token bổ sung của tất cả tài khoản đang bật mỗi 30 phút.', 'interval', 'Mỗi 30 phút', 'sync_quota', 1, 14],
    ['auto_2', 'Tự động xoay vòng khi Quota thấp', 'Chuyển tài khoản sang trạng thái chờ và đẩy request sang tài khoản khác khi quota dưới 10%.', 'quota_threshold', 'Khi Quota < 10%', 'rotate_pool', 1, 6],
    ['auto_3', 'Giữ ấm phiên trình duyệt (Session Warmup)', 'Tự động làm mới cookie cho các phiên ở trạng thái Idle để tránh đăng xuất ngoài ý muốn.', 'interval', 'Mỗi 6 giờ', 'warmup_sessions', 0, 3],
    ['auto_4', 'Sao lưu mã hóa Vault cục bộ', 'Tạo bản snapshot dữ liệu SQLite & Vault mã hóa AES-256-GCM khi khởi động ứng dụng.', 'startup', 'Khi khởi động app', 'backup_vault', 1, 9],
  ];
  for (const r of rules) {
    db.run(
      `INSERT INTO automation_rules (id, name, description, trigger_type, schedule_label, action_type, enabled, run_count, last_run_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [...r, now],
    );
  }

  // Seed Settings
  const defaultSettings: Record<string, string> = {
    port: '3847',
    routingStrategy: 'highest_quota',
    autoFailover: 'true',
    minQuotaThreshold: '10',
    defaultProxyUrl: 'system',
    userEmail: 'admin@manymuse.local',
    theme: 'light',
  };
  for (const [k, v] of Object.entries(defaultSettings)) {
    db.run('INSERT OR REPLACE INTO settings (key, value) VALUES (?, ?)', [k, v]);
  }
}

function mapAccountRow(row: Record<string, SqlValue>): MuseAccount {
  return {
    id: String(row.id),
    name: String(row.name),
    email: String(row.email ?? ''),
    workspaceTag: String(row.workspace_tag ?? 'Personal'),
    avatarColor: String(row.avatar_color ?? '#10B981'),
    status: String(row.status ?? 'ready') as MuseAccount['status'],
    sessionState: String(row.session_state ?? 'stopped') as MuseAccount['sessionState'],
    enabled: Number(row.enabled ?? 1) === 1,
    proxyType: String(row.proxy_type ?? 'system') as MuseAccount['proxyType'],
    proxyHost: String(row.proxy_host ?? ''),
    proxyLabel: String(row.proxy_label ?? 'Proxy hệ thống (US • Tự động)'),
    hasProxyAuth: Boolean(row.encrypted_proxy_auth),
    hasCookie: Boolean(row.encrypted_cookie),
    cookieUpdatedAt: row.cookie_updated_at ? String(row.cookie_updated_at) : null,
    cookieEncryption: 'AES-256-GCM',
    planName: String(row.plan_name ?? 'Free plan'),
    quotaRemainingPct: Number(row.quota_remaining_pct ?? 100),
    weeklyResetLabel: String(row.weekly_reset_label ?? 'Weekly limit resets on Dec 30'),
    reqCount: Number(row.req_count ?? 0),
    imgCount: Number(row.img_count ?? 0),
    vidCount: Number(row.vid_count ?? 0),
    tokensUsedPct: Number(row.tokens_used_pct ?? 0),
    tokensLeftLabel: String(row.tokens_left_label ?? '1B tokens left'),
    lastActiveAt: row.last_active_at ? String(row.last_active_at) : null,
    openedCount: Number(row.opened_count ?? 0),
    cpuPercent: Number(row.cpu_percent ?? 0),
    ramMb: Number(row.ram_mb ?? 0),
    notes: String(row.notes ?? ''),
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at),
  };
}

// ============================================================================
// Accounts Repository
// ============================================================================
export function listAccounts(): MuseAccount[] {
  const rows = queryAll('SELECT * FROM accounts ORDER BY created_at DESC');
  return rows.map(mapAccountRow);
}

export function getAccountById(id: string): MuseAccount | null {
  const row = queryOne('SELECT * FROM accounts WHERE id = ?', [id]);
  return row ? mapAccountRow(row) : null;
}

export function getAccountDecryptedSecrets(id: string): {
  cookieRaw: string;
  proxyAuth: { username: string; password: string } | null;
} {
  const row = queryOne('SELECT encrypted_cookie, encrypted_proxy_auth FROM accounts WHERE id = ?', [id]);
  if (!row) return { cookieRaw: '', proxyAuth: null };
  let cookieRaw = '';
  let proxyAuth: { username: string; password: string } | null = null;

  if (row.encrypted_cookie) {
    try {
      cookieRaw = decryptSecret(String(row.encrypted_cookie));
    } catch {
      cookieRaw = '';
    }
  }
  if (row.encrypted_proxy_auth) {
    try {
      proxyAuth = JSON.parse(decryptSecret(String(row.encrypted_proxy_auth)));
    } catch {
      proxyAuth = null;
    }
  }
  return { cookieRaw, proxyAuth };
}

export interface CreateAccountInput {
  name: string;
  email?: string;
  workspaceTag?: string;
  avatarColor?: string;
  proxyType: string;
  proxyHost: string;
  proxyLabel: string;
  proxyUsername?: string;
  proxyPassword?: string;
  cookieRaw?: string;
  planName?: string;
  notes?: string;
}

export function createAccount(input: CreateAccountInput): MuseAccount {
  const id = uid('acc');
  const now = nowIso();
  const encryptedCookie = input.cookieRaw ? encryptSecret(input.cookieRaw) : '';
  const encryptedProxyAuth =
    input.proxyUsername || input.proxyPassword
      ? encryptSecret(JSON.stringify({ username: input.proxyUsername ?? '', password: input.proxyPassword ?? '' }))
      : '';

  const palette = ['#10B981', '#3B82F6', '#0EA5E9', '#14B8A6', '#F59E0B', '#EC4899'];
  const avatarColor = input.avatarColor || palette[Math.floor(Math.random() * palette.length)];

  execRun(
    `INSERT INTO accounts (
      id, name, email, workspace_tag, avatar_color, status, session_state, enabled,
      proxy_type, proxy_host, proxy_label, encrypted_proxy_auth, encrypted_cookie, cookie_updated_at,
      plan_name, quota_remaining_pct, weekly_reset_label, req_count, img_count, vid_count,
      tokens_used_pct, tokens_left_label, last_active_at, opened_count, cpu_percent, ram_mb,
      notes, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      id,
      input.name.trim(),
      (input.email ?? '').trim(),
      input.workspaceTag?.trim() || 'Personal',
      avatarColor,
      'ready',
      'stopped',
      1,
      input.proxyType,
      input.proxyHost,
      input.proxyLabel,
      encryptedProxyAuth,
      encryptedCookie,
      encryptedCookie ? now : null,
      input.planName?.trim() || 'Free plan',
      100,
      'Weekly limit resets on Dec 30',
      0,
      0,
      0,
      0,
      '1B tokens left',
      null,
      0,
      0,
      0,
      input.notes ?? '',
      now,
      now,
    ],
  );

  if (input.cookieRaw) {
    createVaultItem({
      title: `Cookie phiên ${input.name.trim()}`,
      kind: 'cookie',
      accountRef: input.name.trim(),
      secret: input.cookieRaw,
    });
  }

  return getAccountById(id)!;
}

export function updateAccount(
  id: string,
  patch: Partial<{
    name: string;
    email: string;
    workspaceTag: string;
    avatarColor: string;
    status: MuseAccount['status'];
    sessionState: MuseAccount['sessionState'];
    enabled: boolean;
    proxyType: string;
    proxyHost: string;
    proxyLabel: string;
    proxyUsername: string;
    proxyPassword: string;
    cookieRaw: string;
    planName: string;
    quotaRemainingPct: number;
    weeklyResetLabel: string;
    reqCount: number;
    imgCount: number;
    vidCount: number;
    tokensUsedPct: number;
    tokensLeftLabel: string;
    lastActiveAt: string | null;
    openedCount: number;
    cpuPercent: number;
    ramMb: number;
    notes: string;
  }>,
): MuseAccount | null {
  const existing = getAccountById(id);
  if (!existing) return null;

  const updates: string[] = [];
  const params: SqlValue[] = [];
  const now = nowIso();

  const push = (col: string, val: SqlValue) => {
    updates.push(`${col} = ?`);
    params.push(val);
  };

  if (patch.name !== undefined) push('name', patch.name.trim());
  if (patch.email !== undefined) push('email', patch.email.trim());
  if (patch.workspaceTag !== undefined) push('workspace_tag', patch.workspaceTag.trim());
  if (patch.avatarColor !== undefined) push('avatar_color', patch.avatarColor);
  if (patch.status !== undefined) push('status', patch.status);
  if (patch.sessionState !== undefined) push('session_state', patch.sessionState);
  if (patch.enabled !== undefined) push('enabled', patch.enabled ? 1 : 0);
  if (patch.proxyType !== undefined) push('proxy_type', patch.proxyType);
  if (patch.proxyHost !== undefined) push('proxy_host', patch.proxyHost);
  if (patch.proxyLabel !== undefined) push('proxy_label', patch.proxyLabel);
  if (patch.proxyUsername !== undefined || patch.proxyPassword !== undefined) {
    const authJson =
      patch.proxyUsername || patch.proxyPassword
        ? encryptSecret(JSON.stringify({ username: patch.proxyUsername ?? '', password: patch.proxyPassword ?? '' }))
        : '';
    push('encrypted_proxy_auth', authJson);
  }
  if (patch.cookieRaw !== undefined) {
    push('encrypted_cookie', patch.cookieRaw ? encryptSecret(patch.cookieRaw) : '');
    push('cookie_updated_at', patch.cookieRaw ? now : null);
  }
  if (patch.planName !== undefined) push('plan_name', patch.planName);
  if (patch.quotaRemainingPct !== undefined) push('quota_remaining_pct', Math.max(0, Math.min(100, patch.quotaRemainingPct)));
  if (patch.weeklyResetLabel !== undefined) push('weekly_reset_label', patch.weeklyResetLabel);
  if (patch.reqCount !== undefined) push('req_count', patch.reqCount);
  if (patch.imgCount !== undefined) push('img_count', patch.imgCount);
  if (patch.vidCount !== undefined) push('vid_count', patch.vidCount);
  if (patch.tokensUsedPct !== undefined) push('tokens_used_pct', Math.max(0, Math.min(100, patch.tokensUsedPct)));
  if (patch.tokensLeftLabel !== undefined) push('tokens_left_label', patch.tokensLeftLabel);
  if (patch.lastActiveAt !== undefined) push('last_active_at', patch.lastActiveAt);
  if (patch.openedCount !== undefined) push('opened_count', patch.openedCount);
  if (patch.cpuPercent !== undefined) push('cpu_percent', patch.cpuPercent);
  if (patch.ramMb !== undefined) push('ram_mb', patch.ramMb);
  if (patch.notes !== undefined) push('notes', patch.notes);

  if (updates.length === 0) return existing;

  push('updated_at', now);
  params.push(id);

  execRun(`UPDATE accounts SET ${updates.join(', ')} WHERE id = ?`, params);
  return getAccountById(id);
}

export function deleteAccount(id: string): boolean {
  const existing = getAccountById(id);
  if (!existing) return false;
  execRun('DELETE FROM accounts WHERE id = ?', [id]);
  return true;
}

// ============================================================================
// Quick Login Slots
// ============================================================================
export function listQuickLoginSlots(): QuickLoginSlot[] {
  return queryAll('SELECT * FROM quick_login_slots').map((r) => ({
    id: String(r.id),
    provider: String(r.provider) as QuickLoginSlot['provider'],
    name: String(r.name),
    url: String(r.url),
    description: String(r.description),
    sessionState: String(r.session_state ?? 'stopped') as QuickLoginSlot['sessionState'],
    lastActiveAt: r.last_active_at ? String(r.last_active_at) : null,
    openedCount: Number(r.opened_count ?? 0),
  }));
}

export function updateQuickLoginSlot(
  provider: string,
  sessionState: QuickLoginSlot['sessionState'],
  incrementOpen = false,
): QuickLoginSlot | null {
  const existing = queryOne('SELECT * FROM quick_login_slots WHERE provider = ?', [provider]);
  if (!existing) return null;
  const now = nowIso();
  const nextCount = Number(existing.opened_count ?? 0) + (incrementOpen ? 1 : 0);
  execRun(
    'UPDATE quick_login_slots SET session_state = ?, last_active_at = ?, opened_count = ? WHERE provider = ?',
    [sessionState, now, nextCount, provider],
  );
  return listQuickLoginSlots().find((s) => s.provider === provider) ?? null;
}

// ============================================================================
// API Keys
// ============================================================================
export function listApiKeys(): ApiKeyRecord[] {
  return queryAll('SELECT * FROM api_keys ORDER BY created_at DESC').map((r) => ({
    id: String(r.id),
    name: String(r.name),
    keyPrefix: String(r.key_prefix),
    enabled: Number(r.enabled ?? 1) === 1,
    rateLimitRpm: Number(r.rate_limit_rpm ?? 60),
    totalRequests: Number(r.total_requests ?? 0),
    lastUsedAt: r.last_used_at ? String(r.last_used_at) : null,
    createdAt: String(r.created_at),
  }));
}

export function createApiKey(name: string, rateLimitRpm = 60): ApiKeyRecord {
  const id = uid('key');
  const rawKey = `mm_live_${crypto.randomBytes(18).toString('hex')}`;
  const keyPrefix = `${rawKey.slice(0, 16)}...`;
  const keyHash = crypto.createHash('sha256').update(rawKey).digest('hex');
  const now = nowIso();

  execRun(
    `INSERT INTO api_keys (id, name, key_prefix, encrypted_key, key_hash, enabled, rate_limit_rpm, total_requests, last_used_at, created_at)
     VALUES (?, ?, ?, ?, ?, 1, ?, 0, NULL, ?)`,
    [id, name.trim(), keyPrefix, encryptSecret(rawKey), keyHash, rateLimitRpm, now],
  );

  return {
    id,
    name: name.trim(),
    keyPrefix,
    rawKey,
    enabled: true,
    rateLimitRpm,
    totalRequests: 0,
    lastUsedAt: null,
    createdAt: now,
  };
}

export function verifyApiKey(rawKey: string): { valid: boolean; keyId?: string; name?: string } {
  if (!rawKey) return { valid: false };
  const hash = crypto.createHash('sha256').update(rawKey.trim()).digest('hex');
  const row = queryOne('SELECT id, name, enabled FROM api_keys WHERE key_hash = ?', [hash]);
  if (!row || Number(row.enabled) !== 1) return { valid: false };
  execRun('UPDATE api_keys SET total_requests = total_requests + 1, last_used_at = ? WHERE id = ?', [
    nowIso(),
    String(row.id),
  ]);
  return { valid: true, keyId: String(row.id), name: String(row.name) };
}

export function toggleApiKey(id: string, enabled: boolean): void {
  execRun('UPDATE api_keys SET enabled = ? WHERE id = ?', [enabled ? 1 : 0, id]);
}

export function deleteApiKey(id: string): void {
  execRun('DELETE FROM api_keys WHERE id = ?', [id]);
}

// ============================================================================
// MCP Tools
// ============================================================================
export function listMcpTools(): McpToolConfig[] {
  return queryAll('SELECT * FROM mcp_tools ORDER BY category, name').map((r) => ({
    id: String(r.id),
    name: String(r.name),
    description: String(r.description),
    category: String(r.category),
    enabled: Number(r.enabled ?? 1) === 1,
    callCount: Number(r.call_count ?? 0),
    lastCalledAt: r.last_called_at ? String(r.last_called_at) : null,
  }));
}

export function toggleMcpTool(id: string, enabled: boolean): void {
  execRun('UPDATE mcp_tools SET enabled = ? WHERE id = ?', [enabled ? 1 : 0, id]);
}

export function recordMcpToolCall(name: string): void {
  execRun('UPDATE mcp_tools SET call_count = call_count + 1, last_called_at = ? WHERE name = ?', [nowIso(), name]);
}

// ============================================================================
// Shared Memory
// ============================================================================
export function listSharedMemory(): SharedMemoryItem[] {
  return queryAll('SELECT * FROM shared_memory ORDER BY updated_at DESC').map((r) => ({
    id: String(r.id),
    key: String(r.mem_key),
    value: String(r.mem_value),
    scope: String(r.scope ?? 'global') as SharedMemoryItem['scope'],
    tags: JSON.parse(String(r.tags_json ?? '[]')),
    updatedAt: String(r.updated_at),
  }));
}

export function upsertSharedMemory(
  key: string,
  value: string,
  scope: SharedMemoryItem['scope'] = 'global',
  tags: string[] = [],
): SharedMemoryItem {
  const existing = queryOne('SELECT id FROM shared_memory WHERE mem_key = ?', [key.trim()]);
  const now = nowIso();
  if (existing) {
    execRun(
      'UPDATE shared_memory SET mem_value = ?, scope = ?, tags_json = ?, updated_at = ? WHERE id = ?',
      [value, scope, JSON.stringify(tags), now, String(existing.id)],
    );
    return listSharedMemory().find((m) => m.id === String(existing.id))!;
  }
  const id = uid('mem');
  execRun(
    'INSERT INTO shared_memory (id, mem_key, mem_value, scope, tags_json, updated_at) VALUES (?, ?, ?, ?, ?, ?)',
    [id, key.trim(), value, scope, JSON.stringify(tags), now],
  );
  return listSharedMemory().find((m) => m.id === id)!;
}

export function deleteSharedMemory(id: string): void {
  execRun('DELETE FROM shared_memory WHERE id = ?', [id]);
}

// ============================================================================
// Library Assets
// ============================================================================
export function listLibraryAssets(): LibraryAsset[] {
  return queryAll('SELECT * FROM library_assets ORDER BY created_at DESC').map((r) => ({
    id: String(r.id),
    accountId: String(r.account_id),
    accountName: String(r.account_name),
    title: String(r.title),
    type: String(r.asset_type) as LibraryAsset['type'],
    prompt: String(r.prompt),
    model: String(r.model),
    sizeLabel: String(r.size_label),
    previewUrl: String(r.preview_url || '/muse-mascot.jpg'),
    createdAt: String(r.created_at),
  }));
}

export function createLibraryAsset(input: Omit<LibraryAsset, 'id' | 'createdAt'>): LibraryAsset {
  const id = uid('ast');
  const now = nowIso();
  execRun(
    `INSERT INTO library_assets (id, account_id, account_name, title, asset_type, prompt, model, size_label, preview_url, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      id,
      input.accountId,
      input.accountName,
      input.title,
      input.type,
      input.prompt,
      input.model,
      input.sizeLabel,
      input.previewUrl || '/muse-mascot.jpg',
      now,
    ],
  );
  return { ...input, id, createdAt: now };
}

export function deleteLibraryAsset(id: string): void {
  execRun('DELETE FROM library_assets WHERE id = ?', [id]);
}

// ============================================================================
// Jobs & Activity Logs
// ============================================================================
export function listJobLogs(limit = 100): JobLog[] {
  return queryAll('SELECT * FROM jobs_logs ORDER BY created_at DESC LIMIT ?', [limit]).map((r) => ({
    id: String(r.id),
    accountId: r.account_id ? String(r.account_id) : null,
    accountName: String(r.account_name),
    source: String(r.source) as JobLog['source'],
    action: String(r.action),
    status: String(r.status) as JobLog['status'],
    latencyMs: Number(r.latency_ms ?? 0),
    tokensUsed: Number(r.tokens_used ?? 0),
    detail: String(r.detail ?? ''),
    createdAt: String(r.created_at),
  }));
}

export function addJobLog(input: Omit<JobLog, 'id' | 'createdAt'>): JobLog {
  const id = uid('log');
  const now = nowIso();
  execRun(
    `INSERT INTO jobs_logs (id, account_id, account_name, source, action, status, latency_ms, tokens_used, detail, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      id,
      input.accountId,
      input.accountName,
      input.source,
      input.action,
      input.status,
      input.latencyMs,
      input.tokensUsed,
      input.detail,
      now,
    ],
  );
  return { ...input, id, createdAt: now };
}

export function clearJobLogs(): void {
  execRun('DELETE FROM jobs_logs');
}

// ============================================================================
// Prompt Templates
// ============================================================================
export function listPromptTemplates(): PromptTemplate[] {
  return queryAll('SELECT * FROM prompt_templates ORDER BY favorite DESC, updated_at DESC').map((r) => ({
    id: String(r.id),
    title: String(r.title),
    category: String(r.category),
    content: String(r.content),
    variables: JSON.parse(String(r.variables_json ?? '[]')),
    favorite: Number(r.favorite ?? 0) === 1,
    usageCount: Number(r.usage_count ?? 0),
    updatedAt: String(r.updated_at),
  }));
}

export function createPromptTemplate(input: {
  title: string;
  category: string;
  content: string;
  favorite?: boolean;
}): PromptTemplate {
  const id = uid('prm');
  const now = nowIso();
  const vars = Array.from(new Set((input.content.match(/\{\{([^}]+)\}\}/g) ?? []).map((m) => m.slice(2, -2).trim())));
  execRun(
    `INSERT INTO prompt_templates (id, title, category, content, variables_json, favorite, usage_count, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, 0, ?)`,
    [id, input.title.trim(), input.category.trim() || 'Chung', input.content, JSON.stringify(vars), input.favorite ? 1 : 0, now],
  );
  return listPromptTemplates().find((p) => p.id === id)!;
}

export function updatePromptTemplate(
  id: string,
  patch: Partial<{ title: string; category: string; content: string; favorite: boolean; incrementUsage: boolean }>,
): PromptTemplate | null {
  const existing = queryOne('SELECT * FROM prompt_templates WHERE id = ?', [id]);
  if (!existing) return null;
  const content = patch.content ?? String(existing.content);
  const vars = Array.from(new Set((content.match(/\{\{([^}]+)\}\}/g) ?? []).map((m) => m.slice(2, -2).trim())));
  const usage = Number(existing.usage_count ?? 0) + (patch.incrementUsage ? 1 : 0);
  execRun(
    `UPDATE prompt_templates
     SET title = ?, category = ?, content = ?, variables_json = ?, favorite = ?, usage_count = ?, updated_at = ?
     WHERE id = ?`,
    [
      patch.title ?? String(existing.title),
      patch.category ?? String(existing.category),
      content,
      JSON.stringify(vars),
      patch.favorite !== undefined ? (patch.favorite ? 1 : 0) : Number(existing.favorite ?? 0),
      usage,
      nowIso(),
      id,
    ],
  );
  return listPromptTemplates().find((p) => p.id === id) ?? null;
}

export function deletePromptTemplate(id: string): void {
  execRun('DELETE FROM prompt_templates WHERE id = ?', [id]);
}

// ============================================================================
// Vault & Security (AES-256-GCM)
// ============================================================================
export function listVaultItems(): VaultItem[] {
  return queryAll('SELECT * FROM vault_items ORDER BY updated_at DESC').map((r) => ({
    id: String(r.id),
    title: String(r.title),
    kind: String(r.kind) as VaultItem['kind'],
    accountRef: String(r.account_ref ?? ''),
    algorithm: String(r.algorithm ?? 'AES-256-GCM'),
    maskedPreview: String(r.masked_preview),
    createdAt: String(r.created_at),
    updatedAt: String(r.updated_at),
  }));
}

export function createVaultItem(input: {
  title: string;
  kind: VaultItem['kind'];
  accountRef: string;
  secret: string;
}): VaultItem {
  const id = uid('vlt');
  const now = nowIso();
  execRun(
    `INSERT INTO vault_items (id, title, kind, account_ref, encrypted_secret, masked_preview, algorithm, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, 'AES-256-GCM', ?, ?)`,
    [id, input.title.trim(), input.kind, input.accountRef.trim(), encryptSecret(input.secret), maskSecret(input.secret), now, now],
  );
  return listVaultItems().find((v) => v.id === id)!;
}

export function revealVaultItemSecret(id: string): string | null {
  const row = queryOne('SELECT encrypted_secret FROM vault_items WHERE id = ?', [id]);
  if (!row) return null;
  return decryptSecret(String(row.encrypted_secret));
}

export function deleteVaultItem(id: string): void {
  execRun('DELETE FROM vault_items WHERE id = ?', [id]);
}

export function rotateAllEncryptedSecrets(): { fingerprint: string; reencryptedCount: number } {
  const { oldKey, newKey, fingerprint } = rotateMasterKeyOnDisk();
  let count = 0;

  // Re-encrypt accounts
  const accounts = queryAll('SELECT id, encrypted_cookie, encrypted_proxy_auth FROM accounts');
  for (const a of accounts) {
    let nextCookie = String(a.encrypted_cookie ?? '');
    let nextProxy = String(a.encrypted_proxy_auth ?? '');
    let changed = false;
    if (nextCookie) {
      nextCookie = encryptSecret(decryptSecret(nextCookie, oldKey), newKey);
      changed = true;
      count++;
    }
    if (nextProxy) {
      nextProxy = encryptSecret(decryptSecret(nextProxy, oldKey), newKey);
      changed = true;
      count++;
    }
    if (changed) {
      getDb().run('UPDATE accounts SET encrypted_cookie = ?, encrypted_proxy_auth = ? WHERE id = ?', [
        nextCookie,
        nextProxy,
        String(a.id),
      ]);
    }
  }

  // Re-encrypt vault items
  const items = queryAll('SELECT id, encrypted_secret FROM vault_items');
  for (const item of items) {
    const plain = decryptSecret(String(item.encrypted_secret), oldKey);
    getDb().run('UPDATE vault_items SET encrypted_secret = ?, updated_at = ? WHERE id = ?', [
      encryptSecret(plain, newKey),
      nowIso(),
      String(item.id),
    ]);
    count++;
  }

  // Re-encrypt api keys
  const keys = queryAll('SELECT id, encrypted_key FROM api_keys');
  for (const k of keys) {
    const plain = decryptSecret(String(k.encrypted_key), oldKey);
    getDb().run('UPDATE api_keys SET encrypted_key = ? WHERE id = ?', [encryptSecret(plain, newKey), String(k.id)]);
    count++;
  }

  persistDatabase();
  return { fingerprint, reencryptedCount: count };
}

// ============================================================================
// Automation Rules
// ============================================================================
export function listAutomationRules(): AutomationRule[] {
  return queryAll('SELECT * FROM automation_rules').map((r) => ({
    id: String(r.id),
    name: String(r.name),
    description: String(r.description),
    triggerType: String(r.trigger_type) as AutomationRule['triggerType'],
    scheduleLabel: String(r.schedule_label),
    actionType: String(r.action_type) as AutomationRule['actionType'],
    enabled: Number(r.enabled ?? 1) === 1,
    runCount: Number(r.run_count ?? 0),
    lastRunAt: r.last_run_at ? String(r.last_run_at) : null,
  }));
}

export function toggleAutomationRule(id: string, enabled: boolean): AutomationRule | null {
  execRun('UPDATE automation_rules SET enabled = ? WHERE id = ?', [enabled ? 1 : 0, id]);
  return listAutomationRules().find((r) => r.id === id) ?? null;
}

export function recordAutomationRun(id: string): AutomationRule | null {
  execRun('UPDATE automation_rules SET run_count = run_count + 1, last_run_at = ? WHERE id = ?', [nowIso(), id]);
  return listAutomationRules().find((r) => r.id === id) ?? null;
}

// ============================================================================
// Settings
// ============================================================================
export function getSettings(): GatewaySettings {
  const rows = queryAll('SELECT key, value FROM settings');
  const map = new Map(rows.map((r) => [String(r.key), String(r.value)]));
  return {
    port: Number(map.get('port') ?? 3847),
    routingStrategy: (map.get('routingStrategy') as RoutingStrategy) || 'highest_quota',
    autoFailover: map.get('autoFailover') !== 'false',
    minQuotaThreshold: Number(map.get('minQuotaThreshold') ?? 10),
    defaultProxyUrl: map.get('defaultProxyUrl') ?? 'system',
    userEmail: map.get('userEmail') ?? 'admin@manymuse.local',
    theme: map.get('theme') === 'dark' ? 'dark' : 'light',
  };
}

export function updateSettings(patch: Partial<GatewaySettings>): GatewaySettings {
  for (const [k, v] of Object.entries(patch)) {
    if (v !== undefined) {
      getDb().run('INSERT OR REPLACE INTO settings (key, value) VALUES (?, ?)', [k, String(v)]);
    }
  }
  persistDatabase();
  return getSettings();
}
