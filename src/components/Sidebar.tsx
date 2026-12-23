import {
  Activity,
  BookOpen,
  Cpu,
  Database,
  FolderOpen,
  KeyRound,
  Moon,
  Network,
  ScrollText,
  ShieldCheck,
  Sparkles,
  Sun,
  Users,
  Zap,
} from 'lucide-react';
import type { OverviewResponse } from '../api/client';

export type NavPage =
  | 'accounts'
  | 'gateway'
  | 'mcp'
  | 'playground'
  | 'memory'
  | 'library'
  | 'logs'
  | 'prompts'
  | 'vault'
  | 'automation'
  | 'monitor';

interface SidebarProps {
  activePage: NavPage;
  onNavigate: (page: NavPage) => void;
  overviewData: OverviewResponse | null;
  theme: 'light' | 'dark';
  onToggleTheme: () => void;
}

export function Sidebar({ activePage, onNavigate, overviewData, theme, onToggleTheme }: SidebarProps) {
  const ready = overviewData?.overview.readyAccounts ?? 0;
  const total = overviewData?.overview.totalAccounts ?? 0;
  const avgQuota = overviewData?.overview.avgQuotaPct ?? 0;
  const mcpCount = overviewData?.counts.mcpTools ?? 6;
  const libraryCount = overviewData?.counts.library ?? 0;

  const poolItems: { id: NavPage; label: string; icon: typeof Users; badge?: string; dot?: boolean }[] = [
    { id: 'accounts', label: 'Tài khoản', icon: Users, badge: `${ready}/${total}` },
    { id: 'gateway', label: 'API Gateway', icon: Network, dot: true },
    { id: 'mcp', label: 'MCP', icon: Cpu, badge: String(mcpCount) },
    { id: 'playground', label: 'Playground', icon: Sparkles },
    { id: 'memory', label: 'Bộ nhớ chung', icon: Database },
    { id: 'library', label: 'Thư viện', icon: FolderOpen, badge: String(libraryCount) },
    { id: 'logs', label: 'Jobs & Logs', icon: ScrollText },
  ];

  const desktopItems: { id: NavPage; label: string; icon: typeof Users }[] = [
    { id: 'prompts', label: 'Thư viện Prompt', icon: BookOpen },
    { id: 'vault', label: 'Vault & Bảo mật', icon: ShieldCheck },
    { id: 'automation', label: 'Tự động hóa', icon: Zap },
    { id: 'monitor', label: 'Giám sát tài nguyên', icon: Activity },
  ];

  return (
    <aside className="sidebar" aria-label="Điều hướng chính">
      <div className="sidebar-brand">
        <div className="brand-avatar-wrap">
          <img src="/muse-mascot.jpg" alt="Many Muse Mascot" />
        </div>
        <div className="brand-title">Many Muse</div>
        <div className="brand-subtitle">v1.1.0 • Desktop Pool &amp; API</div>
      </div>

      <div className="nav-section-label">Quản lý Pool</div>
      <nav className="nav-list">
        {poolItems.map((item) => {
          const Icon = item.icon;
          const active = activePage === item.id;
          return (
            <button
              key={item.id}
              id={`nav-${item.id}`}
              type="button"
              className={`nav-item ${active ? 'active' : ''}`}
              onClick={() => onNavigate(item.id)}
            >
              <span className="nav-item-left">
                <Icon size={16} strokeWidth={1.9} />
                <span>{item.label}</span>
              </span>
              {item.badge && <span className="nav-badge">{item.badge}</span>}
              {item.dot && <span className="live-dot" title="Gateway đang hoạt động" />}
            </button>
          );
        })}
      </nav>

      <div className="nav-section-label" style={{ marginTop: 8 }}>
        Không gian Desktop
      </div>
      <nav className="nav-list">
        {desktopItems.map((item) => {
          const Icon = item.icon;
          const active = activePage === item.id;
          return (
            <button
              key={item.id}
              id={`nav-${item.id}`}
              type="button"
              className={`nav-item ${active ? 'active' : ''}`}
              onClick={() => onNavigate(item.id)}
            >
              <span className="nav-item-left">
                <Icon size={16} strokeWidth={1.9} />
                <span>{item.label}</span>
              </span>
            </button>
          );
        })}
      </nav>

      <div className="sidebar-footer">
        <div className="status-panel">
          <div className="status-row">
            <span>Local Pool</span>
            <span className="status-online">
              <span className="live-dot" />
              24/7 Online
            </span>
          </div>
          <div className="status-row">
            <span>Pool khả dụng</span>
            <strong>
              {ready} / {total}
            </strong>
          </div>
          <div className="status-row">
            <span>Quota TB</span>
            <strong>{avgQuota}%</strong>
          </div>

          <div className="sidebar-user-row">
            <span className="sidebar-email" title={overviewData?.settings.userEmail ?? 'admin@manymuse.local'}>
              <KeyRound size={11} style={{ display: 'inline', marginRight: 4, verticalAlign: -1 }} />
              {overviewData?.settings.userEmail ?? 'admin@manymuse.local'}
            </span>
            <button
              type="button"
              className="btn btn-icon-sm"
              onClick={onToggleTheme}
              title={theme === 'light' ? 'Chuyển sang giao diện tối' : 'Chuyển sang giao diện sáng'}
              aria-label="Đổi giao diện sáng tối"
            >
              {theme === 'light' ? <Moon size={14} /> : <Sun size={14} />}
            </button>
          </div>
        </div>
      </div>
    </aside>
  );
}
