import {
  ClipboardPaste,
  Cookie,
  Download,
  FolderClosed,
  Globe,
  HardDrive,
  KeyRound,
  Mail,
  Play,
  PlayCircle,
  Plus,
  RefreshCw,
  Search,
  Share2,
  Square,
  Trash2,
} from 'lucide-react';
import { useMemo, useState } from 'react';
import type { MuseAccount, PoolOverview, QuickLoginSlot } from '../../shared/types';
import { AccountCard } from '../components/AccountCard';
import { AccountFormModal, ImportCookieModal, TwoStepCookieModal } from '../components/Modals';

interface AccountsPageProps {
  accounts: MuseAccount[];
  quickSlots: QuickLoginSlot[];
  overview: PoolOverview | null;
  syncingAll: boolean;
  onSyncAll: () => Promise<void>;
  onSyncOne: (id: string) => Promise<void>;
  onCreateOrUpdate: (payload: Record<string, unknown>, editingId?: string) => Promise<void>;
  onImportCookie: (payload: {
    accountId?: string;
    name?: string;
    cookieRaw: string;
    proxyInput?: string;
  }) => Promise<void>;
  onToggleEnabled: (account: MuseAccount) => Promise<void>;
  onDelete: (account: MuseAccount) => Promise<void>;
  onSessionAction: (id: string, action: 'open' | 'close' | 'restart' | 'capture-cookie') => Promise<void>;
  onCreateAndOpenLogin: () => Promise<MuseAccount>;
  onBulkAction: (ids: string[], action: 'sync' | 'enable' | 'disable' | 'close_sessions' | 'delete') => Promise<void>;
  onExportAccounts: () => Promise<void>;
  onQuickSlotAction: (provider: string, action: 'open' | 'close') => Promise<void>;
  onNotify: (text: string, type?: 'success' | 'error' | 'info') => void;
}

export function AccountsPage({
  accounts,
  quickSlots,
  overview,
  syncingAll,
  onSyncAll,
  onSyncOne,
  onCreateOrUpdate,
  onImportCookie,
  onToggleEnabled,
  onDelete,
  onSessionAction,
  onCreateAndOpenLogin,
  onBulkAction,
  onExportAccounts,
  onQuickSlotAction,
  onNotify,
}: AccountsPageProps) {
  const [search, setSearch] = useState('');
  const [filterTab, setFilterTab] = useState<'all' | 'ready' | 'active' | 'exhausted'>('all');
  const [sortBy, setSortBy] = useState<'newest' | 'quota' | 'name' | 'active'>('newest');
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [busyIds, setBusyIds] = useState<Record<string, boolean>>({});

  const [formOpen, setFormOpen] = useState(false);
  const [editingAccount, setEditingAccount] = useState<MuseAccount | null>(null);
  const [importOpen, setImportOpen] = useState(false);
  const [importInitialText, setImportInitialText] = useState('');
  const [twoStepOpen, setTwoStepOpen] = useState(false);

  const setBusy = (id: string, val: boolean) => {
    setBusyIds((prev) => ({ ...prev, [id]: val }));
  };

  const counts = useMemo(() => {
    const ready = accounts.filter((a) => a.enabled && a.status === 'ready').length;
    const active = accounts.filter((a) => a.sessionState === 'active').length;
    const exhausted = accounts.filter((a) => a.status === 'exhausted' || a.quotaRemainingPct <= 0).length;
    return { all: accounts.length, ready, active, exhausted };
  }, [accounts]);

  const filteredAccounts = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = accounts.filter((a) => {
      if (filterTab === 'ready' && !(a.enabled && a.status === 'ready')) return false;
      if (filterTab === 'active' && a.sessionState !== 'active') return false;
      if (filterTab === 'exhausted' && !(a.status === 'exhausted' || a.quotaRemainingPct <= 0)) return false;
      if (!q) return true;
      return (
        a.name.toLowerCase().includes(q) ||
        a.email.toLowerCase().includes(q) ||
        a.proxyLabel.toLowerCase().includes(q) ||
        a.id.toLowerCase().includes(q) ||
        a.workspaceTag.toLowerCase().includes(q)
      );
    });

    return [...list].sort((a, b) => {
      if (sortBy === 'quota') return b.quotaRemainingPct - a.quotaRemainingPct;
      if (sortBy === 'name') return a.name.localeCompare(b.name, 'vi', { numeric: true });
      if (sortBy === 'active') {
        const ta = a.lastActiveAt ? new Date(a.lastActiveAt).getTime() : 0;
        const tb = b.lastActiveAt ? new Date(b.lastActiveAt).getTime() : 0;
        return tb - ta;
      }
      return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
    });
  }, [accounts, search, filterTab, sortBy]);

  const handlePasteClipboardAndAdd = async () => {
    try {
      const clipText = await navigator.clipboard.readText();
      if (clipText && clipText.trim()) {
        try {
          await onImportCookie({ cookieRaw: clipText.trim() });
          return;
        } catch {
          setImportInitialText(clipText);
          setImportOpen(true);
          onNotify('Dữ liệu Clipboard chưa đúng chuẩn Cookie — vui lòng kiểm tra lại trong khung Import.', 'info');
          return;
        }
      }
    } catch {
      // Clipboard API permission unavailable in preview iframe -> open modal directly
    }
    setImportInitialText('');
    setImportOpen(true);
    onNotify('Dán chuỗi Cookie (JSON hoặc Header) vào khung để tự động mã hóa AES-256-GCM.', 'info');
  };

  const toggleSelect = (id: string) => {
    setSelectedIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  const runWithBusy = async (id: string, fn: () => Promise<void>) => {
    setBusy(id, true);
    try {
      await fn();
    } finally {
      setBusy(id, false);
    }
  };

  const renderSlotIcon = (provider: QuickLoginSlot['provider']) => {
    if (provider === 'gdrive') return <HardDrive size={20} style={{ color: '#0F9D58' }} />;
    if (provider === 'gmail') return <Mail size={20} style={{ color: '#EA4335' }} />;
    if (provider === 'youtube') return <PlayCircle size={20} style={{ color: '#FF0000' }} />;
    return <Share2 size={20} style={{ color: '#1877F2' }} />;
  };

  return (
    <div className="page-container">
      {/* Header (Photo 1) */}
      <div className="page-header">
        <h1 className="page-title">Tài khoản Muse AI</h1>
        <p className="page-subtitle">
          Thêm tài khoản bằng Import Cookie (mã hóa AES-256-GCM trong SQLite), gắn Proxy HTTP/SOCKS5 riêng và mở phiên trình duyệt tách biệt.
        </p>
      </div>

      {/* Primary Action Bar (Photo 1 + Photo 2) */}
      <div className="action-bar">
        <button
          id="btn-sync-quota-all"
          type="button"
          className="btn"
          disabled={syncingAll}
          onClick={onSyncAll}
        >
          <RefreshCw size={15} className={syncingAll ? 'spin' : ''} />
          {syncingAll ? 'Đang đồng bộ...' : 'Sync Quota'}
        </button>

        <button
          id="btn-login-muse"
          type="button"
          className="btn btn-primary"
          onClick={() => setTwoStepOpen(true)}
        >
          <Globe size={15} />
          Đăng nhập Muse
        </button>

        <button
          id="btn-paste-clipboard"
          type="button"
          className="btn"
          onClick={handlePasteClipboardAndAdd}
        >
          <ClipboardPaste size={15} />
          Dán từ Clipboard &amp; Thêm
        </button>

        <button
          id="btn-import-cookie"
          type="button"
          className="btn"
          onClick={() => {
            setImportInitialText('');
            setImportOpen(true);
          }}
        >
          <Cookie size={15} />
          Import Cookie
        </button>

        <button
          id="btn-two-step-cookie"
          type="button"
          className="btn"
          onClick={() => setTwoStepOpen(true)}
        >
          <KeyRound size={15} />
          Lấy Cookie (2 bước)
        </button>

        <button
          id="btn-add-account"
          type="button"
          className="btn"
          onClick={() => {
            setEditingAccount(null);
            setFormOpen(true);
          }}
        >
          <Plus size={15} />
          Thêm tài khoản
        </button>

        <button type="button" className="btn" onClick={onExportAccounts}>
          <Download size={15} />
          Xuất JSON
        </button>
      </div>

      {/* 4 KPI Cards (Photo 1) */}
      <section className="kpi-grid" aria-label="Thống kê Pool tài khoản">
        <div className="kpi-card">
          <div className="kpi-label">Tổng tài khoản</div>
          <div className="kpi-value">{overview?.totalAccounts ?? accounts.length}</div>
          <div className="kpi-sub">{overview?.runningSessions ?? 0} phiên trình duyệt đang mở</div>
        </div>

        <div className="kpi-card">
          <div className="kpi-label">Sẵn sàng nhận request</div>
          <div className="kpi-value emerald">{overview?.readyAccounts ?? counts.ready}</div>
          <div className="kpi-sub">Đang hoạt động trong Pool Gateway</div>
        </div>

        <div className="kpi-card">
          <div className="kpi-label">Hết quota</div>
          <div className={`kpi-value ${(overview?.exhaustedAccounts ?? 0) > 0 ? 'rose' : ''}`}>
            {overview?.exhaustedAccounts ?? counts.exhausted}
          </div>
          <div className="kpi-sub">Tự động chuyển sang tài khoản dự phòng</div>
        </div>

        <div className="kpi-card">
          <div className="kpi-label">Quota còn lại TB</div>
          <div className="kpi-value">{overview?.avgQuotaPct ?? 0}%</div>
          <div className="kpi-sub">Mã hóa Cookie chuẩn AES-256-GCM</div>
        </div>
      </section>

      {/* Search, Filter Pills & Sort Bar */}
      <div className="filter-bar">
        <div className="filter-left">
          <div className="input-search-wrap">
            <Search size={15} />
            <input
              id="account-search-input"
              className="input input-with-icon"
              placeholder="Tìm theo tên, email, proxy hoặc ID..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>

          <div className="pill-group" role="tablist">
            <button
              type="button"
              className={`filter-pill ${filterTab === 'all' ? 'active' : ''}`}
              onClick={() => setFilterTab('all')}
            >
              Tất cả <span>{counts.all}</span>
            </button>
            <button
              type="button"
              className={`filter-pill ${filterTab === 'ready' ? 'active' : ''}`}
              onClick={() => setFilterTab('ready')}
            >
              Sẵn sàng <span>{counts.ready}</span>
            </button>
            <button
              type="button"
              className={`filter-pill ${filterTab === 'active' ? 'active' : ''}`}
              onClick={() => setFilterTab('active')}
            >
              Đang chạy <span>{counts.active}</span>
            </button>
            {counts.exhausted > 0 && (
              <button
                type="button"
                className={`filter-pill ${filterTab === 'exhausted' ? 'active' : ''}`}
                onClick={() => setFilterTab('exhausted')}
              >
                Hết quota <span>{counts.exhausted}</span>
              </button>
            )}
          </div>
        </div>

        <select
          aria-label="Sắp xếp tài khoản"
          className="select select-compact"
          value={sortBy}
          onChange={(e) => setSortBy(e.target.value as typeof sortBy)}
        >
          <option value="newest">Mới nhất</option>
          <option value="quota">Quota cao nhất</option>
          <option value="name">Tên A-Z</option>
          <option value="active">Hoạt động gần đây</option>
        </select>
      </div>

      {/* Bulk Action Bar (Photo 2) */}
      {selectedIds.length > 0 && (
        <div className="bulk-bar">
          <span>
            Đã chọn <strong>{selectedIds.length}</strong> tài khoản
          </span>
          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
            <button
              type="button"
              className="btn btn-sm"
              onClick={async () => {
                await onBulkAction(selectedIds, 'sync');
                setSelectedIds([]);
              }}
            >
              <RefreshCw size={13} /> Sync hàng loạt
            </button>
            <button
              type="button"
              className="btn btn-sm"
              onClick={async () => {
                await onBulkAction(selectedIds, 'close_sessions');
                setSelectedIds([]);
              }}
            >
              <Square size={12} /> Đóng phiên
            </button>
            <button
              type="button"
              className="btn btn-sm"
              onClick={async () => {
                await onBulkAction(selectedIds, 'enable');
                setSelectedIds([]);
              }}
            >
              Bật tất cả
            </button>
            <button
              type="button"
              className="btn btn-sm btn-danger"
              onClick={async () => {
                await onBulkAction(selectedIds, 'delete');
                setSelectedIds([]);
              }}
            >
              <Trash2 size={13} /> Xóa
            </button>
            <button type="button" className="btn btn-sm" onClick={() => setSelectedIds([])}>
              Bỏ chọn
            </button>
          </div>
        </div>
      )}

      {/* Account Grid */}
      {filteredAccounts.length === 0 ? (
        <div className="surface-card" style={{ textAlign: 'center', padding: 40 }}>
          <FolderClosed size={28} style={{ color: 'var(--text-muted)', marginBottom: 8 }} />
          <div style={{ fontWeight: 600, marginBottom: 4 }}>Không tìm thấy tài khoản phù hợp</div>
          <div className="form-hint">Thử đổi từ khóa tìm kiếm hoặc thêm mới tài khoản Muse AI.</div>
        </div>
      ) : (
        <div className="accounts-grid">
          {filteredAccounts.map((acc) => (
            <AccountCard
              key={acc.id}
              account={acc}
              selected={selectedIds.includes(acc.id)}
              busy={Boolean(busyIds[acc.id])}
              onToggleSelect={toggleSelect}
              onOpenSession={(id) => runWithBusy(id, () => onSessionAction(id, 'open'))}
              onCloseSession={(id) => runWithBusy(id, () => onSessionAction(id, 'close'))}
              onRestartSession={(id) => runWithBusy(id, () => onSessionAction(id, 'restart'))}
              onSync={(id) => runWithBusy(id, () => onSyncOne(id))}
              onEdit={(a) => {
                setEditingAccount(a);
                setFormOpen(true);
              }}
              onToggleEnabled={(a) => runWithBusy(a.id, () => onToggleEnabled(a))}
              onDelete={(a) => runWithBusy(a.id, () => onDelete(a))}
            />
          ))}
        </div>
      )}

      {/* Quick Login Slots (Photo 2) */}
      <div className="section-heading">
        <span>Quick Login Slots — Phiên đăng nhập tách biệt</span>
        <span className="form-hint">Mỗi dịch vụ chạy trên partition độc lập, không xung đột cookie</span>
      </div>

      <div className="quick-slots-grid">
        {quickSlots.map((slot) => {
          const isOpen = slot.sessionState === 'active';
          return (
            <div key={slot.id} className="quick-slot-card">
              <div className="quick-slot-icon">{renderSlotIcon(slot.provider)}</div>
              <div className="quick-slot-title">{slot.name}</div>
              <div className="quick-slot-desc">{slot.description}</div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginTop: 4 }}>
                <span className={`badge ${isOpen ? 'badge-emerald' : 'badge-neutral'}`}>
                  {isOpen ? 'Đang mở' : `Phiên tách biệt • ${slot.openedCount}×`}
                </span>
              </div>
              <div style={{ display: 'flex', gap: 6, marginTop: 4 }}>
                {isOpen ? (
                  <button
                    type="button"
                    className="btn btn-sm"
                    onClick={() => onQuickSlotAction(slot.provider, 'close')}
                  >
                    <Square size={12} fill="currentColor" />
                    Đóng phiên
                  </button>
                ) : (
                  <button
                    type="button"
                    className="btn btn-primary btn-sm"
                    onClick={() => onQuickSlotAction(slot.provider, 'open')}
                  >
                    <Play size={12} fill="currentColor" />
                    Mở nhanh
                  </button>
                )}
              </div>
            </div>
          );
        })}
      </div>

      {/* Modals */}
      <AccountFormModal
        open={formOpen}
        editing={editingAccount}
        onClose={() => setFormOpen(false)}
        onSave={onCreateOrUpdate}
      />

      <ImportCookieModal
        open={importOpen}
        accounts={accounts}
        initialCookieText={importInitialText}
        onClose={() => setImportOpen(false)}
        onImport={onImportCookie}
      />

      <TwoStepCookieModal
        open={twoStepOpen}
        accounts={accounts}
        onClose={() => setTwoStepOpen(false)}
        onOpenWindow={(id) => onSessionAction(id, 'open')}
        onCaptureCookie={(id) => onSessionAction(id, 'capture-cookie')}
        onCreateAndOpen={onCreateAndOpenLogin}
      />
    </div>
  );
}
