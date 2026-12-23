import { Film, FileText, Image, Trash2 } from 'lucide-react';
import { useEffect, useState } from 'react';
import type { LibraryAsset } from '../../shared/types';
import { api } from '../api/client';

interface LibraryPageProps {
  onNotify: (text: string, type?: 'success' | 'error' | 'info') => void;
  onRefreshGlobal: () => Promise<void>;
}

export function LibraryPage({ onNotify, onRefreshGlobal }: LibraryPageProps) {
  const [assets, setAssets] = useState<LibraryAsset[]>([]);
  const [typeFilter, setTypeFilter] = useState<'all' | 'video' | 'image' | 'text'>('all');

  const load = async () => {
    const data = await api.listLibrary();
    setAssets(data.assets);
  };

  useEffect(() => {
    void load();
  }, []);

  const filtered = assets.filter((a) => typeFilter === 'all' || a.type === typeFilter);

  const typeMeta = (t: LibraryAsset['type']) => {
    if (t === 'video') return { label: 'Video', icon: Film, badge: 'badge-emerald' };
    if (t === 'image') return { label: 'Hình ảnh', icon: Image, badge: 'badge-sky' };
    return { label: 'Văn bản', icon: FileText, badge: 'badge-neutral' };
  };

  return (
    <div className="page-container">
      <div className="page-header">
        <h1 className="page-title">Thư viện đầu ra</h1>
        <p className="page-subtitle">
          Tập trung toàn bộ video, hình ảnh và kịch bản được sinh ra từ các tài khoản Muse AI trong Pool.
        </p>
      </div>

      <div className="filter-bar">
        <div className="pill-group">
          {(['all', 'video', 'image', 'text'] as const).map((f) => (
            <button
              key={f}
              type="button"
              className={`filter-pill ${typeFilter === f ? 'active' : ''}`}
              onClick={() => setTypeFilter(f)}
            >
              {f === 'all' ? 'Tất cả' : f === 'video' ? 'Video' : f === 'image' ? 'Hình ảnh' : 'Văn bản'}
            </button>
          ))}
        </div>
        <span className="form-hint">Tổng cộng {filtered.length} tài nguyên</span>
      </div>

      <div className="three-col-grid">
        {filtered.map((asset) => {
          const meta = typeMeta(asset.type);
          const Icon = meta.icon;
          return (
            <article key={asset.id} className="surface-card stack-sm" style={{ padding: 15 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <span className={`badge ${meta.badge}`}>
                  <Icon size={12} />
                  {meta.label}
                </span>
                <span className="mono" style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>
                  {asset.sizeLabel}
                </span>
              </div>

              <div style={{ fontWeight: 600, fontSize: 14.5 }}>{asset.title}</div>
              <p
                style={{
                  margin: 0,
                  fontSize: 12.5,
                  color: 'var(--text-secondary)',
                  display: '-webkit-box',
                  WebkitLineClamp: 3,
                  WebkitBoxOrient: 'vertical',
                  overflow: 'hidden',
                }}
              >
                {asset.prompt}
              </p>

              <div
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  marginTop: 'auto',
                  paddingTop: 8,
                  borderTop: '1px solid var(--border-subtle)',
                }}
              >
                <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                  {asset.accountName} • <code className="mono">{asset.model}</code>
                </span>
                <button
                  type="button"
                  className="btn btn-icon-sm btn-danger"
                  onClick={async () => {
                    await api.deleteLibraryAsset(asset.id);
                    await load();
                    await onRefreshGlobal();
                    onNotify('Đã xóa tài nguyên khỏi thư viện', 'info');
                  }}
                  title="Xóa tài nguyên"
                >
                  <Trash2 size={13} />
                </button>
              </div>
            </article>
          );
        })}
      </div>
    </div>
  );
}
