import { Play, Zap } from 'lucide-react';
import { useEffect, useState } from 'react';
import type { AutomationRule } from '../../shared/types';
import { api } from '../api/client';

interface AutomationPageProps {
  onNotify: (text: string, type?: 'success' | 'error' | 'info') => void;
  onRefreshGlobal: () => Promise<void>;
}

export function AutomationPage({ onNotify, onRefreshGlobal }: AutomationPageProps) {
  const [rules, setRules] = useState<AutomationRule[]>([]);
  const [runningId, setRunningId] = useState<string | null>(null);

  const load = async () => {
    const data = await api.listAutomations();
    setRules(data.rules);
  };

  useEffect(() => {
    void load();
  }, []);

  const handleToggle = async (rule: AutomationRule) => {
    await api.toggleAutomation(rule.id, !rule.enabled);
    await load();
    onNotify(`${!rule.enabled ? 'Đã bật' : 'Đã tắt'} quy tắc "${rule.name}"`, 'info');
  };

  const handleRunNow = async (rule: AutomationRule) => {
    setRunningId(rule.id);
    try {
      const res = await api.runAutomation(rule.id);
      await load();
      await onRefreshGlobal();
      onNotify(res.summary, 'success');
    } finally {
      setRunningId(null);
    }
  };

  return (
    <div className="page-container">
      <div className="page-header">
        <h1 className="page-title">Trung tâm Tự động hóa (Automation Center)</h1>
        <p className="page-subtitle">
          Tự động đồng bộ quota định kỳ, xoay vòng tài khoản khi hạn mức thấp, giữ ấm phiên trình duyệt và sao lưu Vault mã hóa.
        </p>
      </div>

      <div className="two-col-grid">
        {rules.map((rule) => (
          <div key={rule.id} className="surface-card stack-md">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 12 }}>
              <div style={{ display: 'flex', gap: 10 }}>
                <div className="quick-slot-icon" style={{ width: 38, height: 38, flexShrink: 0 }}>
                  <Zap size={17} />
                </div>
                <div>
                  <div style={{ fontWeight: 700, fontSize: 15 }}>{rule.name}</div>
                  <span className="badge badge-sky" style={{ marginTop: 4 }}>
                    {rule.scheduleLabel}
                  </span>
                </div>
              </div>

              <button
                type="button"
                className={`switch ${rule.enabled ? 'checked' : ''}`}
                onClick={() => handleToggle(rule)}
                aria-label={`Bật tắt ${rule.name}`}
              >
                <span className="switch-thumb" />
              </button>
            </div>

            <p style={{ margin: 0, fontSize: 13, color: 'var(--text-secondary)' }}>{rule.description}</p>

            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                paddingTop: 10,
                borderTop: '1px solid var(--border-subtle)',
              }}
            >
              <span className="form-hint">
                Đã chạy <strong>{rule.runCount}</strong> lần
                {rule.lastRunAt ? ` • gần nhất ${new Date(rule.lastRunAt).toLocaleTimeString('vi-VN')}` : ''}
              </span>
              <button
                type="button"
                className="btn btn-primary btn-sm"
                disabled={runningId === rule.id}
                onClick={() => handleRunNow(rule)}
              >
                <Play size={12} fill="currentColor" />
                {runningId === rule.id ? 'Đang chạy...' : 'Chạy ngay'}
              </button>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
