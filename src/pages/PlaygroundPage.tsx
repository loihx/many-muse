import { Film, Image, MessageSquareText, Send, Sparkles } from 'lucide-react';
import { useEffect, useState } from 'react';
import type { MuseAccount } from '../../shared/types';
import { api } from '../api/client';

interface PlaygroundPageProps {
  accounts: MuseAccount[];
  initialPrompt?: string;
  onClearInitialPrompt?: () => void;
  onNotify: (text: string, type?: 'success' | 'error' | 'info') => void;
  onRefreshGlobal: () => Promise<void>;
}

interface RunHistoryItem {
  id: string;
  accountName: string;
  mode: string;
  model: string;
  prompt: string;
  output: string;
  latencyMs: number;
  tokensUsed: number;
  remainingQuotaPct: number;
}

export function PlaygroundPage({
  accounts,
  initialPrompt,
  onClearInitialPrompt,
  onNotify,
  onRefreshGlobal,
}: PlaygroundPageProps) {
  const [prompt, setPrompt] = useState(
    'Tạo video 16:9 giới thiệu sản phẩm công nghệ tối giản với ánh sáng studio dịu nhẹ và chuyển động camera dolly mượt.',
  );
  const [mode, setMode] = useState<'text' | 'image' | 'video'>('video');
  const [accountId, setAccountId] = useState('auto');
  const [running, setRunning] = useState(false);
  const [history, setHistory] = useState<RunHistoryItem[]>([]);

  useEffect(() => {
    if (initialPrompt) {
      setPrompt(initialPrompt);
      onClearInitialPrompt?.();
    }
  }, [initialPrompt, onClearInitialPrompt]);

  const handleRun = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!prompt.trim()) return;
    setRunning(true);
    try {
      const res = await api.runPlayground({
        prompt: prompt.trim(),
        mode,
        accountId,
      });
      setHistory((prev) => [{ ...res, prompt: prompt.trim() }, ...prev]);
      await onRefreshGlobal();
      onNotify(`Hoàn tất qua ${res.accountName} (${res.latencyMs}ms)`, 'success');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Lỗi thực thi Playground', 'error');
    } finally {
      setRunning(false);
    }
  };

  return (
    <div className="page-container">
      <div className="page-header">
        <h1 className="page-title">Muse AI Playground</h1>
        <p className="page-subtitle">
          Kiểm thử điều phối Pool trực tiếp — hệ thống tự động áp dụng Bộ nhớ chung, trừ quota tương ứng và lưu kết quả vào Thư viện.
        </p>
      </div>

      <div className="two-col-grid">
        <form className="surface-card stack-md" onSubmit={handleRun}>
          <div className="form-grid">
            <div className="form-field">
              <label className="form-label">Chế độ tạo nội dung</label>
              <div style={{ display: 'flex', gap: 6 }}>
                {(
                  [
                    ['text', 'Văn bản', MessageSquareText],
                    ['image', 'Hình ảnh', Image],
                    ['video', 'Video', Film],
                  ] as const
                ).map(([m, label, Icon]) => (
                  <button
                    key={m}
                    type="button"
                    className={`btn btn-sm ${mode === m ? 'btn-primary' : ''}`}
                    style={{ flex: 1 }}
                    onClick={() => setMode(m)}
                  >
                    <Icon size={14} />
                    {label}
                  </button>
                ))}
              </div>
            </div>

            <div className="form-field">
              <label className="form-label" htmlFor="pg-account">
                Tài khoản thực thi
              </label>
              <select
                id="pg-account"
                className="select"
                value={accountId}
                onChange={(e) => setAccountId(e.target.value)}
              >
                <option value="auto">Tự động chọn theo chiến lược Pool</option>
                {accounts
                  .filter((a) => a.enabled)
                  .map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.name} — Còn {a.quotaRemainingPct}% ({a.proxyLabel})
                    </option>
                  ))}
              </select>
            </div>
          </div>

          <div className="form-field">
            <label className="form-label" htmlFor="pg-prompt">
              Prompt đầu vào
            </label>
            <textarea
              id="pg-prompt"
              className="textarea"
              rows={6}
              style={{ fontFamily: 'var(--font-sans)', fontSize: 13.5 }}
              value={prompt}
              onChange={(e) => setPrompt(e.target.value)}
              placeholder="Nhập mô tả nội dung muốn tạo với Muse AI..."
            />
          </div>

          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <span className="form-hint">
              Chi phí ước tính: {mode === 'video' ? '4%' : mode === 'image' ? '2%' : '1%'} quota tuần
            </span>
            <button type="submit" className="btn btn-primary" disabled={running || !prompt.trim()}>
              <Send size={14} />
              {running ? 'Đang gửi qua Pool...' : 'Chạy thử qua Pool'}
            </button>
          </div>
        </form>

        <div className="surface-card stack-md">
          <div className="surface-header" style={{ marginBottom: 0 }}>
            <h2 className="surface-title">
              <Sparkles size={15} style={{ display: 'inline', marginRight: 6 }} />
              Phản hồi &amp; Kết quả định tuyến
            </h2>
            {history.length > 0 && <span className="badge badge-emerald">{history.length} lượt chạy</span>}
          </div>

          {history.length === 0 ? (
            <div className="quota-panel" style={{ padding: 28, textAlign: 'center', color: 'var(--text-muted)' }}>
              Chưa có lượt chạy nào trong phiên này. Nhấn <strong>Chạy thử qua Pool</strong> để kiểm tra định tuyến tài khoản.
            </div>
          ) : (
            <div className="stack-sm" style={{ maxHeight: 420, overflowY: 'auto' }}>
              {history.map((item) => (
                <div key={item.id} className="quota-panel" style={{ padding: 12 }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <strong>{item.accountName}</strong>
                    <span className="badge badge-sky mono">
                      {item.model} • {item.latencyMs}ms
                    </span>
                  </div>
                  <pre className="code-block" style={{ marginTop: 6 }}>
                    {item.output}
                  </pre>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
