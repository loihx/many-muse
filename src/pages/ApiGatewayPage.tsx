import { Check, Copy, KeyRound, Plus, Power, Trash2 } from 'lucide-react';
import { useEffect, useState } from 'react';
import type { ApiKeyRecord, GatewaySettings, MuseAccount, RoutingStrategy } from '../../shared/types';
import { api } from '../api/client';

interface ApiGatewayPageProps {
  onNotify: (text: string, type?: 'success' | 'error' | 'info') => void;
  onRefreshGlobal: () => Promise<void>;
}

export function ApiGatewayPage({ onNotify, onRefreshGlobal }: ApiGatewayPageProps) {
  const [settings, setSettings] = useState<GatewaySettings | null>(null);
  const [keys, setKeys] = useState<ApiKeyRecord[]>([]);
  const [nextAcc, setNextAcc] = useState<MuseAccount | null>(null);
  const [newKeyName, setNewKeyName] = useState('');
  const [newKeyRpm, setNewKeyRpm] = useState(60);
  const [newlyCreatedKey, setNewlyCreatedKey] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const load = async () => {
    const data = await api.getGateway();
    setSettings(data.settings);
    setKeys(data.apiKeys);
    setNextAcc(data.nextAccount);
  };

  useEffect(() => {
    void load();
  }, []);

  const handleSaveStrategy = async (patch: Partial<GatewaySettings>) => {
    const res = await api.updateGatewaySettings(patch);
    setSettings(res.settings);
    await load();
    await onRefreshGlobal();
    onNotify('Đã cập nhật cấu hình API Gateway Pool', 'success');
  };

  const handleCreateKey = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newKeyName.trim()) return;
    const res = await api.createApiKey(newKeyName.trim(), newKeyRpm);
    setNewlyCreatedKey(res.key.rawKey ?? null);
    setNewKeyName('');
    await load();
    onNotify(`Đã tạo API Key "${res.key.name}"`, 'success');
  };

  const copyText = async (text: string, id: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(id);
      setTimeout(() => setCopiedId(null), 1500);
      onNotify('Đã sao chép vào Clipboard', 'info');
    } catch {
      onNotify('Không thể truy cập Clipboard tự động', 'error');
    }
  };

  const port = settings?.port ?? 3847;
  const curlExample = `curl http://127.0.0.1:${port}/v1/chat/completions \\
  -H "Content-Type: application/json" \\
  -H "Authorization: Bearer ${newlyCreatedKey ?? 'mm_live_pool_9a8f4c2e1b7d6053a1f9c8e2'}" \\
  -d '{
    "model": "muse-text-pro",
    "messages": [{"role": "user", "content": "Viết kịch bản intro 15 giây cho sản phẩm AI"}]
  }'`;

  return (
    <div className="page-container">
      <div className="page-header">
        <h1 className="page-title">API Gateway &amp; Pool Router</h1>
        <p className="page-subtitle">
          Tự động xoay vòng tài khoản Muse AI theo hạn mức quota và cung cấp endpoint chuẩn OpenAI / Muse tại máy cục bộ.
        </p>
      </div>

      <div className="two-col-grid" style={{ marginBottom: 18 }}>
        {/* Routing Strategy Card */}
        <div className="surface-card stack-md">
          <div className="surface-header" style={{ marginBottom: 0 }}>
            <h2 className="surface-title">Chiến lược xoay vòng tài khoản</h2>
            <span className="badge badge-emerald">
              <span className="live-dot" />
              Port {port}
            </span>
          </div>

          <div className="form-field">
            <label className="form-label" htmlFor="gw-strategy">
              Thuật toán chọn tài khoản
            </label>
            <select
              id="gw-strategy"
              className="select"
              value={settings?.routingStrategy ?? 'highest_quota'}
              onChange={(e) => handleSaveStrategy({ routingStrategy: e.target.value as RoutingStrategy })}
            >
              <option value="highest_quota">Ưu tiên Quota còn lại cao nhất (Khuyên dùng)</option>
              <option value="round_robin">Xoay vòng đều (Round Robin)</option>
              <option value="least_used">Ưu tiên số request ít nhất (Least Used)</option>
            </select>
          </div>

          <div className="form-grid">
            <div className="form-field">
              <label className="form-label" htmlFor="gw-min-quota">
                Ngưỡng Quota tối thiểu (%)
              </label>
              <input
                id="gw-min-quota"
                type="number"
                min={0}
                max={95}
                className="input"
                value={settings?.minQuotaThreshold ?? 10}
                onChange={(e) => handleSaveStrategy({ minQuotaThreshold: Number(e.target.value) })}
              />
            </div>

            <div className="form-field">
              <label className="form-label">Tự động chuyển dự phòng (Failover)</label>
              <div style={{ display: 'flex', alignItems: 'center', gap: 10, paddingTop: 6 }}>
                <button
                  type="button"
                  className={`switch ${settings?.autoFailover ? 'checked' : ''}`}
                  onClick={() => handleSaveStrategy({ autoFailover: !settings?.autoFailover })}
                  aria-label="Bật tắt Auto Failover"
                >
                  <span className="switch-thumb" />
                </button>
                <span style={{ fontSize: 13 }}>
                  {settings?.autoFailover ? 'Đang bật' : 'Đang tắt'}
                </span>
              </div>
            </div>
          </div>

          <div className="session-strip">
            <span>Tài khoản kế tiếp sẽ nhận request:</span>
            <strong>
              {nextAcc ? `${nextAcc.name} (Còn ${nextAcc.quotaRemainingPct}%)` : 'Không có tài khoản sẵn sàng'}
            </strong>
          </div>
        </div>

        {/* Endpoint & Curl Card */}
        <div className="surface-card stack-md">
          <div className="surface-header" style={{ marginBottom: 0 }}>
            <h2 className="surface-title">Kết nối nhanh (OpenAI-Compatible)</h2>
            <button type="button" className="btn btn-sm" onClick={() => copyText(curlExample, 'curl')}>
              {copiedId === 'curl' ? <Check size={14} /> : <Copy size={14} />}
              Sao chép cURL
            </button>
          </div>

          <div className="stack-sm">
            <div className="status-row">
              <span>Base URL:</span>
              <code className="mono">http://127.0.0.1:{port}/v1</code>
            </div>
            <div className="status-row">
              <span>Pool Status:</span>
              <code className="mono">GET /v1/pool/status</code>
            </div>
            <div className="status-row">
              <span>Muse Request:</span>
              <code className="mono">POST /v1/muse/request</code>
            </div>
          </div>

          <pre className="code-block">{curlExample}</pre>
        </div>
      </div>

      {/* API Keys Management */}
      <div className="surface-card stack-md">
        <div className="surface-header" style={{ marginBottom: 0 }}>
          <div>
            <h2 className="surface-title">Khóa truy cập API Gateway</h2>
            <p className="form-hint" style={{ margin: '2px 0 0' }}>
              Các khóa được băm SHA-256 và mã hóa AES-256-GCM trong SQLite cục bộ.
            </p>
          </div>
        </div>

        <form onSubmit={handleCreateKey} style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
          <input
            className="input"
            style={{ flex: 1, minWidth: 220 }}
            placeholder="Tên ứng dụng / script sử dụng API Key (VD: Cursor / n8n Workflow)..."
            value={newKeyName}
            onChange={(e) => setNewKeyName(e.target.value)}
          />
          <input
            type="number"
            className="input"
            style={{ width: 140 }}
            min={5}
            max={600}
            value={newKeyRpm}
            onChange={(e) => setNewKeyRpm(Number(e.target.value))}
            title="Giới hạn request/phút"
          />
          <button type="submit" className="btn btn-primary" disabled={!newKeyName.trim()}>
            <Plus size={15} />
            Tạo API Key
          </button>
        </form>

        {newlyCreatedKey && (
          <div
            className="session-strip"
            style={{ background: 'var(--emerald-soft)', color: 'var(--emerald-text)', padding: '10px 14px' }}
          >
            <span className="mono" style={{ wordBreak: 'break-all' }}>
              <KeyRound size={13} style={{ display: 'inline', marginRight: 6 }} />
              Khóa mới (chỉ hiện 1 lần): <strong>{newlyCreatedKey}</strong>
            </span>
            <button
              type="button"
              className="btn btn-sm"
              onClick={() => copyText(newlyCreatedKey, 'new-key')}
            >
              <Copy size={13} /> Sao chép
            </button>
          </div>
        )}

        <div className="data-table-wrap">
          <table className="data-table">
            <thead>
              <tr>
                <th>Tên khóa</th>
                <th>Tiền tố</th>
                <th>Giới hạn</th>
                <th>Tổng Request</th>
                <th>Trạng thái</th>
                <th style={{ textAlign: 'right' }}>Thao tác</th>
              </tr>
            </thead>
            <tbody>
              {keys.map((k) => (
                <tr key={k.id}>
                  <td>
                    <strong>{k.name}</strong>
                  </td>
                  <td className="mono">{k.keyPrefix}</td>
                  <td>{k.rateLimitRpm} req/phút</td>
                  <td className="mono">{k.totalRequests}</td>
                  <td>
                    <span className={`badge ${k.enabled ? 'badge-emerald' : 'badge-neutral'}`}>
                      {k.enabled ? 'Hoạt động' : 'Tạm khóa'}
                    </span>
                  </td>
                  <td style={{ textAlign: 'right' }}>
                    <div style={{ display: 'inline-flex', gap: 6 }}>
                      <button
                        type="button"
                        className="btn btn-icon-sm"
                        onClick={async () => {
                          await api.toggleApiKey(k.id, !k.enabled);
                          await load();
                        }}
                        title={k.enabled ? 'Khóa key' : 'Mở khóa key'}
                      >
                        <Power size={13} />
                      </button>
                      <button
                        type="button"
                        className="btn btn-icon-sm btn-danger"
                        onClick={async () => {
                          await api.deleteApiKey(k.id);
                          await load();
                          onNotify('Đã xóa API Key', 'info');
                        }}
                        title="Xóa key"
                      >
                        <Trash2 size={13} />
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
