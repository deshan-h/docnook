import {
  Download,
  Laptop,
  Menu,
  PanelLeftClose,
  PanelLeftOpen,
  Settings,
  Store,
  X,
} from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { DESKTOP_INSTALLER_URL } from './config/appLinks';
import { TOOL_CATEGORIES, TOOLS_REGISTRY } from './config/toolsRegistry';
import { isSupabaseConfigured } from './lib/supabaseClient';
import BulkCompressorTool from './tools/BulkCompressorTool';
import DuplexTool from './tools/DuplexTool';
import IdCardSheetTool from './tools/IdCardSheetTool';
import PdfToImageTool from './tools/PdfToImageTool';
import PrintTrackerTool from './tools/PrintTrackerTool';
import SettingsTool from './tools/SettingsTool';
import { syncLogsToSupabase } from './utils/printSync';

const THEME_STORAGE_KEY = 'shoptoolshub-theme';
const BRIDGE_STREAM_URL = 'http://localhost:9100/print-logs/stream';

function getInitialTheme() {
  try {
    return localStorage.getItem(THEME_STORAGE_KEY) || 'system';
  } catch {
    return 'system';
  }
}

export default function App() {
  const [activeCategory, setActiveCategory] = useState('all');
  const [activeToolId, setActiveToolId] = useState('duplex-studio');
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [mobileDrawerOpen, setMobileDrawerOpen] = useState(false);
  const [installPromptEvent, setInstallPromptEvent] = useState(null);
  const [themeMode, setThemeMode] = useState(getInitialTheme);

  // Apply Light / Dark / System theme to <html>
  useEffect(() => {
    try {
      localStorage.setItem(THEME_STORAGE_KEY, themeMode);
    } catch {
      // ignore storage errors
    }

    const media = window.matchMedia('(prefers-color-scheme: dark)');
    const applyTheme = () => {
      const shouldBeDark =
        themeMode === 'dark' || (themeMode === 'system' && media.matches);
      document.documentElement.classList.toggle('dark', shouldBeDark);

      const titleColor = shouldBeDark ? '#0f172a' : '#ffffff';
      const meta = document.getElementById('dynamic-theme-color');
      if (meta) {
        meta.setAttribute('content', titleColor);
      }
    };

    applyTheme();
    media.addEventListener('change', applyTheme);
    return () => media.removeEventListener('change', applyTheme);
  }, [themeMode]);

  // Background real-time bridge -> Supabase print sync
  useEffect(() => {
    if (!isSupabaseConfigured || typeof EventSource === 'undefined') {
      return undefined;
    }

    const eventSource = new EventSource(BRIDGE_STREAM_URL);
    eventSource.addEventListener('print-logs', (event) => {
      try {
        const payload = JSON.parse(event.data);
        const logs = Array.isArray(payload?.logs) ? payload.logs : [];
        if (logs.length > 0) {
          syncLogsToSupabase(logs);
        }
      } catch {
        // ignore malformed stream data
      }
    });

    return () => eventSource.close();
  }, []);

  // PWA install prompt listener
  useEffect(() => {
    const handleBeforeInstallPrompt = (event) => {
      event.preventDefault();
      setInstallPromptEvent(event);
    };

    const handleAppInstalled = () => {
      setInstallPromptEvent(null);
    };

    window.addEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
    window.addEventListener('appinstalled', handleAppInstalled);

    return () => {
      window.removeEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
      window.removeEventListener('appinstalled', handleAppInstalled);
    };
  }, []);

  const handleInstallPwa = async () => {
    if (!installPromptEvent) return;
    await installPromptEvent.prompt();
    const choice = await installPromptEvent.userChoice.catch(() => null);
    if (choice?.outcome === 'accepted') {
      setInstallPromptEvent(null);
    }
  };

  const filteredTools = useMemo(() => {
    if (activeCategory === 'all') {
      return TOOLS_REGISTRY;
    }
    return TOOLS_REGISTRY.filter((tool) => tool.category === activeCategory);
  }, [activeCategory]);

  const activeTool = useMemo(() => {
    if (activeToolId === 'settings') {
      return { id: 'settings', name: 'Settings' };
    }
    return (
      TOOLS_REGISTRY.find((tool) => tool.id === activeToolId) || TOOLS_REGISTRY[0]
    );
  }, [activeToolId]);

  const selectTool = (tool) => {
    if (!tool.ready) return;
    setActiveToolId(tool.id);
    setMobileDrawerOpen(false);
  };

  const openSettings = () => {
    setActiveToolId('settings');
    setMobileDrawerOpen(false);
  };

  return (
    <div className="flex h-screen flex-col overflow-hidden bg-slate-50 text-slate-900 dark:bg-slate-950 dark:text-slate-100">
      {/* Slim Full-Width Top Navbar */}
      <header className="pwa-titlebar z-30 flex h-14 shrink-0 items-center justify-between border-b border-slate-200 bg-white px-3 dark:border-slate-800 dark:bg-slate-900 sm:px-4">
        <div className="flex items-center gap-2.5">
          {/* Mobile Drawer Toggle */}
          <button
            type="button"
            onClick={() => setMobileDrawerOpen(true)}
            className="inline-flex cursor-pointer items-center justify-center rounded-lg p-1.5 text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800 lg:hidden"
            aria-label="Open tools sidebar"
          >
            <Menu className="h-5 w-5" />
          </button>

          {/* Desktop Collapse Toggle */}
          <button
            type="button"
            onClick={() => setSidebarCollapsed((c) => !c)}
            className="hidden cursor-pointer items-center justify-center rounded-lg p-1.5 text-slate-600 transition hover:bg-slate-100 hover:text-indigo-700 dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-indigo-400 lg:inline-flex"
            title={sidebarCollapsed ? 'Expand tools sidebar' : 'Collapse tools sidebar'}
            aria-label={sidebarCollapsed ? 'Expand tools sidebar' : 'Collapse tools sidebar'}
          >
            {sidebarCollapsed ? (
              <PanelLeftOpen className="h-5 w-5" />
            ) : (
              <PanelLeftClose className="h-5 w-5" />
            )}
          </button>

          {/* Brand Logo */}
          <div className="flex items-center gap-2">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-indigo-600 text-white shadow-xs">
              <Store className="h-4 w-4" />
            </div>
            <span className="text-base font-extrabold tracking-tight text-slate-900 dark:text-white">
              ShopTools<span className="text-indigo-600 dark:text-indigo-400">Hub</span>
            </span>
          </div>

          {activeTool && (
            <div className="hidden items-center gap-2 text-xs text-slate-400 sm:flex">
              <span>/</span>
              <span className="font-semibold text-slate-700 dark:text-slate-200">
                {activeTool.name}
              </span>
            </div>
          )}
        </div>

        <div className="flex items-center gap-2">
          {installPromptEvent && (
            <button
              type="button"
              onClick={handleInstallPwa}
              className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white shadow-xs transition hover:bg-indigo-700"
            >
              <Download className="h-3.5 w-3.5" />
              Install App
            </button>
          )}
        </div>
      </header>

      {/* Full-Window Body: Collapsible Sidebar + Active Tool Workspace */}
      <div className="flex min-h-0 flex-1 overflow-hidden">
        {/* Desktop Collapsible Sidebar */}
        <aside
          className={`hidden shrink-0 flex-col border-r border-slate-200 bg-white transition-all duration-200 dark:border-slate-800 dark:bg-slate-900 lg:flex ${
            sidebarCollapsed ? 'w-16' : 'w-64'
          }`}
        >
          {!sidebarCollapsed && (
            <div className="border-b border-slate-100 p-3 dark:border-slate-800">
              <div className="mb-2 text-[11px] font-bold uppercase tracking-wider text-slate-400">
                Tools
              </div>
              <div className="flex flex-wrap gap-1">
                {TOOL_CATEGORIES.map((cat) => (
                  <button
                    key={cat.id}
                    type="button"
                    onClick={() => setActiveCategory(cat.id)}
                    className={`cursor-pointer rounded-md px-2 py-1 text-[11px] font-semibold transition ${
                      activeCategory === cat.id
                        ? 'bg-indigo-600 text-white'
                        : 'bg-slate-100 text-slate-600 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700'
                    }`}
                  >
                    {cat.label
                      .replace(' Tools', '')
                      .replace(' & Layout', '')
                      .replace(' Utilities', '')
                      .replace(' & Scan', '')}
                  </button>
                ))}
              </div>
            </div>
          )}

          <nav className="flex-1 space-y-1 overflow-y-auto p-2">
            {(sidebarCollapsed ? TOOLS_REGISTRY : filteredTools).map((tool) => {
              const Icon = tool.icon;
              const isActive = activeTool?.id === tool.id;
              return (
                <button
                  key={tool.id}
                  type="button"
                  disabled={!tool.ready}
                  onClick={() => selectTool(tool)}
                  title={
                    tool.ready
                      ? tool.name
                      : `${tool.name} (${tool.badge || 'Coming Soon'})`
                  }
                  className={`flex w-full items-center gap-3 rounded-xl px-2.5 py-2.5 text-left transition ${
                    sidebarCollapsed ? 'justify-center px-0' : ''
                  } ${
                    isActive
                      ? 'bg-indigo-50 text-indigo-800 ring-1 ring-indigo-200 dark:bg-indigo-950/60 dark:text-indigo-200 dark:ring-indigo-800'
                      : tool.ready
                        ? 'cursor-pointer text-slate-700 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800'
                        : 'cursor-not-allowed text-slate-400 opacity-65'
                  }`}
                >
                  <div
                    className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg ${
                      isActive ? 'bg-indigo-600 text-white' : tool.accentClass
                    }`}
                  >
                    <Icon className="h-4 w-4" />
                  </div>

                  {!sidebarCollapsed && (
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-1.5">
                        <span className="truncate text-xs font-bold">
                          {tool.name}
                        </span>
                        {!tool.ready && (
                          <span className="shrink-0 rounded bg-slate-100 px-1.5 py-0.5 text-[9px] font-bold uppercase text-slate-500 dark:bg-slate-800 dark:text-slate-400">
                            Soon
                          </span>
                        )}
                      </div>
                      <div className="truncate text-[10px] text-slate-500 dark:text-slate-400">
                        {tool.categoryLabel}
                      </div>
                    </div>
                  )}
                </button>
              );
            })}
          </nav>

          {/* Bottom Pinned Desktop Download + Settings Tab */}
          <div className="space-y-1 border-t border-slate-100 p-2 dark:border-slate-800">
            <a
              href={DESKTOP_INSTALLER_URL}
              target="_blank"
              rel="noreferrer"
              title="Download ShopToolsHub Print Studio (.exe)"
              className={`flex w-full items-center gap-3 rounded-xl px-2.5 py-2 text-left text-emerald-700 transition hover:bg-emerald-50 dark:text-emerald-300 dark:hover:bg-emerald-950/50 ${
                sidebarCollapsed ? 'justify-center px-0' : ''
              }`}
            >
              <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-emerald-50 text-emerald-600 ring-1 ring-emerald-200 dark:bg-emerald-950/60 dark:text-emerald-400 dark:ring-emerald-900">
                <Laptop className="h-4 w-4" />
              </div>

              {!sidebarCollapsed && (
                <div className="min-w-0 flex-1">
                  <div className="text-xs font-bold">Desktop App (.exe)</div>
                  <div className="truncate text-[10px] text-emerald-600/80 dark:text-emerald-400/80">
                    Download Print &amp; Scan Bridge
                  </div>
                </div>
              )}
            </a>

            <button
              type="button"
              onClick={openSettings}
              title="Settings"
              className={`flex w-full cursor-pointer items-center gap-3 rounded-xl px-2.5 py-2.5 text-left transition ${
                sidebarCollapsed ? 'justify-center px-0' : ''
              } ${
                activeToolId === 'settings'
                  ? 'bg-indigo-50 text-indigo-800 ring-1 ring-indigo-200 dark:bg-indigo-950/60 dark:text-indigo-200 dark:ring-indigo-800'
                  : 'text-slate-700 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800'
              }`}
            >
              <div
                className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg ${
                  activeToolId === 'settings'
                    ? 'bg-indigo-600 text-white'
                    : 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300'
                }`}
              >
                <Settings className="h-4 w-4" />
              </div>

              {!sidebarCollapsed && (
                <div className="min-w-0 flex-1">
                  <div className="text-xs font-bold">Settings</div>
                  <div className="truncate text-[10px] text-slate-500 dark:text-slate-400">
                    Appearance &amp; Cloud Sync
                  </div>
                </div>
              )}
            </button>
          </div>
        </aside>

        {/* Mobile Slide-Over Sidebar Drawer */}
        {mobileDrawerOpen && (
          <div className="fixed inset-0 z-50 flex lg:hidden">
            <div
              className="fixed inset-0 bg-slate-900/50 backdrop-blur-xs"
              onClick={() => setMobileDrawerOpen(false)}
            />
            <aside className="relative z-10 flex w-72 max-w-[85vw] flex-col bg-white shadow-xl dark:bg-slate-900">
              <div className="flex h-14 items-center justify-between border-b border-slate-200 px-4 dark:border-slate-800">
                <div className="flex items-center gap-2">
                  <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-indigo-600 text-white">
                    <Store className="h-4 w-4" />
                  </div>
                  <span className="font-extrabold text-slate-900 dark:text-white">
                    ShopTools<span className="text-indigo-600 dark:text-indigo-400">Hub</span>
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => setMobileDrawerOpen(false)}
                  className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800"
                  aria-label="Close tools sidebar"
                >
                  <X className="h-5 w-5" />
                </button>
              </div>

              <nav className="flex-1 space-y-1.5 overflow-y-auto p-3">
                {TOOLS_REGISTRY.map((tool) => {
                  const Icon = tool.icon;
                  const isActive = activeTool?.id === tool.id;
                  return (
                    <button
                      key={tool.id}
                      type="button"
                      disabled={!tool.ready}
                      onClick={() => selectTool(tool)}
                      className={`flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left transition ${
                        isActive
                          ? 'bg-indigo-50 text-indigo-800 ring-1 ring-indigo-200 dark:bg-indigo-950/60 dark:text-indigo-200 dark:ring-indigo-800'
                          : tool.ready
                            ? 'cursor-pointer text-slate-700 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800'
                            : 'cursor-not-allowed text-slate-400 opacity-65'
                      }`}
                    >
                      <div
                        className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg ${
                          isActive ? 'bg-indigo-600 text-white' : tool.accentClass
                        }`}
                      >
                        <Icon className="h-4 w-4" />
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center justify-between gap-2">
                          <span className="truncate text-sm font-bold">{tool.name}</span>
                          {!tool.ready && (
                            <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-bold uppercase text-slate-500 dark:bg-slate-800 dark:text-slate-400">
                              Soon
                            </span>
                          )}
                        </div>
                        <div className="truncate text-xs text-slate-500 dark:text-slate-400">
                          {tool.categoryLabel}
                        </div>
                      </div>
                    </button>
                  );
                })}
              </nav>

              <div className="space-y-1.5 border-t border-slate-200 p-3 dark:border-slate-800">
                <a
                  href={DESKTOP_INSTALLER_URL}
                  target="_blank"
                  rel="noreferrer"
                  className="flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left text-emerald-700 transition hover:bg-emerald-50 dark:text-emerald-300 dark:hover:bg-emerald-950/50"
                >
                  <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-emerald-50 text-emerald-600 ring-1 ring-emerald-200 dark:bg-emerald-950/60 dark:text-emerald-400 dark:ring-emerald-900">
                    <Laptop className="h-4 w-4" />
                  </div>
                  <div>
                    <div className="text-sm font-bold">Desktop App (.exe)</div>
                    <div className="text-xs text-emerald-600/80 dark:text-emerald-400/80">
                      Download Print &amp; Scan Bridge
                    </div>
                  </div>
                </a>

                <button
                  type="button"
                  onClick={openSettings}
                  className={`flex w-full cursor-pointer items-center gap-3 rounded-xl px-3 py-2.5 text-left transition ${
                    activeToolId === 'settings'
                      ? 'bg-indigo-50 text-indigo-800 ring-1 ring-indigo-200 dark:bg-indigo-950/60 dark:text-indigo-200 dark:ring-indigo-800'
                      : 'text-slate-700 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800'
                  }`}
                >
                  <div
                    className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg ${
                      activeToolId === 'settings'
                        ? 'bg-indigo-600 text-white'
                        : 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300'
                    }`}
                  >
                    <Settings className="h-4 w-4" />
                  </div>
                  <div>
                    <div className="text-sm font-bold">Settings</div>
                    <div className="text-xs text-slate-500 dark:text-slate-400">
                      Appearance &amp; Cloud Sync
                    </div>
                  </div>
                </button>
              </div>
            </aside>
          </div>
        )}

        {/* Full-Width Scrollable Main Tool Workspace */}
        <main className="min-w-0 flex-1 overflow-y-auto p-4 sm:p-6">
          {activeToolId === 'settings' ? (
            <SettingsTool themeMode={themeMode} onChangeTheme={setThemeMode} />
          ) : activeTool?.id === 'print-tracker' ? (
            <PrintTrackerTool />
          ) : activeTool?.id === 'pdf-to-image' ? (
            <PdfToImageTool />
          ) : activeTool?.id === 'id-card-sheet' ? (
            <IdCardSheetTool />
          ) : activeTool?.id === 'bulk-image-compressor' ? (
            <BulkCompressorTool />
          ) : (
            <DuplexTool />
          )}
        </main>
      </div>
    </div>
  );
}
