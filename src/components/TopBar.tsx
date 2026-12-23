import { Monitor, Moon, RefreshCw, Search, Sun } from 'lucide-react';
import type { OverviewResponse } from '../api/client';

interface TopBarProps {
  overviewData: OverviewResponse | null;
  theme: 'light' | 'dark';
  syncingAll: boolean;
  onOpenCommandPalette: () => void;
  onToggleTheme: () => void;
  onQuickSync: () => void;
}

export function TopBar({
  overviewData,
  theme,
  syncingAll,
  onOpenCommandPalette,
  onToggleTheme,
  onQuickSync,
}: TopBarProps) {
  const running = overviewData?.overview.runningSessions ?? 0;
  const cpu = overviewData?.overview.totalCpuPct ?? 0;
  const ram = overviewData?.overview.totalRamMb ?? 0;
  const isElectron = overviewData?.overview.isElectron ?? false;

  return (
    <header className="topbar">
      <button
        id="open-command-palette"
        type="button"
        className="topbar-search-btn"
        onClick={onOpenCommandPalette}
      >
        <Search size={15} />
        <span>Tìm tài khoản, tính năng...</span>
        <span className="kbd-hint">Ctrl+K</span>
      </button>

      <div className="topbar-right">
        <div className="telemetry-pill" title="Trạng thái tiến trình và tài nguyên cục bộ">
          <span className="live-dot" />
          <span>
            Online • <strong>{running} đang chạy</strong>
          </span>
          <span className="telemetry-sep">|</span>
          <span className="mono">
            CPU {cpu}% • RAM {ram} MB
          </span>
        </div>

        <span className="badge badge-neutral" title="Môi trường thực thi">
          <Monitor size={12} />
          {isElectron ? 'Electron Desktop' : 'Local Studio'}
        </span>

        <button
          type="button"
          className="btn btn-icon"
          onClick={onQuickSync}
          disabled={syncingAll}
          title="Đồng bộ nhanh toàn bộ Pool"
          aria-label="Đồng bộ nhanh"
        >
          <RefreshCw size={15} className={syncingAll ? 'spin' : ''} />
        </button>

        <button
          id="theme-toggle-btn"
          type="button"
          className="btn btn-icon"
          onClick={onToggleTheme}
          title={theme === 'light' ? 'Chuyển sang Dark mode' : 'Chuyển sang Light mode'}
          aria-label="Chuyển đổi giao diện sáng tối"
        >
          {theme === 'light' ? <Moon size={15} /> : <Sun size={15} />}
        </button>
      </div>
    </header>
  );
}
