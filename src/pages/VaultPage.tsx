import { Eye, EyeOff, KeyRound, Plus, RefreshCw, ShieldCheck, Trash2 } from 'lucide-react';
import { useEffect, useState } from 'react';
import type { VaultItem } from '../../shared/types';
import { api } from '../api/client';

interface VaultPageProps {
  onNotify: (text: string, type?: 'success' | 'error' | 'info') => void;
}

export function VaultPage({ onNotify }: VaultPageProps) {
  const [items, setItems] = useState<VaultItem[]>([]);
  const [fingerprint, setFingerprint] = useState('');
  const [revealed, setRevealed] = useState<Record<string, string>>({});
  const [rotating, setRotating] = useState(false);

  const [title, setTitle] = useState('');
  const [kind, setKind] = useState<VaultItem['kind']>('cookie');
  const [accountRef, setAccountRef] = useState('');
  const [secret, setSecret] = useState('');

  const load = async () => {
    const data = await api.listVault();
    setItems(data.items);
    setFingerprint(data.fingerprint);
  };

  useEffect(() => {
    void load();
  }, []);

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || !secret.trim()) return;
    await api.createVaultItem({ title: title.trim(), kind, accountRef: accountRef.trim(), secret: secret.trim() });
    setTitle('');
    setAccountRef('');
    setSecret('');
    await load();
    onNotify('Đã mã hóa AES-256-GCM và lưu vào Vault', 'success');
  };

  const handleToggleReveal = async (id: string) => {
    if (revealed[id]) {
      setRevealed((prev) => {
        const next = { ...prev };
        delete next[id];
        return next;
      });
      return;
    }
    const res = await api.revealVaultSecret(id);
    setRevealed((prev) => ({ ...prev, [id]: res.secret }));
  };

  const handleRotateKey = async () => {
    setRotating(true);
    try {
      const res = await api.rotateVaultKey();
      setFingerprint(res.fingerprint);
      setRevealed({});
      onNotify(`Đã xoay vòng Master Key & tái mã hóa ${res.reencryptedCount} bí mật`, 'success');
    } finally {
      setRotating(false);
    }
  };

  return (
    <div className="page-container">
      <div className="page-header">
        <h1 className="page-title">Vault &amp; Bảo mật (AES-256-GCM)</h1>
        <p className="page-subtitle">
          Mọi Cookie Muse AI, mật khẩu Proxy và khóa API đều được mã hóa xác thực AES-256-GCM bằng Master Key cục bộ (quyền 0600).
        </p>
      </div>

      <div className="surface-card" style={{ marginBottom: 18 }}>
        <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: 12 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
            <div className="quick-slot-icon" style={{ background: 'var(--emerald-soft)', color: 'var(--emerald-text)' }}>
              <ShieldCheck size={20} />
            </div>
            <div>
              <div style={{ fontWeight: 700 }}>Trạng thái mã hóa: AES-256-GCM Đang bảo vệ</div>
              <div className="form-hint mono">Master Key Fingerprint: {fingerprint || 'Đang tải...'}</div>
            </div>
          </div>

          <button type="button" className="btn btn-primary" disabled={rotating} onClick={handleRotateKey}>
            <RefreshCw size={14} className={rotating ? 'spin' : ''} />
            {rotating ? 'Đang tái mã hóa...' : 'Xoay vòng Master Key'}
          </button>
        </div>
      </div>

      <div className="surface-card stack-md" style={{ marginBottom: 18 }}>
        <h2 className="surface-title">Lưu bí mật mới vào Vault</h2>
        <form className="stack-md" onSubmit={handleAdd}>
          <div className="form-grid">
            <div className="form-field">
              <label className="form-label" htmlFor="vlt-title">
                Tiêu đề
              </label>
              <input
                id="vlt-title"
                className="input"
                placeholder="VD: Proxy SOCKS5 Singapore #2"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                required
              />
            </div>

            <div className="form-grid">
              <div className="form-field">
                <label className="form-label" htmlFor="vlt-kind">
                  Loại dữ liệu
                </label>
                <select
                  id="vlt-kind"
                  className="select"
                  value={kind}
                  onChange={(e) => setKind(e.target.value as VaultItem['kind'])}
                >
                  <option value="cookie">Cookie phiên</option>
                  <option value="proxy">Proxy Credentials</option>
                  <option value="api_secret">API Secret</option>
                  <option value="note">Ghi chú bảo mật</option>
                </select>
              </div>

              <div className="form-field">
                <label className="form-label" htmlFor="vlt-ref">
                  Liên kết tài khoản
                </label>
                <input
                  id="vlt-ref"
                  className="input"
                  placeholder="Muse #1"
                  value={accountRef}
                  onChange={(e) => setAccountRef(e.target.value)}
                />
              </div>
            </div>
          </div>

          <div className="form-field">
            <label className="form-label" htmlFor="vlt-secret">
              Giá trị bí mật (sẽ được mã hóa ngay trước khi ghi xuống SQLite)
            </label>
            <textarea
              id="vlt-secret"
              className="textarea"
              style={{ minHeight: 70 }}
              placeholder="Nhập Cookie, mật khẩu proxy hoặc API token..."
              value={secret}
              onChange={(e) => setSecret(e.target.value)}
              required
            />
          </div>

          <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
            <button type="submit" className="btn btn-primary">
              <Plus size={14} /> Mã hóa &amp; Lưu trữ
            </button>
          </div>
        </form>
      </div>

      <div className="surface-card" style={{ padding: 0, overflow: 'hidden' }}>
        <div className="data-table-wrap">
          <table className="data-table">
            <thead>
              <tr>
                <th>Mục lưu trữ</th>
                <th>Loại</th>
                <th>Tham chiếu</th>
                <th>Dữ liệu bảo vệ</th>
                <th style={{ textAlign: 'right' }}>Thao tác</th>
              </tr>
            </thead>
            <tbody>
              {items.map((item) => {
                const isShown = Boolean(revealed[item.id]);
                return (
                  <tr key={item.id}>
                    <td>
                      <strong>{item.title}</strong>
                    </td>
                    <td>
                      <span className="badge badge-neutral">{item.kind}</span>
                    </td>
                    <td>{item.accountRef || '—'}</td>
                    <td className="mono" style={{ maxWidth: 320, wordBreak: 'break-all', fontSize: 12 }}>
                      <KeyRound size={12} style={{ display: 'inline', marginRight: 5 }} />
                      {isShown ? revealed[item.id] : item.maskedPreview}
                    </td>
                    <td style={{ textAlign: 'right' }}>
                      <div style={{ display: 'inline-flex', gap: 6 }}>
                        <button
                          type="button"
                          className="btn btn-icon-sm"
                          onClick={() => handleToggleReveal(item.id)}
                          title={isShown ? 'Ẩn dữ liệu' : 'Giải mã để xem'}
                        >
                          {isShown ? <EyeOff size={13} /> : <Eye size={13} />}
                        </button>
                        <button
                          type="button"
                          className="btn btn-icon-sm btn-danger"
                          onClick={async () => {
                            await api.deleteVaultItem(item.id);
                            await load();
                            onNotify('Đã xóa bản ghi khỏi Vault', 'info');
                          }}
                          title="Xóa"
                        >
                          <Trash2 size={13} />
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
