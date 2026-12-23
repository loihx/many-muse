import { Check, Copy, Play, Terminal } from 'lucide-react';
import { useEffect, useState } from 'react';
import type { McpToolConfig } from '../../shared/types';
import { api } from '../api/client';

interface McpPageProps {
  onNotify: (text: string, type?: 'success' | 'error' | 'info') => void;
  onRefreshGlobal: () => Promise<void>;
}

export function McpPage({ onNotify, onRefreshGlobal }: McpPageProps) {
  const [tools, setTools] = useState<McpToolConfig[]>([]);
  const [endpoint, setEndpoint] = useState('http://127.0.0.1:3847/mcp');
  const [testOutput, setTestOutput] = useState<string>('');
  const [testingTool, setTestingTool] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  const load = async () => {
    const data = await api.listMcpTools();
    setTools(data.tools);
    setEndpoint(data.endpoint);
  };

  useEffect(() => {
    void load();
  }, []);

  const mcpClientConfig = JSON.stringify(
    {
      mcpServers: {
        'many-muse': {
          url: endpoint,
          transport: 'http',
        },
      },
    },
    null,
    2,
  );

  const handleToggle = async (tool: McpToolConfig) => {
    await api.toggleMcpTool(tool.id, !tool.enabled);
    await load();
    await onRefreshGlobal();
    onNotify(`${!tool.enabled ? 'Đã bật' : 'Đã tắt'} MCP tool ${tool.name}`, 'info');
  };

  const handleTestTool = async (tool: McpToolConfig) => {
    setTestingTool(tool.name);
    try {
      const sampleArgs: Record<string, unknown> =
        tool.name === 'muse_generate_media'
          ? { prompt: 'Kiểm tra kết nối MCP Pool', mode: 'text' }
          : tool.name === 'muse_shared_memory_set'
            ? { key: 'mcp_last_ping', value: `Ping thành công lúc ${new Date().toLocaleTimeString('vi-VN')}` }
            : {};

      const res = await api.callMcpRpc('tools/call', { name: tool.name, arguments: sampleArgs });
      setTestOutput(JSON.stringify(res, null, 2));
      await load();
      await onRefreshGlobal();
      onNotify(`Đã gọi thử ${tool.name} thành công`, 'success');
    } catch (err) {
      setTestOutput(String(err));
      onNotify('Gọi thử MCP tool thất bại', 'error');
    } finally {
      setTestingTool(null);
    }
  };

  return (
    <div className="page-container">
      <div className="page-header">
        <h1 className="page-title">MCP Server (Model Context Protocol)</h1>
        <p className="page-subtitle">
          Cho phép Cursor, Claude Desktop, Antigravity và các AI Agent điều khiển trực tiếp Pool tài khoản Muse AI qua JSON-RPC 2.0.
        </p>
      </div>

      <div className="two-col-grid" style={{ marginBottom: 18 }}>
        <div className="surface-card stack-md">
          <div className="surface-header" style={{ marginBottom: 0 }}>
            <h2 className="surface-title">Cấu hình kết nối Client</h2>
            <button
              type="button"
              className="btn btn-sm"
              onClick={async () => {
                await navigator.clipboard.writeText(mcpClientConfig).catch(() => {});
                setCopied(true);
                setTimeout(() => setCopied(false), 1400);
                onNotify('Đã sao chép JSON cấu hình MCP', 'info');
              }}
            >
              {copied ? <Check size={14} /> : <Copy size={14} />}
              Sao chép JSON
            </button>
          </div>
          <div className="session-strip">
            <span>MCP Endpoint:</span>
            <code className="mono">{endpoint}</code>
          </div>
          <pre className="code-block">{mcpClientConfig}</pre>
        </div>

        <div className="surface-card stack-md">
          <div className="surface-header" style={{ marginBottom: 0 }}>
            <h2 className="surface-title">
              <Terminal size={15} style={{ display: 'inline', marginRight: 6 }} />
              Kết quả gọi thử JSON-RPC
            </h2>
            <button
              type="button"
              className="btn btn-sm"
              onClick={async () => {
                const res = await api.callMcpRpc('tools/list');
                setTestOutput(JSON.stringify(res, null, 2));
              }}
            >
              Gọi tools/list
            </button>
          </div>
          <pre className="code-block" style={{ minHeight: 170, maxHeight: 260, overflowY: 'auto' }}>
            {testOutput || '// Nhấn "Chạy thử" trên bất kỳ MCP Tool nào bên dưới để xem phản hồi JSON-RPC 2.0.'}
          </pre>
        </div>
      </div>

      <div className="surface-card">
        <div className="surface-header">
          <h2 className="surface-title">Danh sách MCP Tools ({tools.filter((t) => t.enabled).length}/{tools.length} đang bật)</h2>
        </div>

        <div className="three-col-grid">
          {tools.map((tool) => (
            <div
              key={tool.id}
              className="quota-panel"
              style={{ padding: 14, justifyContent: 'space-between', gap: 10 }}
            >
              <div>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                  <code className="mono" style={{ fontWeight: 600, fontSize: 12.5 }}>
                    {tool.name}
                  </code>
                  <button
                    type="button"
                    className={`switch ${tool.enabled ? 'checked' : ''}`}
                    onClick={() => handleToggle(tool)}
                    aria-label={`Bật tắt ${tool.name}`}
                  >
                    <span className="switch-thumb" />
                  </button>
                </div>
                <p style={{ fontSize: 12.5, color: 'var(--text-secondary)', margin: '8px 0 0' }}>
                  {tool.description}
                </p>
              </div>

              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <span className="badge badge-neutral">
                  {tool.category} • {tool.callCount} lượt
                </span>
                <button
                  type="button"
                  className="btn btn-sm"
                  disabled={!tool.enabled || testingTool === tool.name}
                  onClick={() => handleTestTool(tool)}
                >
                  <Play size={12} />
                  {testingTool === tool.name ? 'Đang chạy...' : 'Chạy thử'}
                </button>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
