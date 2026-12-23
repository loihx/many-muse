import { Plus, Trash2 } from 'lucide-react';
import { useEffect, useState } from 'react';
import type { SharedMemoryItem } from '../../shared/types';
import { api } from '../api/client';

interface SharedMemoryPageProps {
  onNotify: (text: string, type?: 'success' | 'error' | 'info') => void;
}

export function SharedMemoryPage({ onNotify }: SharedMemoryPageProps) {
  const [items, setItems] = useState<SharedMemoryItem[]>([]);
  const [key, setKey] = useState('');
  const [value, setValue] = useState('');
  const [scope, setScope] = useState<SharedMemoryItem['scope']>('global');
  const [tagsText, setTagsText] = useState('');

  const load = async () => {
    const data = await api.listMemory();
    setItems(data.items);
  };

  useEffect(() => {
    void load();
  }, []);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!key.trim() || !value.trim()) return;
    const tags = tagsText
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    await api.upsertMemory({ key: key.trim(), value: value.trim(), scope, tags });
    setKey('');
    setValue('');
    setTagsText('');
    await load();
    onNotify('Đã lưu ngữ cảnh vào Bộ nhớ chung', 'success');
  };

  return (
    <div className="page-container">
      <div className="page-header">
        <h1 className="page-title">Bộ nhớ chung (Shared Memory)</h1>
        <p className="page-subtitle">
          Lưu trữ phong cách thương hiệu, thông số video, negative prompt và ngữ cảnh chia sẻ đồng nhất giữa mọi tài khoản Muse AI &amp; MCP Tools.
        </p>
      </div>

      <div className="surface-card stack-md" style={{ marginBottom: 18 }}>
        <h2 className="surface-title">Thêm / Cập nhật ngữ cảnh dùng chung</h2>
        <form className="stack-md" onSubmit={handleSave}>
          <div className="form-grid">
            <div className="form-field">
              <label className="form-label" htmlFor="mem-key">
                Khóa (Key)
              </label>
              <input
                id="mem-key"
                className="input mono"
                placeholder="VD: brand_color_palette"
                value={key}
                onChange={(e) => setKey(e.target.value)}
                required
              />
            </div>

            <div className="form-grid">
              <div className="form-field">
                <label className="form-label" htmlFor="mem-scope">
                  Phạm vi
                </label>
                <select
                  id="mem-scope"
                  className="select"
                  value={scope}
                  onChange={(e) => setScope(e.target.value as SharedMemoryItem['scope'])}
                >
                  <option value="global">Global (Toàn hệ thống)</option>
                  <option value="pool">Pool API</option>
                  <option value="mcp">MCP Agents</option>
                </select>
              </div>
              <div className="form-field">
                <label className="form-label" htmlFor="mem-tags">
                  Thẻ (phân tách bằng dấu phẩy)
                </label>
                <input
                  id="mem-tags"
                  className="input"
                  placeholder="brand, video"
                  value={tagsText}
                  onChange={(e) => setTagsText(e.target.value)}
                />
              </div>
            </div>
          </div>

          <div className="form-field">
            <label className="form-label" htmlFor="mem-val">
              Nội dung ngữ cảnh
            </label>
            <textarea
              id="mem-val"
              className="textarea"
              style={{ fontFamily: 'var(--font-sans)', minHeight: 74 }}
              placeholder="Mô tả quy tắc, phong cách hoặc thông số muốn mọi tài khoản Muse AI tự động kế thừa..."
              value={value}
              onChange={(e) => setValue(e.target.value)}
              required
            />
          </div>

          <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
            <button type="submit" className="btn btn-primary">
              <Plus size={15} />
              Lưu vào Bộ nhớ chung
            </button>
          </div>
        </form>
      </div>

      <div className="two-col-grid">
        {items.map((item) => (
          <div key={item.id} className="surface-card stack-sm">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <code className="mono" style={{ fontWeight: 700 }}>
                {item.key}
              </code>
              <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
                <span className="badge badge-sky">{item.scope}</span>
                <button
                  type="button"
                  className="btn btn-icon-sm btn-danger"
                  onClick={async () => {
                    await api.deleteMemory(item.id);
                    await load();
                    onNotify(`Đã xóa khóa "${item.key}"`, 'info');
                  }}
                  title="Xóa"
                >
                  <Trash2 size={13} />
                </button>
              </div>
            </div>
            <p style={{ margin: 0, fontSize: 13.5, color: 'var(--text-secondary)' }}>{item.value}</p>
            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginTop: 4 }}>
              {item.tags.map((t) => (
                <span key={t} className="badge badge-neutral">
                  #{t}
                </span>
              ))}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
