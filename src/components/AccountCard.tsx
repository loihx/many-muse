import {
  Play,
  Power,
  RefreshCw,
  RotateCcw,
  Settings2,
  Square,
  Trash2,
} from 'lucide-react';
import type { MuseAccount } from '../../shared/types';

function formatRelativeTime(iso: string | null): string {
  if (!iso) return 'chưa chạy';
  const diffSec = Math.max(0, Math.floor((Date.now() - new Date(iso).getTime()) / 1000));
  if (diffSec < 60) return `${diffSec} giây trước`;
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin} phút trước`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr} giờ trước`;
  return `${Math.floor(diffHr / 24)} ngày trước`;
}

interface AccountCardProps {
  account: MuseAccount;
  selected: boolean;
  busy: boolean;
  onToggleSelect: (id: string) => void;
  onOpenSession: (id: string) => void;
  onCloseSession: (id: string) => void;
  onRestartSession: (id: string) => void;
  onSync: (id: string) => void;
  onEdit: (account: MuseAccount) => void;
  onToggleEnabled: (account: MuseAccount) => void;
  onDelete: (account: MuseAccount) => void;
}

export function AccountCard({
  account,
  selected,
  busy,
  onToggleSelect,
  onOpenSession,
  onCloseSession,
  onRestartSession,
  onSync,
  onEdit,
  onToggleEnabled,
  onDelete,
}: AccountCardProps) {
  const isActive = account.sessionState === 'active';
  const isIdle = account.sessionState === 'idle';

  const statusBadge = !account.enabled
    ? { label: 'Đã tắt', cls: 'badge-neutral' }
    : account.quotaRemainingPct <= 0 || account.status === 'exhausted'
      ? { label: 'Hết quota', cls: 'badge-rose' }
      : { label: 'Sẵn sàng', cls: 'badge-emerald' };

  const progressClass =
    account.quotaRemainingPct <= 15
      ? 'progress-fill-rose'
      : account.quotaRemainingPct <= 45
        ? 'progress-fill-amber'
        : 'progress-fill-emerald';

  const dotClass = !account.enabled
    ? ''
    : account.quotaRemainingPct <= 0
      ? 'exhausted'
      : isIdle
        ? 'idle'
        : 'ready';

  return (
    <article className={`account-card ${!account.enabled ? 'is-disabled' : ''}`}>
      {/* Header */}
      <div className="account-card-head">
        <div className="account-identity">
          <input
            type="checkbox"
            className="account-checkbox"
            checked={selected}
            onChange={() => onToggleSelect(account.id)}
            aria-label={`Chọn ${account.name}`}
          />
          <div
            className="avatar-wrap"
            style={{ boxShadow: `inset 0 0 0 2px ${account.avatarColor}40` }}
          >
            <img src="/muse-mascot.jpg" alt={account.name} />
            <span className={`avatar-dot ${dotClass}`} />
          </div>
          <div className="account-meta">
            <div className="account-name" title={account.email || account.name}>
              {account.name}
            </div>
            <div className="account-proxy" title={account.proxyLabel}>
              {account.proxyLabel}
            </div>
          </div>
        </div>

        <span className={`badge ${statusBadge.cls}`}>{statusBadge.label}</span>
      </div>

      {/* Session & Resource Telemetry Strip (Photo 2) */}
      <div className="session-strip">
        <span className="session-strip-left">
          <span
            className="live-dot"
            style={{
              background: isActive ? 'var(--emerald)' : isIdle ? 'var(--amber)' : 'var(--text-muted)',
            }}
          />
          {isActive ? (
            <span>
              Đang chạy • <strong className="mono">{account.cpuPercent}%</strong> •{' '}
              <strong className="mono">{account.ramMb} MB</strong>
            </span>
          ) : isIdle ? (
            <span>Đã lưu phiên • {formatRelativeTime(account.lastActiveAt)}</span>
          ) : (
            <span>Chưa mở • {account.workspaceTag}</span>
          )}
        </span>
        <span className="mono" style={{ fontSize: 11, color: 'var(--text-muted)' }}>
          {account.openedCount}×
        </span>
      </div>

      {/* Quota Box (Photo 1) */}
      <div className="quota-panel">
        <div className="quota-row">
          <span style={{ fontWeight: 600 }}>{account.planName}</span>
          <span style={{ fontWeight: 600 }}>Còn {account.quotaRemainingPct}%</span>
        </div>

        <div className="progress-track">
          <div className={progressClass} style={{ width: `${account.quotaRemainingPct}%` }} />
        </div>

        <div className="quota-row quota-row-muted">
          <span>{account.weeklyResetLabel}</span>
          <span className="mono">
            Req {account.reqCount} • Img {account.imgCount} • Vid {account.vidCount}
          </span>
        </div>

        <div className="quota-row quota-row-muted" style={{ marginTop: 2 }}>
          <span>Additional tokens</span>
          <span>
            <strong style={{ color: 'var(--text-primary)' }}>{account.tokensUsedPct}%</strong> used (
            {account.tokensLeftLabel})
          </span>
        </div>

        <div className="progress-track">
          <div
            className="progress-fill-ink"
            style={{ width: `${Math.max(4, 100 - account.tokensUsedPct)}%` }}
          />
        </div>
      </div>

      {/* Actions Footer */}
      <div className="account-card-footer">
        <div className="account-footer-left">
          {isActive ? (
            <button
              type="button"
              className="btn btn-sm"
              disabled={busy}
              onClick={() => onCloseSession(account.id)}
              title="Đóng cửa sổ phiên (vẫn lưu session)"
            >
              <Square size={12} fill="currentColor" />
              Đóng
            </button>
          ) : (
            <button
              type="button"
              className="btn btn-primary btn-sm"
              disabled={busy || !account.enabled}
              onClick={() => onOpenSession(account.id)}
              title="Mở phiên trình duyệt tách biệt cho Muse AI"
            >
              <Play size={12} fill="currentColor" />
              Mở
            </button>
          )}

          <button
            type="button"
            className="btn btn-sm"
            disabled={busy}
            onClick={() => onSync(account.id)}
            title="Đồng bộ Quota & Token"
          >
            <RefreshCw size={12} className={busy ? 'spin' : ''} />
            Sync
          </button>

          <button
            type="button"
            className="btn btn-sm"
            disabled={busy}
            onClick={() => onEdit(account)}
            title="Sửa tài khoản, Proxy & Cookie"
          >
            <Settings2 size={12} />
            Sửa
          </button>
        </div>

        <div className="account-footer-right">
          {isActive && (
            <button
              type="button"
              className="btn btn-icon-sm"
              disabled={busy}
              onClick={() => onRestartSession(account.id)}
              title="Khởi động lại phiên"
              aria-label="Khởi động lại phiên"
            >
              <RotateCcw size={13} />
            </button>
          )}

          <button
            type="button"
            className="btn btn-icon-sm"
            disabled={busy}
            onClick={() => onToggleEnabled(account)}
            title={account.enabled ? 'Tạm tắt tài khoản khỏi Pool' : 'Kích hoạt lại tài khoản'}
            aria-label="Bật tắt tài khoản"
            style={{ color: account.enabled ? 'var(--emerald-text)' : 'var(--text-muted)' }}
          >
            <Power size={13} />
          </button>

          <button
            type="button"
            className="btn btn-icon-sm btn-danger"
            disabled={busy}
            onClick={() => onDelete(account)}
            title="Xóa tài khoản"
            aria-label="Xóa tài khoản"
          >
            <Trash2 size={13} />
          </button>
        </div>
      </div>
    </article>
  );
}
