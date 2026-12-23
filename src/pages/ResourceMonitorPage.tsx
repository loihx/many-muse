import { Play, RotateCcw, Square } from 'lucide-react';
import type { MuseAccount } from '../../shared/types';
import type { OverviewResponse } from '../api/client';

interface ResourceMonitorPageProps {
  accounts: MuseAccount[];
  overviewData: OverviewResponse | null;
  onSessionAction: (id: string, action: 'open' | 'close' | 'restart') => Promise<void>;
}

export function ResourceMonitorPage({ accounts, overviewData, onSessionAction }: ResourceMonitorPageProps) {
  const running = accounts.filter((a) => a.sessionState === 'active');
  const totalCpu = overviewData?.overview.totalCpuPct ?? 0;
  const totalRam = overviewData?.overview.totalRamMb ?? 0;

  return (
    <div className="page-container">
      <div className="page-header">
        <h1 className="page-title">Giám sát tài nguyên (Resource Monitor)</h1>
        <p className="page-subtitle">
          Theo dõi mức tiêu thụ CPU &amp; RAM theo từng phiên trình duyệt tách biệt để kiểm soát hiệu năng máy cục bộ.
        </p>
      </div>

      <div className="kpi-grid">
        <div className="kpi-card">
          <div className="kpi-label">Phiên đang chạy</div>
          <div className="kpi-value emerald">{running.length}</div>
          <div className="kpi-sub">Trên tổng số {accounts.length} hồ sơ tài khoản</div>
        </div>
        <div className="kpi-card">
          <div className="kpi-label">Tổng CPU ứng dụng</div>
          <div className="kpi-value">{totalCpu}%</div>
          <div className="kpi-sub">{overviewData?.host.cpus ?? 4} nhân CPU khả dụng</div>
        </div>
        <div className="kpi-card">
          <div className="kpi-label">Tổng RAM sử dụng</div>
          <div className="kpi-value">{totalRam} MB</div>
          <div className="kpi-sub">
            Hệ thống còn trống {overviewData?.host.freeMemGb ?? 0} / {overviewData?.host.totalMemGb ?? 0} GB
          </div>
        </div>
        <div className="kpi-card">
          <div className="kpi-label">Nền tảng</div>
          <div className="kpi-value" style={{ fontSize: 22 }}>
            {overviewData?.host.platform ?? 'linux'}
          </div>
          <div className="kpi-sub">
            {overviewData?.overview.isElectron ? 'Electron Native Process Metrics' : 'Local Studio Telemetry'}
          </div>
        </div>
      </div>

      <div className="surface-card" style={{ padding: 0, overflow: 'hidden' }}>
        <div className="data-table-wrap">
          <table className="data-table">
            <thead>
              <tr>
                <th>Tài khoản</th>
                <th>Trạng thái phiên</th>
                <th>Proxy</th>
                <th>CPU</th>
                <th>RAM</th>
                <th>Số lần mở</th>
                <th style={{ textAlign: 'right' }}>Điều khiển</th>
              </tr>
            </thead>
            <tbody>
              {accounts.map((acc) => {
                const isActive = acc.sessionState === 'active';
                return (
                  <tr key={acc.id}>
                    <td>
                      <strong>{acc.name}</strong>
                      <div className="form-hint">{acc.workspaceTag}</div>
                    </td>
                    <td>
                      <span
                        className={`badge ${
                          isActive
                            ? 'badge-emerald'
                            : acc.sessionState === 'idle'
                              ? 'badge-amber'
                              : 'badge-neutral'
                        }`}
                      >
                        {isActive ? 'Đang chạy' : acc.sessionState === 'idle' ? 'Idle (đã lưu)' : 'Đã dừng'}
                      </span>
                    </td>
                    <td style={{ fontSize: 12.5 }}>{acc.proxyLabel}</td>
                    <td className="mono">{acc.cpuPercent}%</td>
                    <td className="mono">{acc.ramMb} MB</td>
                    <td className="mono">{acc.openedCount}×</td>
                    <td style={{ textAlign: 'right' }}>
                      <div style={{ display: 'inline-flex', gap: 6 }}>
                        {isActive ? (
                          <>
                            <button
                              type="button"
                              className="btn btn-sm"
                              onClick={() => onSessionAction(acc.id, 'restart')}
                            >
                              <RotateCcw size={12} /> Restart
                            </button>
                            <button
                              type="button"
                              className="btn btn-sm btn-danger"
                              onClick={() => onSessionAction(acc.id, 'close')}
                            >
                              <Square size={11} fill="currentColor" /> Đóng
                            </button>
                          </>
                        ) : (
                          <button
                            type="button"
                            className="btn btn-primary btn-sm"
                            onClick={() => onSessionAction(acc.id, 'open')}
                          >
                            <Play size={11} fill="currentColor" /> Mở phiên
                          </button>
                        )}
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
