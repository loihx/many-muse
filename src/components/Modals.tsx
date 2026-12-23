import { CheckCircle2, Cookie, ExternalLink, KeyRound, Lock, Search, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import type { MuseAccount } from '../../shared/types';
import type { NavPage } from './Sidebar';

// ============================================================================
// Account Create / Edit Modal
// ============================================================================
interface AccountFormModalProps {
  open: boolean;
  editing: MuseAccount | null;
  onClose: () => void;
  onSave: (payload: Record<string, unknown>, editingId?: string) => Promise<void>;
}

export function AccountFormModal({ open, editing, onClose, onSave }: AccountFormModalProps) {
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [workspaceTag, setWorkspaceTag] = useState('Personal');
  const [planName, setPlanName] = useState('Free plan');
  const [proxyInput, setProxyInput] = useState('system');
  const [cookieRaw, setCookieRaw] = useState('');
  const [notes, setNotes] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    if (editing) {
      setName(editing.name);
      setEmail(editing.email);
      setWorkspaceTag(editing.workspaceTag);
      setPlanName(editing.planName);
      setProxyInput(editing.proxyType === 'system' ? 'system' : `${editing.proxyType}://${editing.proxyHost}`);
      setCookieRaw('');
      setNotes(editing.notes);
    } else {
      setName('');
      setEmail('');
      setWorkspaceTag('Personal');
      setPlanName('Free plan');
      setProxyInput('system');
      setCookieRaw('');
      setNotes('');
    }
  }, [open, editing]);

  if (!open) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await onSave(
        {
          name: name.trim(),
          email: email.trim(),
          workspaceTag: workspaceTag.trim() || 'Personal',
          planName: planName.trim() || 'Free plan',
          proxyInput: proxyInput.trim(),
          cookieRaw: cookieRaw.trim() || undefined,
          notes,
        },
        editing?.id,
      );
      onClose();
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-card" role="dialog" aria-modal="true" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <div>
            <h2 className="modal-title">{editing ? `Chỉnh sửa ${editing.name}` : 'Thêm tài khoản Muse AI'}</h2>
            <p className="page-subtitle">
              Cookie và mật khẩu Proxy được mã hóa cục bộ bằng AES-256-GCM trong SQLite.
            </p>
          </div>
          <button type="button" className="btn btn-icon-sm" onClick={onClose} aria-label="Đóng">
            <X size={16} />
          </button>
        </div>

        <form className="stack-md" onSubmit={handleSubmit}>
          <div className="form-grid">
            <div className="form-field">
              <label className="form-label" htmlFor="acc-name">
                Tên hiển thị
              </label>
              <input
                id="acc-name"
                className="input"
                placeholder="VD: Muse #9"
                value={name}
                onChange={(e) => setName(e.target.value)}
              />
            </div>

            <div className="form-field">
              <label className="form-label" htmlFor="acc-email">
                Email tài khoản
              </label>
              <input
                id="acc-email"
                className="input"
                placeholder="muse.user@gmail.com"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
              />
            </div>
          </div>

          <div className="form-grid">
            <div className="form-field">
              <label className="form-label" htmlFor="acc-tag">
                Nhóm / Hồ sơ
              </label>
              <select
                id="acc-tag"
                className="select"
                value={workspaceTag}
                onChange={(e) => setWorkspaceTag(e.target.value)}
              >
                <option value="Personal">Personal</option>
                <option value="Pool Worker">Pool Worker</option>
                <option value="Team Studio">Team Studio</option>
                <option value="Backup">Backup</option>
              </select>
            </div>

            <div className="form-field">
              <label className="form-label" htmlFor="acc-plan">
                Gói cước
              </label>
              <select
                id="acc-plan"
                className="select"
                value={planName}
                onChange={(e) => setPlanName(e.target.value)}
              >
                <option value="Free plan">Free plan</option>
                <option value="Pro plan">Pro plan</option>
                <option value="Team plan">Team plan</option>
              </select>
            </div>
          </div>

          <div className="form-field">
            <label className="form-label" htmlFor="acc-proxy">
              Proxy riêng (HTTP / HTTPS / SOCKS5)
            </label>
            <input
              id="acc-proxy"
              className="input mono"
              placeholder="system hoặc socks5://user:pass@1.2.3.4:1080 hoặc host:port:user:pass"
              value={proxyInput}
              onChange={(e) => setProxyInput(e.target.value)}
            />
            <span className="form-hint">
              Để trống hoặc nhập <code className="mono">system</code> để dùng Proxy hệ thống tự động.
            </span>
          </div>

          <div className="form-field">
            <label className="form-label" htmlFor="acc-cookie">
              <Lock size={12} style={{ display: 'inline', marginRight: 5 }} />
              {editing ? 'Cập nhật Cookie mới (bỏ trống nếu giữ nguyên)' : 'Cookie phiên Muse AI (tùy chọn)'}
            </label>
            <textarea
              id="acc-cookie"
              className="textarea"
              placeholder='Dán mảng JSON từ Cookie-Editor hoặc chuỗi "__muse_session=...; muse_uid=..."'
              value={cookieRaw}
              onChange={(e) => setCookieRaw(e.target.value)}
            />
          </div>

          <div className="form-field">
            <label className="form-label" htmlFor="acc-notes">
              Ghi chú
            </label>
            <input
              id="acc-notes"
              className="input"
              placeholder="Ghi chú ngắn về tài khoản hoặc nguồn proxy..."
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
            />
          </div>

          <div className="modal-footer">
            <button type="button" className="btn" onClick={onClose}>
              Hủy
            </button>
            <button type="submit" className="btn btn-primary" disabled={saving}>
              {saving ? 'Đang lưu...' : editing ? 'Lưu thay đổi' : 'Tạo tài khoản'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

// ============================================================================
// Import Cookie Modal (AES-256-GCM)
// ============================================================================
interface ImportCookieModalProps {
  open: boolean;
  accounts: MuseAccount[];
  initialCookieText?: string;
  onClose: () => void;
  onImport: (payload: { accountId?: string; name?: string; cookieRaw: string; proxyInput?: string }) => Promise<void>;
}

export function ImportCookieModal({
  open,
  accounts,
  initialCookieText = '',
  onClose,
  onImport,
}: ImportCookieModalProps) {
  const [targetId, setTargetId] = useState('__new__');
  const [name, setName] = useState('');
  const [proxyInput, setProxyInput] = useState('system');
  const [cookieRaw, setCookieRaw] = useState('');
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (open) {
      setTargetId('__new__');
      setName('');
      setProxyInput('system');
      setCookieRaw(initialCookieText);
    }
  }, [open, initialCookieText]);

  if (!open) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    try {
      await onImport({
        accountId: targetId === '__new__' ? undefined : targetId,
        name: name.trim() || undefined,
        proxyInput: proxyInput.trim(),
        cookieRaw,
      });
      onClose();
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-card" role="dialog" aria-modal="true" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <div>
            <h2 className="modal-title">Import Cookie (Mã hóa AES-256-GCM)</h2>
            <p className="page-subtitle">
              Hỗ trợ chuỗi Cookie Header từ DevTools hoặc JSON xuất từ tiện ích Cookie-Editor / EditThisCookie.
            </p>
          </div>
          <button type="button" className="btn btn-icon-sm" onClick={onClose} aria-label="Đóng">
            <X size={16} />
          </button>
        </div>

        <form className="stack-md" onSubmit={handleSubmit}>
          <div className="form-field">
            <label className="form-label" htmlFor="imp-target">
              Đích nhập Cookie
            </label>
            <select
              id="imp-target"
              className="select"
              value={targetId}
              onChange={(e) => setTargetId(e.target.value)}
            >
              <option value="__new__">+ Tạo tài khoản Muse AI mới</option>
              {accounts.map((a) => (
                <option key={a.id} value={a.id}>
                  Cập nhật cho {a.name} ({a.email || a.id})
                </option>
              ))}
            </select>
          </div>

          {targetId === '__new__' && (
            <div className="form-grid">
              <div className="form-field">
                <label className="form-label" htmlFor="imp-name">
                  Tên tài khoản mới
                </label>
                <input
                  id="imp-name"
                  className="input"
                  placeholder={`Muse #${accounts.length + 1}`}
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                />
              </div>
              <div className="form-field">
                <label className="form-label" htmlFor="imp-proxy">
                  Proxy HTTP/SOCKS5
                </label>
                <input
                  id="imp-proxy"
                  className="input mono"
                  placeholder="system hoặc socks5://host:port"
                  value={proxyInput}
                  onChange={(e) => setProxyInput(e.target.value)}
                />
              </div>
            </div>
          )}

          <div className="form-field">
            <label className="form-label" htmlFor="imp-cookie-raw">
              Dữ liệu Cookie
            </label>
            <textarea
              id="imp-cookie-raw"
              className="textarea"
              required
              rows={5}
              placeholder='[{"name":"__muse_session","value":"...","domain":".muse.ai"}] hoặc __muse_session=...; muse_uid=...'
              value={cookieRaw}
              onChange={(e) => setCookieRaw(e.target.value)}
            />
          </div>

          <div className="modal-footer">
            <button type="button" className="btn" onClick={onClose}>
              Hủy
            </button>
            <button type="submit" className="btn btn-primary" disabled={loading || !cookieRaw.trim()}>
              <Cookie size={15} />
              {loading ? 'Đang mã hóa...' : 'Mã hóa & Lưu Cookie'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

// ============================================================================
// Two-Step Cookie Capture / Muse Login Wizard Modal (Photo 1)
// ============================================================================
interface TwoStepCookieModalProps {
  open: boolean;
  accounts: MuseAccount[];
  onClose: () => void;
  onOpenWindow: (accountId: string) => Promise<void>;
  onCaptureCookie: (accountId: string) => Promise<void>;
  onCreateAndOpen: () => Promise<MuseAccount>;
}

export function TwoStepCookieModal({
  open,
  accounts,
  onClose,
  onOpenWindow,
  onCaptureCookie,
  onCreateAndOpen,
}: TwoStepCookieModalProps) {
  const [selectedId, setSelectedId] = useState('');
  const [step, setStep] = useState<1 | 2>(1);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (open) {
      setSelectedId(accounts[0]?.id ?? '__new__');
      setStep(1);
    }
  }, [open, accounts]);

  if (!open) return null;

  const handleStep1 = async () => {
    setBusy(true);
    try {
      let target = selectedId;
      if (target === '__new__' || !target) {
        const created = await onCreateAndOpen();
        target = created.id;
        setSelectedId(created.id);
      } else {
        await onOpenWindow(target);
      }
      setStep(2);
    } finally {
      setBusy(false);
    }
  };

  const handleStep2 = async () => {
    if (!selectedId || selectedId === '__new__') return;
    setBusy(true);
    try {
      await onCaptureCookie(selectedId);
      onClose();
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-card" role="dialog" aria-modal="true" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <div>
            <h2 className="modal-title">Lấy Cookie Muse AI (2 bước)</h2>
            <p className="page-subtitle">
              Đăng nhập trực tiếp trong cửa sổ trình duyệt tách biệt rồi trích xuất Cookie tự động vào SQLite.
            </p>
          </div>
          <button type="button" className="btn btn-icon-sm" onClick={onClose} aria-label="Đóng">
            <X size={16} />
          </button>
        </div>

        <div className="stack-md">
          <div className="form-field">
            <label className="form-label" htmlFor="twostep-acc">
              Chọn tài khoản đích
            </label>
            <select
              id="twostep-acc"
              className="select"
              value={selectedId}
              onChange={(e) => setSelectedId(e.target.value)}
            >
              <option value="__new__">+ Tạo hồ sơ Muse mới &amp; mở đăng nhập</option>
              {accounts.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.name} — {a.proxyLabel}
                </option>
              ))}
            </select>
          </div>

          <div className="surface-card" style={{ padding: 14 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
              <strong>Bước 1: Mở phiên tách biệt &amp; đăng nhập muse.ai</strong>
              {step === 2 && <span className="badge badge-emerald">Đã mở</span>}
            </div>
            <p className="form-hint" style={{ margin: '0 0 10px' }}>
              Electron mở cửa sổ <code className="mono">persist:muse-*</code> với Proxy riêng của tài khoản.
            </p>
            <button type="button" className="btn btn-primary btn-sm" disabled={busy} onClick={handleStep1}>
              <ExternalLink size={14} />
              {busy && step === 1 ? 'Đang mở cửa sổ...' : 'Mở cửa sổ đăng nhập Muse AI'}
            </button>
          </div>

          <div className="surface-card" style={{ padding: 14 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
              <strong>Bước 2: Trích xuất &amp; mã hóa Cookie AES-256-GCM</strong>
            </div>
            <p className="form-hint" style={{ margin: '0 0 10px' }}>
              Sau khi đăng nhập xong trong cửa sổ Muse AI, nhấn nút dưới để lưu cookie vào Pool API.
            </p>
            <button
              type="button"
              className="btn btn-emerald btn-sm"
              disabled={busy || selectedId === '__new__'}
              onClick={handleStep2}
            >
              <CheckCircle2 size={14} />
              {busy && step === 2 ? 'Đang trích xuất...' : 'Thu thập Cookie & Lưu vào Pool'}
            </button>
          </div>
        </div>

        <div className="modal-footer">
          <button type="button" className="btn" onClick={onClose}>
            Đóng
          </button>
        </div>
      </div>
    </div>
  );
}

// ============================================================================
// Command Palette Modal (Ctrl+K)
// ============================================================================
interface CommandPaletteModalProps {
  open: boolean;
  accounts: MuseAccount[];
  onClose: () => void;
  onNavigate: (page: NavPage) => void;
  onOpenAccount: (id: string) => void;
}

const NAV_COMMANDS: { id: NavPage; label: string; hint: string }[] = [
  { id: 'accounts', label: 'Tài khoản Muse AI', hint: 'Quản lý Pool & Quick Login Slots' },
  { id: 'gateway', label: 'API Gateway', hint: 'Xoay vòng Pool & khóa API' },
  { id: 'mcp', label: 'MCP Server', hint: 'Model Context Protocol JSON-RPC' },
  { id: 'playground', label: 'Playground', hint: 'Thử nghiệm tạo văn bản / ảnh / video' },
  { id: 'memory', label: 'Bộ nhớ chung', hint: 'Ngữ cảnh chia sẻ giữa các tài khoản' },
  { id: 'library', label: 'Thư viện', hint: 'Tài nguyên đã tạo' },
  { id: 'logs', label: 'Jobs & Logs', hint: 'Nhật ký hoạt động theo thời gian thực' },
  { id: 'prompts', label: 'Thư viện Prompt', hint: 'Mẫu prompt tái sử dụng' },
  { id: 'vault', label: 'Vault & Bảo mật', hint: 'Kho mã hóa AES-256-GCM' },
  { id: 'automation', label: 'Tự động hóa', hint: 'Quy tắc Sync & Xoay vòng tự động' },
  { id: 'monitor', label: 'Giám sát tài nguyên', hint: 'CPU & RAM từng phiên tách biệt' },
];

export function CommandPaletteModal({
  open,
  accounts,
  onClose,
  onNavigate,
  onOpenAccount,
}: CommandPaletteModalProps) {
  const [query, setQuery] = useState('');

  useEffect(() => {
    if (open) setQuery('');
  }, [open]);

  if (!open) return null;

  const q = query.trim().toLowerCase();
  const matchedPages = NAV_COMMANDS.filter(
    (c) => !q || c.label.toLowerCase().includes(q) || c.hint.toLowerCase().includes(q),
  );
  const matchedAccounts = accounts
    .filter(
      (a) =>
        !q ||
        a.name.toLowerCase().includes(q) ||
        a.email.toLowerCase().includes(q) ||
        a.proxyLabel.toLowerCase().includes(q),
    )
    .slice(0, 6);

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-card" style={{ maxWidth: 520, padding: 16 }} onClick={(e) => e.stopPropagation()}>
        <div className="input-search-wrap" style={{ width: '100%', marginBottom: 12 }}>
          <Search size={15} />
          <input
            autoFocus
            className="input input-with-icon"
            placeholder="Nhập tên trang hoặc tài khoản Muse AI..."
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
        </div>

        <div className="stack-sm" style={{ maxHeight: 360, overflowY: 'auto' }}>
          <div className="nav-section-label" style={{ padding: '4px 8px' }}>
            Điều hướng nhanh
          </div>
          {matchedPages.map((p) => (
            <button
              key={p.id}
              type="button"
              className="command-item"
              onClick={() => {
                onNavigate(p.id);
                onClose();
              }}
            >
              <span>
                <strong>{p.label}</strong>
                <span style={{ marginLeft: 8, fontSize: 12, color: 'var(--text-muted)' }}>{p.hint}</span>
              </span>
              <span className="kbd-hint">Đi tới</span>
            </button>
          ))}

          {matchedAccounts.length > 0 && (
            <>
              <div className="nav-section-label" style={{ padding: '8px 8px 4px' }}>
                Mở nhanh phiên tài khoản
              </div>
              {matchedAccounts.map((acc) => (
                <button
                  key={acc.id}
                  type="button"
                  className="command-item"
                  onClick={() => {
                    onOpenAccount(acc.id);
                    onClose();
                  }}
                >
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
                    <KeyRound size={14} />
                    <strong>{acc.name}</strong>
                    <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>Còn {acc.quotaRemainingPct}%</span>
                  </span>
                  <span className="badge badge-emerald">Mở phiên</span>
                </button>
              ))}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
