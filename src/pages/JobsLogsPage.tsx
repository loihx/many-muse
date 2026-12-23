import { RefreshCw, Trash2 } from 'lucide-react';
import { useEffect, useState } from 'react';
import type { JobLog } from '../../shared/types';
import { api } from '../api/client';

interface JobsLogsPageProps {
  onNotify: (text: string, type?: 'success' | 'error' | 'info') => void;
}

export function JobsLogsPage({ onNotify }: JobsLogsPageProps) {
  const [logs, setLogs] = useState<JobLog[]>([]);
  const [sourceFilter, setSourceFilter] = useState<string>('all');

  const load = async () => {
    const data = await api.listLogs(150);
    setLogs(data.logs);
  };

  useEffect(() => {
    void load();
  }, []);

  const filtered = logs.filter((l) => sourceFilter === 'all' || l.source === sourceFilter);

  return (
    <div className="page-container">
      <div className="page-header">
        <h1 className="page-title">Jobs &amp; Nhật ký hoạt động</h1>
        <p className="page-subtitle">
          Theo dõi toàn bộ request qua API Gateway, MCP Tools, đồng bộ Quota, mở phiên trình duyệt và quy tắc tự động hóa.
        </p>
      </div>

      <div className="filter-bar">
        <div className="pill-group">
          {(
            [
              ['all', 'Tất cả'],
              ['api_gateway', 'API Gateway'],
              ['playground', 'Playground'],
              ['mcp', 'MCP'],
              ['sync', 'Sync Quota'],
              ['session', 'Phiên Desktop'],
              ['automation', 'Tự động hóa'],
            ] as const
          ).map(([val, label]) => (
            <button
              key={val}
              type="button"
              className={`filter-pill ${sourceFilter === val ? 'active' : ''}`}
              onClick={() => setSourceFilter(val)}
            >
              {label}
            </button>
          ))}
        </div>

        <div style={{ display: 'flex', gap: 8 }}>
          <button type="button" className="btn btn-sm" onClick={load}>
            <RefreshCw size={13} /> Làm mới
          </button>
          <button
            type="button"
            className="btn btn-sm btn-danger"
            onClick={async () => {
              await api.clearLogs();
              await load();
              onNotify('Đã xóa toàn bộ nhật ký hoạt động', 'info');
            }}
          >
            <Trash2 size={13} /> Xóa nhật ký
          </button>
        </div>
      </div>

      <div className="surface-card" style={{ padding: 0, overflow: 'hidden' }}>
        <div className="data-table-wrap">
          <table className="data-table">
            <thead>
              <tr>
                <th>Thời gian</th>
                <th>Nguồn</th>
                <th>Tài khoản</th>
                <th>Hành động</th>
                <th>Trạng thái</th>
                <th>Độ trễ</th>
                <th>Chi tiết</th>
              </tr>
            </thead>
            <tbody>
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={7} style={{ textAlign: 'center', padding: 32, color: 'var(--text-muted)' }}>
                    Chưa có nhật ký nào phù hợp bộ lọc.
                  </td>
                </tr>
              ) : (
                filtered.map((log) => (
                  <tr key={log.id}>
                    <td className="mono" style={{ fontSize: 12, whiteSpace: 'nowrap' }}>
                      {new Date(log.createdAt).toLocaleTimeString('vi-VN')}
                    </td>
                    <td>
                      <span className="badge badge-neutral">{log.source}</span>
                    </td>
                    <td>
                      <strong>{log.accountName}</strong>
                    </td>
                    <td>{log.action}</td>
                    <td>
                      <span
                        className={`badge ${
                          log.status === 'success'
                            ? 'badge-emerald'
                            : log.status === 'warning'
                              ? 'badge-amber'
                              : 'badge-rose'
                        }`}
                      >
                        {log.status}
                      </span>
                    </td>
                    <td className="mono" style={{ whiteSpace: 'nowrap' }}>
                      {log.latencyMs}ms
                    </td>
                    <td style={{ fontSize: 12.5, color: 'var(--text-secondary)', maxWidth: 340 }}>
                      {log.detail}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
