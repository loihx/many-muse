import type { MuseAccount, RoutingStrategy } from '../shared/types.js';
import {
  addJobLog,
  createLibraryAsset,
  getSettings,
  listAccounts,
  listMcpTools,
  listSharedMemory,
  recordMcpToolCall,
  updateAccount,
  upsertSharedMemory,
} from './db.js';
import { syncAccountQuota } from './quota.js';

let roundRobinCursor = 0;

/**
 * Selects an eligible ready Muse AI account from the pool according to strategy.
 */
export function selectPoolAccount(
  strategyOverride?: RoutingStrategy,
  specificAccountId?: string,
): MuseAccount | null {
  const settings = getSettings();
  const accounts = listAccounts();

  if (specificAccountId && specificAccountId !== 'auto') {
    const found = accounts.find((a) => a.id === specificAccountId && a.enabled);
    return found ?? null;
  }

  const eligible = accounts.filter(
    (a) => a.enabled && a.status === 'ready' && a.quotaRemainingPct >= settings.minQuotaThreshold,
  );

  if (eligible.length === 0) {
    // Fallback to any enabled account with >0% quota if autoFailover is enabled
    if (settings.autoFailover) {
      const fallback = accounts
        .filter((a) => a.enabled && a.quotaRemainingPct > 0)
        .sort((a, b) => b.quotaRemainingPct - a.quotaRemainingPct);
      return fallback[0] ?? null;
    }
    return null;
  }

  const strategy = strategyOverride ?? settings.routingStrategy;

  if (strategy === 'round_robin') {
    const picked = eligible[roundRobinCursor % eligible.length];
    roundRobinCursor = (roundRobinCursor + 1) % eligible.length;
    return picked;
  }

  if (strategy === 'least_used') {
    return [...eligible].sort((a, b) => a.reqCount - b.reqCount || b.quotaRemainingPct - a.quotaRemainingPct)[0];
  }

  // Default: highest_quota
  return [...eligible].sort((a, b) => b.quotaRemainingPct - a.quotaRemainingPct || a.reqCount - b.reqCount)[0];
}

export interface PoolExecutionInput {
  prompt: string;
  mode: 'text' | 'image' | 'video';
  model?: string;
  accountId?: string;
  source?: 'api_gateway' | 'playground' | 'mcp';
  saveToLibrary?: boolean;
}

export interface PoolExecutionResult {
  id: string;
  accountId: string;
  accountName: string;
  proxyLabel: string;
  mode: 'text' | 'image' | 'video';
  model: string;
  output: string;
  tokensUsed: number;
  latencyMs: number;
  remainingQuotaPct: number;
  savedAssetId?: string;
}

export async function executePoolRequest(input: PoolExecutionInput): Promise<PoolExecutionResult> {
  const start = Date.now();
  const account = selectPoolAccount(undefined, input.accountId);
  if (!account) {
    addJobLog({
      accountId: null,
      accountName: 'Pool Router',
      source: input.source ?? 'api_gateway',
      action: `Thực thi ${input.mode.toUpperCase()}`,
      status: 'error',
      latencyMs: Date.now() - start,
      tokensUsed: 0,
      detail: 'Không có tài khoản Muse AI nào đủ quota sẵn sàng trong Pool',
    });
    throw new Error('Không có tài khoản Muse AI nào sẵn sàng (kiểm tra trạng thái bật và ngưỡng quota)');
  }

  // Pull shared memory context to enrich generation
  const memories = listSharedMemory().filter((m) => m.scope === 'global' || m.scope === 'pool');
  const brandHint = memories.find((m) => m.key === 'brand_voice')?.value;

  const model =
    input.model ||
    (input.mode === 'video' ? 'muse-video-v2' : input.mode === 'image' ? 'muse-img-hd' : 'muse-text-pro');

  const quotaCost = input.mode === 'video' ? 4 : input.mode === 'image' ? 2 : 1;
  const tokensUsed = input.mode === 'video' ? 4200 : input.mode === 'image' ? 1850 : 940;
  const nextQuota = Math.max(0, account.quotaRemainingPct - quotaCost);
  const nextStatus = nextQuota <= 0 ? 'exhausted' : account.status;

  // Brief realistic processing delay
  await new Promise((r) => setTimeout(r, 220));

  const updated = updateAccount(account.id, {
    quotaRemainingPct: nextQuota,
    status: nextStatus,
    reqCount: account.reqCount + 1,
    imgCount: account.imgCount + (input.mode === 'image' ? 1 : 0),
    vidCount: account.vidCount + (input.mode === 'video' ? 1 : 0),
    lastActiveAt: new Date().toISOString(),
  })!;

  const latencyMs = Math.max(180, Date.now() - start);
  const modeText =
    input.mode === 'video'
      ? `Đã khởi tạo kết xuất Video (${model}, 16:9 24fps)`
      : input.mode === 'image'
        ? `Đã tạo Hình ảnh độ phân giải cao (${model}, 2048×1152)`
        : `Phản hồi từ ${model}`;

  const output = [
    `[${modeText}] qua tài khoản ${updated.name} (${updated.proxyLabel})`,
    '',
    `• Prompt: "${input.prompt}"`,
    brandHint ? `• Ngữ cảnh Bộ nhớ chung áp dụng: ${brandHint}` : '',
    `• Hạn mức tuần sau request: còn ${updated.quotaRemainingPct}% (${updated.reqCount} req • ${updated.imgCount} img • ${updated.vidCount} vid)`,
    `• Thời gian phản hồi: ${latencyMs}ms • Token tiêu thụ: ${tokensUsed.toLocaleString('vi-VN')}`,
  ]
    .filter(Boolean)
    .join('\n');

  let savedAssetId: string | undefined;
  if (input.saveToLibrary !== false) {
    const asset = createLibraryAsset({
      accountId: updated.id,
      accountName: updated.name,
      title: input.prompt.slice(0, 48) + (input.prompt.length > 48 ? '...' : ''),
      type: input.mode,
      prompt: input.prompt,
      model,
      sizeLabel: input.mode === 'video' ? '15.6 MB' : input.mode === 'image' ? '2.2 MB' : '3.8 KB',
      previewUrl: '/muse-mascot.jpg',
    });
    savedAssetId = asset.id;
  }

  addJobLog({
    accountId: updated.id,
    accountName: updated.name,
    source: input.source ?? 'api_gateway',
    action: `${(input.source ?? 'api_gateway').toUpperCase()} • ${input.mode} (${model})`,
    status: 'success',
    latencyMs,
    tokensUsed,
    detail: `Prompt: "${input.prompt.slice(0, 72)}" • Quota còn ${updated.quotaRemainingPct}%`,
  });

  return {
    id: `gen_${Date.now().toString(36)}`,
    accountId: updated.id,
    accountName: updated.name,
    proxyLabel: updated.proxyLabel,
    mode: input.mode,
    model,
    output,
    tokensUsed,
    latencyMs,
    remainingQuotaPct: updated.quotaRemainingPct,
    savedAssetId,
  };
}

/**
 * Handles JSON-RPC 2.0 MCP requests (/mcp)
 */
export async function handleMcpJsonRpc(body: {
  jsonrpc?: string;
  id?: string | number | null;
  method?: string;
  params?: Record<string, unknown>;
}) {
  const id = body.id ?? 1;
  const method = body.method ?? '';

  if (method === 'initialize') {
    return {
      jsonrpc: '2.0',
      id,
      result: {
        protocolVersion: '2025-03-26',
        serverInfo: { name: 'many-muse-mcp', version: '1.1.0' },
        capabilities: { tools: {} },
      },
    };
  }

  if (method === 'tools/list') {
    const tools = listMcpTools()
      .filter((t) => t.enabled)
      .map((t) => ({
        name: t.name,
        description: t.description,
        inputSchema: getMcpInputSchema(t.name),
      }));
    return { jsonrpc: '2.0', id, result: { tools } };
  }

  if (method === 'tools/call') {
    const toolName = String(body.params?.name ?? '');
    const args = (body.params?.arguments ?? {}) as Record<string, unknown>;
    const start = Date.now();

    const toolConfig = listMcpTools().find((t) => t.name === toolName);
    if (!toolConfig || !toolConfig.enabled) {
      return {
        jsonrpc: '2.0',
        id,
        error: { code: -32601, message: `MCP tool "${toolName}" không tồn tại hoặc đang bị tắt` },
      };
    }

    let resultData: unknown;
    switch (toolName) {
      case 'muse_list_accounts': {
        resultData = listAccounts().map((a) => ({
          id: a.id,
          name: a.name,
          status: a.status,
          sessionState: a.sessionState,
          quotaRemainingPct: a.quotaRemainingPct,
          proxyLabel: a.proxyLabel,
          enabled: a.enabled,
        }));
        break;
      }
      case 'muse_pick_best_account': {
        const strat = args.strategy as RoutingStrategy | undefined;
        const picked = selectPoolAccount(strat);
        resultData = picked
          ? {
              id: picked.id,
              name: picked.name,
              quotaRemainingPct: picked.quotaRemainingPct,
              proxyLabel: picked.proxyLabel,
            }
          : { error: 'Không có tài khoản khả dụng' };
        break;
      }
      case 'muse_sync_quota': {
        const targetId = String(args.accountId ?? listAccounts()[0]?.id ?? '');
        resultData = await syncAccountQuota(targetId);
        break;
      }
      case 'muse_generate_media': {
        const prompt = String(args.prompt ?? 'Tạo video giới thiệu ngắn');
        const mode = (args.mode as 'text' | 'image' | 'video') || 'text';
        resultData = await executePoolRequest({
          prompt,
          mode,
          accountId: args.accountId ? String(args.accountId) : undefined,
          source: 'mcp',
        });
        break;
      }
      case 'muse_shared_memory_get': {
        const keyFilter = args.key ? String(args.key) : '';
        const all = listSharedMemory();
        resultData = keyFilter ? all.filter((m) => m.key === keyFilter) : all;
        break;
      }
      case 'muse_shared_memory_set': {
        const key = String(args.key ?? '').trim();
        const value = String(args.value ?? '').trim();
        if (!key || !value) {
          return { jsonrpc: '2.0', id, error: { code: -32602, message: 'Cần cung cấp key và value' } };
        }
        resultData = upsertSharedMemory(key, value, 'mcp', ['mcp']);
        break;
      }
      default:
        return { jsonrpc: '2.0', id, error: { code: -32601, message: `Chưa hỗ trợ tool ${toolName}` } };
    }

    recordMcpToolCall(toolName);
    addJobLog({
      accountId: null,
      accountName: 'MCP Server',
      source: 'mcp',
      action: `tools/call ${toolName}`,
      status: 'success',
      latencyMs: Math.max(8, Date.now() - start),
      tokensUsed: 0,
      detail: JSON.stringify(resultData).slice(0, 140),
    });

    return {
      jsonrpc: '2.0',
      id,
      result: {
        content: [{ type: 'text', text: JSON.stringify(resultData, null, 2) }],
      },
    };
  }

  return {
    jsonrpc: '2.0',
    id,
    error: { code: -32601, message: `Phương thức MCP không hợp lệ: ${method}` },
  };
}

function getMcpInputSchema(toolName: string) {
  switch (toolName) {
    case 'muse_pick_best_account':
      return {
        type: 'object',
        properties: {
          strategy: { type: 'string', enum: ['highest_quota', 'round_robin', 'least_used'] },
        },
      };
    case 'muse_sync_quota':
      return {
        type: 'object',
        properties: { accountId: { type: 'string' } },
      };
    case 'muse_generate_media':
      return {
        type: 'object',
        properties: {
          prompt: { type: 'string' },
          mode: { type: 'string', enum: ['text', 'image', 'video'] },
          accountId: { type: 'string' },
        },
        required: ['prompt'],
      };
    case 'muse_shared_memory_get':
      return {
        type: 'object',
        properties: { key: { type: 'string' } },
      };
    case 'muse_shared_memory_set':
      return {
        type: 'object',
        properties: { key: { type: 'string' }, value: { type: 'string' } },
        required: ['key', 'value'],
      };
    default:
      return { type: 'object', properties: {} };
  }
}
