import { Plus, Send, Star, Trash2 } from 'lucide-react';
import { useEffect, useState } from 'react';
import type { PromptTemplate } from '../../shared/types';
import { api } from '../api/client';

interface PromptLibraryPageProps {
  onSendToPlayground: (promptText: string) => void;
  onNotify: (text: string, type?: 'success' | 'error' | 'info') => void;
}

export function PromptLibraryPage({ onSendToPlayground, onNotify }: PromptLibraryPageProps) {
  const [prompts, setPrompts] = useState<PromptTemplate[]>([]);
  const [title, setTitle] = useState('');
  const [category, setCategory] = useState('Video');
  const [content, setContent] = useState('');

  const load = async () => {
    const data = await api.listPrompts();
    setPrompts(data.prompts);
  };

  useEffect(() => {
    void load();
  }, []);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || !content.trim()) return;
    await api.createPrompt({ title: title.trim(), category, content: content.trim() });
    setTitle('');
    setContent('');
    await load();
    onNotify('Đã thêm mẫu Prompt mới vào thư viện', 'success');
  };

  return (
    <div className="page-container">
      <div className="page-header">
        <h1 className="page-title">Thư viện Prompt</h1>
        <p className="page-subtitle">
          Quản lý các mẫu prompt có biến động <code className="mono">{'{{variable}}'}</code> và gửi trực tiếp sang Playground chỉ với 1 lần nhấn.
        </p>
      </div>

      <div className="surface-card stack-md" style={{ marginBottom: 18 }}>
        <h2 className="surface-title">Tạo mẫu Prompt mới</h2>
        <form className="stack-md" onSubmit={handleCreate}>
          <div className="form-grid">
            <div className="form-field">
              <label className="form-label" htmlFor="prm-title">
                Tiêu đề mẫu
              </label>
              <input
                id="prm-title"
                className="input"
                placeholder="VD: Video review sản phẩm 15s"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                required
              />
            </div>

            <div className="form-field">
              <label className="form-label" htmlFor="prm-cat">
                Danh mục
              </label>
              <select
                id="prm-cat"
                className="select"
                value={category}
                onChange={(e) => setCategory(e.target.value)}
              >
                <option value="Video">Video</option>
                <option value="Hình ảnh">Hình ảnh</option>
                <option value="Nội dung">Nội dung</option>
                <option value="Storyboard">Storyboard</option>
              </select>
            </div>
          </div>

          <div className="form-field">
            <label className="form-label" htmlFor="prm-body">
              Nội dung Prompt (dùng {'{{tên_biến}}'} để tự nhận diện tham số)
            </label>
            <textarea
              id="prm-body"
              className="textarea"
              style={{ fontFamily: 'var(--font-sans)', minHeight: 80 }}
              placeholder="VD: Tạo video 16:9 giới thiệu {{product}} dành cho {{audience}}..."
              value={content}
              onChange={(e) => setContent(e.target.value)}
              required
            />
          </div>

          <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
            <button type="submit" className="btn btn-primary">
              <Plus size={15} /> Lưu mẫu Prompt
            </button>
          </div>
        </form>
      </div>

      <div className="two-col-grid">
        {prompts.map((p) => (
          <article key={p.id} className="surface-card stack-sm">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <strong>{p.title}</strong>
                <span className="badge badge-neutral">{p.category}</span>
              </div>
              <div style={{ display: 'flex', gap: 6 }}>
                <button
                  type="button"
                  className="btn btn-icon-sm"
                  onClick={async () => {
                    await api.updatePrompt(p.id, { favorite: !p.favorite });
                    await load();
                  }}
                  title="Đánh dấu yêu thích"
                  style={{ color: p.favorite ? 'var(--amber)' : 'var(--text-muted)' }}
                >
                  <Star size={14} fill={p.favorite ? 'currentColor' : 'none'} />
                </button>
                <button
                  type="button"
                  className="btn btn-icon-sm btn-danger"
                  onClick={async () => {
                    await api.deletePrompt(p.id);
                    await load();
                    onNotify('Đã xóa mẫu Prompt', 'info');
                  }}
                  title="Xóa mẫu"
                >
                  <Trash2 size={13} />
                </button>
              </div>
            </div>

            <p style={{ margin: 0, fontSize: 13, color: 'var(--text-secondary)' }}>{p.content}</p>

            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: 6 }}>
              <div style={{ display: 'flex', gap: 5, flexWrap: 'wrap' }}>
                {p.variables.map((v) => (
                  <span key={v} className="badge badge-sky mono">
                    {`{{${v}}}`}
                  </span>
                ))}
              </div>
              <button
                type="button"
                className="btn btn-primary btn-sm"
                onClick={async () => {
                  await api.updatePrompt(p.id, { incrementUsage: true });
                  onSendToPlayground(p.content);
                }}
              >
                <Send size={12} /> Dùng trong Playground
              </button>
            </div>
          </article>
        ))}
      </div>
    </div>
  );
}
