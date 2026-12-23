import { useCallback, useEffect, useState } from 'react';
import type { MuseAccount, QuickLoginSlot } from '../shared/types';
import { api, type OverviewResponse } from './api/client';
import { CommandPaletteModal } from './components/Modals';
import { Sidebar, type NavPage } from './components/Sidebar';
import { ToastStack, type ToastMessage } from './components/Toast';
import { TopBar } from './components/TopBar';
import { AccountsPage } from './pages/AccountsPage';
import { ApiGatewayPage } from './pages/ApiGatewayPage';
import { AutomationPage } from './pages/AutomationPage';
import { JobsLogsPage } from './pages/JobsLogsPage';
import { LibraryPage } from './pages/LibraryPage';
import { McpPage } from './pages/McpPage';
import { PlaygroundPage } from './pages/PlaygroundPage';
import { PromptLibraryPage } from './pages/PromptLibraryPage';
import { ResourceMonitorPage } from './pages/ResourceMonitorPage';
import { SharedMemoryPage } from './pages/SharedMemoryPage';
import { VaultPage } from './pages/VaultPage';

export function App() {
  const [activePage, setActivePage] = useState<NavPage>('accounts');
  const [theme, setTheme] = useState<'light' | 'dark'>(() => {
    const saved = localStorage.getItem('many-muse-theme');
    return saved === 'dark' ? 'dark' : 'light';
  });

  const [overviewData, setOverviewData] = useState<OverviewResponse | null>(null);
  const [accounts, setAccounts] = useState<MuseAccount[]>([]);
  const [quickSlots, setQuickSlots] = useState<QuickLoginSlot[]>([]);
  const [syncingAll, setSyncingAll] = useState(false);
  const [commandOpen, setCommandOpen] = useState(false);
  const [pendingPlaygroundPrompt, setPendingPlaygroundPrompt] = useState<string>('');
  const [toasts, setToasts] = useState<ToastMessage[]>([]);

  const notify = useCallback((text: string, type: ToastMessage['type'] = 'info') => {
    const id = `${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    setToasts((prev) => [...prev.slice(-3), { id, text, type }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 3400);
  }, []);

  const refreshGlobal = useCallback(async () => {
    try {
      const [ov, accs, slots] = await Promise.all([
        api.getOverview(),
        api.listAccounts(),
        api.listQuickSlots(),
      ]);
      setOverviewData(ov);
      setAccounts(accs.accounts);
      setQuickSlots(slots.slots);
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Không thể kết nối máy chủ cục bộ', 'error');
    }
  }, [notify]);

  useEffect(() => {
    void refreshGlobal();
  }, [refreshGlobal]);

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
    localStorage.setItem('many-muse-theme', theme);
  }, [theme]);

  // Global Ctrl+K / Cmd+K shortcut
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setCommandOpen((prev) => !prev);
      } else if (e.key === 'Escape') {
        setCommandOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const toggleTheme = () => {
    setTheme((prev) => (prev === 'light' ? 'dark' : 'light'));
  };

  const handleSyncAll = async () => {
    setSyncingAll(true);
    try {
      const res = await api.syncAllAccounts();
      await refreshGlobal();
      notify(`Đã đồng bộ quota cho ${res.syncedCount} tài khoản Muse AI`, 'success');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Lỗi đồng bộ quota', 'error');
    } finally {
      setSyncingAll(false);
    }
  };

  const handleSyncOne = async (id: string) => {
    try {
      const res = await api.syncAccount(id);
      await refreshGlobal();
      notify(`${res.account.name}: ${res.message} (${res.latencyMs}ms)`, 'success');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Lỗi đồng bộ tài khoản', 'error');
    }
  };

  const handleCreateOrUpdate = async (payload: Record<string, unknown>, editingId?: string) => {
    try {
      if (editingId) {
        const res = await api.updateAccount(editingId, payload);
        notify(`Đã cập nhật tài khoản ${res.account.name}`, 'success');
      } else {
        const res = await api.createAccount(payload);
        notify(`Đã thêm tài khoản ${res.account.name}`, 'success');
      }
      await refreshGlobal();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Lỗi lưu tài khoản', 'error');
      throw err;
    }
  };

  const handleImportCookie = async (payload: {
    accountId?: string;
    name?: string;
    cookieRaw: string;
    proxyInput?: string;
  }) => {
    try {
      const res = await api.importCookie(payload);
      await refreshGlobal();
      notify(`Đã mã hóa AES-256-GCM ${res.cookieCount} cookies cho ${res.account.name}`, 'success');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Lỗi import cookie', 'error');
      throw err;
    }
  };

  const handleToggleEnabled = async (account: MuseAccount) => {
    await api.updateAccount(account.id, { enabled: !account.enabled });
    await refreshGlobal();
    notify(`${!account.enabled ? 'Đã bật' : 'Đã tạm tắt'} ${account.name}`, 'info');
  };

  const handleDelete = async (account: MuseAccount) => {
    await api.deleteAccount(account.id);
    await refreshGlobal();
    notify(`Đã xóa tài khoản ${account.name}`, 'info');
  };

  const handleSessionAction = async (
    id: string,
    action: 'open' | 'close' | 'restart' | 'capture-cookie',
  ) => {
    try {
      const res = await api.sessionAction(id, action);
      await refreshGlobal();
      if (action === 'open') {
        notify(
          res.nativeWindow
            ? `Đã mở cửa sổ Electron tách biệt cho ${res.account.name}`
            : `Đã kích hoạt phiên tách biệt ${res.account.name} (chạy chế độ Electron để mở cửa sổ trình duyệt thật)`,
          'success',
        );
      } else if (action === 'close') {
        notify(`Đã đóng phiên ${res.account.name} và lưu trạng thái`, 'info');
      } else if (action === 'restart') {
        notify(`Đã khởi động lại phiên ${res.account.name}`, 'success');
      } else if (action === 'capture-cookie') {
        notify(`Đã trích xuất & mã hóa AES-256-GCM cookie của ${res.account.name}`, 'success');
      }
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Lỗi điều khiển phiên', 'error');
    }
  };

  const handleCreateAndOpenLogin = async () => {
    const created = await api.createAccount({
      name: `Muse #${accounts.length + 1}`,
      proxyInput: 'system',
    });
    await api.sessionAction(created.account.id, 'open');
    await refreshGlobal();
    notify(`Đã tạo ${created.account.name} và mở phiên đăng nhập Muse AI`, 'success');
    return created.account;
  };

  const handleBulkAction = async (
    ids: string[],
    action: 'sync' | 'enable' | 'disable' | 'close_sessions' | 'delete',
  ) => {
    const res = await api.bulkAccountAction(ids, action);
    await refreshGlobal();
    notify(`Đã xử lý hàng loạt ${res.affected} tài khoản`, 'success');
  };

  const handleExportAccounts = async () => {
    const data = await api.exportAccounts();
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `many-muse-accounts-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    notify('Đã xuất danh sách tài khoản (không kèm cookie plaintext)', 'success');
  };

  const handleQuickSlotAction = async (provider: string, action: 'open' | 'close') => {
    const res = await api.quickSlotAction(provider, action);
    await refreshGlobal();
    notify(
      action === 'open'
        ? `Đã mở Quick Login Slot: ${res.slot.name}`
        : `Đã đóng phiên ${res.slot.name}`,
      'info',
    );
  };

  return (
    <div className="app-shell">
      <Sidebar
        activePage={activePage}
        onNavigate={setActivePage}
        overviewData={overviewData}
        theme={theme}
        onToggleTheme={toggleTheme}
      />

      <div className="main-column">
        <TopBar
          overviewData={overviewData}
          theme={theme}
          syncingAll={syncingAll}
          onOpenCommandPalette={() => setCommandOpen(true)}
          onToggleTheme={toggleTheme}
          onQuickSync={handleSyncAll}
        />

        <main className="page-scroll">
          {activePage === 'accounts' && (
            <AccountsPage
              accounts={accounts}
              quickSlots={quickSlots}
              overview={overviewData?.overview ?? null}
              syncingAll={syncingAll}
              onSyncAll={handleSyncAll}
              onSyncOne={handleSyncOne}
              onCreateOrUpdate={handleCreateOrUpdate}
              onImportCookie={handleImportCookie}
              onToggleEnabled={handleToggleEnabled}
              onDelete={handleDelete}
              onSessionAction={handleSessionAction}
              onCreateAndOpenLogin={handleCreateAndOpenLogin}
              onBulkAction={handleBulkAction}
              onExportAccounts={handleExportAccounts}
              onQuickSlotAction={handleQuickSlotAction}
              onNotify={notify}
            />
          )}

          {activePage === 'gateway' && (
            <ApiGatewayPage onNotify={notify} onRefreshGlobal={refreshGlobal} />
          )}

          {activePage === 'mcp' && <McpPage onNotify={notify} onRefreshGlobal={refreshGlobal} />}

          {activePage === 'playground' && (
            <PlaygroundPage
              accounts={accounts}
              initialPrompt={pendingPlaygroundPrompt}
              onClearInitialPrompt={() => setPendingPlaygroundPrompt('')}
              onNotify={notify}
              onRefreshGlobal={refreshGlobal}
            />
          )}

          {activePage === 'memory' && <SharedMemoryPage onNotify={notify} />}

          {activePage === 'library' && (
            <LibraryPage onNotify={notify} onRefreshGlobal={refreshGlobal} />
          )}

          {activePage === 'logs' && <JobsLogsPage onNotify={notify} />}

          {activePage === 'prompts' && (
            <PromptLibraryPage
              onSendToPlayground={(text) => {
                setPendingPlaygroundPrompt(text);
                setActivePage('playground');
                notify('Đã nạp Prompt vào Playground', 'info');
              }}
              onNotify={notify}
            />
          )}

          {activePage === 'vault' && <VaultPage onNotify={notify} />}

          {activePage === 'automation' && (
            <AutomationPage onNotify={notify} onRefreshGlobal={refreshGlobal} />
          )}

          {activePage === 'monitor' && (
            <ResourceMonitorPage
              accounts={accounts}
              overviewData={overviewData}
              onSessionAction={(id, action) => handleSessionAction(id, action)}
            />
          )}
        </main>
      </div>

      <CommandPaletteModal
        open={commandOpen}
        accounts={accounts}
        onClose={() => setCommandOpen(false)}
        onNavigate={setActivePage}
        onOpenAccount={(id) => {
          setActivePage('accounts');
          void handleSessionAction(id, 'open');
        }}
      />

      <ToastStack
        toasts={toasts}
        onDismiss={(id) => setToasts((prev) => prev.filter((t) => t.id !== id))}
      />
    </div>
  );
}

export default App;
