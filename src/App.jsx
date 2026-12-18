import {
  Download,
  FileStack,
  Menu,
  PanelLeftClose,
  PanelLeftOpen,
  X,
} from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import deshShieldImg from './assets/desh-shield.png';
import { AboutToolIcon, SettingsToolIcon } from './components/ToolIcons';
import { APP_CONFIG } from './config/appConfig';
import { TOOLS_REGISTRY } from './config/toolsRegistry';
import AboutTool from './tools/AboutTool';
import BulkCompressorTool from './tools/BulkCompressorTool';
import BulkCropTool from './tools/BulkCropTool';
import DuplexTool from './tools/DuplexTool';
import IdCardSheetTool from './tools/IdCardSheetTool';
import OcrTool from './tools/OcrTool';
import PassportPhotoTool from './tools/PassportPhotoTool';
import PdfOrganizerTool from './tools/PdfOrganizerTool';
import PdfSignStampTool from './tools/PdfSignStampTool';
import PdfToImageTool from './tools/PdfToImageTool';
import PdfWatermarkTool from './tools/PdfWatermarkTool';
import QrStudioTool from './tools/QrStudioTool';
import RepeatGridTool from './tools/RepeatGridTool';
import SettingsTool from './tools/SettingsTool';

const THEME_STORAGE_KEY = APP_CONFIG.themeStorageKey;

function getInitialTheme() {
  try {
    return localStorage.getItem(THEME_STORAGE_KEY) || 'system';
  } catch {
    return 'system';
  }
}

export default function App() {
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

  // Tag active tool in Microsoft Clarity for per-tool usage insights
  useEffect(() => {
    if (typeof window.clarity === 'function') {
      window.clarity('set', 'active_tool', activeToolId);
    }
  }, [activeToolId]);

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

  const activeTool = useMemo(() => {
    if (activeToolId === 'about') {
      return { id: 'about', name: 'About DocNook' };
    }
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

  const openAbout = () => {
    setActiveToolId('about');
    setMobileDrawerOpen(false);
  };

  const openSettings = () => {
    setActiveToolId('settings');
    setMobileDrawerOpen(false);
  };

  return (
    <div className="flex h-screen flex-col overflow-hidden bg-slate-50 text-slate-900 dark:bg-slate-950 dark:text-slate-100">
      {/* Slim Full-Width Top Navbar */}
      <header className="pwa-titlebar z-30 flex h-12 shrink-0 items-center justify-between border-b border-slate-200 bg-white px-3 dark:border-slate-800 dark:bg-slate-900">
        <div className="flex items-center gap-2">
          {/* Mobile Drawer Toggle */}
          <button
            type="button"
            onClick={() => setMobileDrawerOpen(true)}
            className="inline-flex cursor-pointer items-center justify-center rounded-md p-1.5 text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800 lg:hidden"
            aria-label="Open tools sidebar"
          >
            <Menu className="h-4 w-4" />
          </button>

          {/* Desktop Collapse Toggle */}
          <button
            type="button"
            onClick={() => setSidebarCollapsed((c) => !c)}
            className="hidden cursor-pointer items-center justify-center rounded-md p-1.5 text-slate-600 transition hover:bg-slate-100 hover:text-indigo-700 dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-indigo-400 lg:inline-flex"
            title={sidebarCollapsed ? 'Expand tools sidebar' : 'Collapse tools sidebar'}
            aria-label={sidebarCollapsed ? 'Expand tools sidebar' : 'Collapse tools sidebar'}
          >
            {sidebarCollapsed ? (
              <PanelLeftOpen className="h-4 w-4" />
            ) : (
              <PanelLeftClose className="h-4 w-4" />
            )}
          </button>

          {/* Brand Logo */}
          <div className="flex items-center gap-2">
            <div className="flex h-7 w-7 items-center justify-center rounded-md bg-indigo-600 text-white">
              <FileStack className="h-4 w-4" />
            </div>
            <span className="text-sm font-bold tracking-tight text-slate-900 dark:text-white">
              Doc<span className="text-indigo-600 dark:text-indigo-400">Nook</span>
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
            sidebarCollapsed ? 'w-14' : 'w-60'
          }`}
        >
          <nav className="flex-1 space-y-0.5 overflow-y-auto p-2">
            {TOOLS_REGISTRY.map((tool, idx) => {
              const Icon = tool.icon;
              const isActive = activeTool?.id === tool.id;
              const showGroupHeader =
                tool.group &&
                (idx === 0 || TOOLS_REGISTRY[idx - 1].group !== tool.group);
              return (
                <div key={tool.id}>
                  {showGroupHeader &&
                    (sidebarCollapsed ? (
                      idx > 0 && (
                        <div className="my-1.5 h-px bg-slate-200 dark:bg-slate-800" />
                      )
                    ) : (
                      <div
                        className={`px-2 text-[10px] font-bold uppercase tracking-wider text-slate-400 dark:text-slate-500 ${
                          idx === 0 ? 'pb-1 pt-0.5' : 'pb-1 pt-2.5'
                        }`}
                      >
                        {tool.group}
                      </div>
                    ))}
                  <button
                    type="button"
                    disabled={!tool.ready}
                    onClick={() => selectTool(tool)}
                    title={
                      tool.ready
                        ? tool.name
                        : `${tool.name} (${tool.badge || 'Coming Soon'})`
                    }
                    className={`flex w-full items-center gap-2.5 rounded-md px-2 py-1.5 text-left transition ${
                      sidebarCollapsed ? 'justify-center px-0' : ''
                    } ${
                      isActive
                        ? 'bg-indigo-50 text-indigo-900 ring-1 ring-indigo-300 dark:bg-indigo-950/60 dark:text-indigo-100 dark:ring-indigo-700'
                        : tool.ready
                          ? 'cursor-pointer text-slate-700 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800'
                          : 'cursor-not-allowed text-slate-400 opacity-65'
                    }`}
                  >
                    <Icon
                      className={`h-8 w-8 shrink-0 rounded-md shadow-xs transition ${
                        isActive ? 'ring-2 ring-indigo-500/60' : ''
                      }`}
                    />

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
                </div>
              );
            })}
          </nav>

          {/* Bottom Pinned About & Settings Tabs */}
          <div className="space-y-1 border-t border-slate-100 p-2 dark:border-slate-800">
            <button
              type="button"
              onClick={openAbout}
              title="About DocNook"
              className={`flex w-full cursor-pointer items-center gap-2.5 rounded-md px-2 py-2 text-left transition ${
                sidebarCollapsed ? 'justify-center px-0' : ''
              } ${
                activeToolId === 'about'
                  ? 'bg-indigo-50 text-indigo-900 ring-1 ring-indigo-300 dark:bg-indigo-950/60 dark:text-indigo-100 dark:ring-indigo-700'
                  : 'text-slate-700 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800'
              }`}
            >
              <AboutToolIcon
                className={`h-8 w-8 shrink-0 rounded-md shadow-xs transition ${
                  activeToolId === 'about' ? 'ring-2 ring-indigo-500/60' : ''
                }`}
              />

              {!sidebarCollapsed && (
                <div className="min-w-0 flex-1">
                  <div className="text-xs font-bold">About DocNook</div>
                  <div className="truncate text-[10px] text-slate-500 dark:text-slate-400">
                    App Info &amp; DESH Links
                  </div>
                </div>
              )}
            </button>

            <button
              type="button"
              onClick={openSettings}
              title="Settings"
              className={`flex w-full cursor-pointer items-center gap-2.5 rounded-md px-2 py-2 text-left transition ${
                sidebarCollapsed ? 'justify-center px-0' : ''
              } ${
                activeToolId === 'settings'
                  ? 'bg-indigo-50 text-indigo-900 ring-1 ring-indigo-300 dark:bg-indigo-950/60 dark:text-indigo-100 dark:ring-indigo-700'
                  : 'text-slate-700 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800'
              }`}
            >
              <SettingsToolIcon
                className={`h-8 w-8 shrink-0 rounded-md shadow-xs transition ${
                  activeToolId === 'settings' ? 'ring-2 ring-indigo-500/60' : ''
                }`}
              />

              {!sidebarCollapsed && (
                <div className="min-w-0 flex-1">
                  <div className="text-xs font-bold">Settings</div>
                  <div className="truncate text-[10px] text-slate-500 dark:text-slate-400">
                    Appearance &amp; Theme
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
                    <FileStack className="h-4 w-4" />
                  </div>
                  <span className="font-extrabold text-slate-900 dark:text-white">
                    Doc<span className="text-indigo-600 dark:text-indigo-400">Nook</span>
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

              <nav className="flex-1 space-y-1 overflow-y-auto p-3">
                {TOOLS_REGISTRY.map((tool, idx) => {
                  const Icon = tool.icon;
                  const isActive = activeTool?.id === tool.id;
                  const showGroupHeader =
                    tool.group &&
                    (idx === 0 || TOOLS_REGISTRY[idx - 1].group !== tool.group);
                  return (
                    <div key={tool.id}>
                      {showGroupHeader && (
                        <div
                          className={`px-2 text-[10px] font-bold uppercase tracking-wider text-slate-400 dark:text-slate-500 ${
                            idx === 0 ? 'pb-1 pt-0.5' : 'pb-1 pt-2.5'
                          }`}
                        >
                          {tool.group}
                        </div>
                      )}
                      <button
                        type="button"
                        disabled={!tool.ready}
                        onClick={() => selectTool(tool)}
                        className={`flex w-full items-center gap-3 rounded-md px-2.5 py-2 text-left transition ${
                          isActive
                            ? 'bg-indigo-50 text-indigo-900 ring-1 ring-indigo-300 dark:bg-indigo-950/60 dark:text-indigo-100 dark:ring-indigo-700'
                            : tool.ready
                              ? 'cursor-pointer text-slate-700 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800'
                              : 'cursor-not-allowed text-slate-400 opacity-65'
                        }`}
                      >
                        <Icon
                          className={`h-9 w-9 shrink-0 rounded-md shadow-xs ${
                            isActive ? 'ring-2 ring-indigo-500/60' : ''
                          }`}
                        />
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
                    </div>
                  );
                })}
              </nav>

              <div className="space-y-1.5 border-t border-slate-200 p-3 dark:border-slate-800">
                <button
                  type="button"
                  onClick={openAbout}
                  className={`flex w-full cursor-pointer items-center gap-3 rounded-md px-2.5 py-2 text-left transition ${
                    activeToolId === 'about'
                      ? 'bg-indigo-50 text-indigo-900 ring-1 ring-indigo-300 dark:bg-indigo-950/60 dark:text-indigo-100 dark:ring-indigo-700'
                      : 'text-slate-700 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800'
                  }`}
                >
                  <AboutToolIcon
                    className={`h-9 w-9 shrink-0 rounded-md shadow-xs ${
                      activeToolId === 'about' ? 'ring-2 ring-indigo-500/60' : ''
                    }`}
                  />
                  <div>
                    <div className="text-sm font-bold">About DocNook</div>
                    <div className="text-xs text-slate-500 dark:text-slate-400">
                      App Info &amp; DESH Links
                    </div>
                  </div>
                </button>

                <button
                  type="button"
                  onClick={openSettings}
                  className={`flex w-full cursor-pointer items-center gap-3 rounded-md px-2.5 py-2 text-left transition ${
                    activeToolId === 'settings'
                      ? 'bg-indigo-50 text-indigo-900 ring-1 ring-indigo-300 dark:bg-indigo-950/60 dark:text-indigo-100 dark:ring-indigo-700'
                      : 'text-slate-700 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800'
                  }`}
                >
                  <SettingsToolIcon
                    className={`h-9 w-9 shrink-0 rounded-md shadow-xs ${
                      activeToolId === 'settings' ? 'ring-2 ring-indigo-500/60' : ''
                    }`}
                  />
                  <div>
                    <div className="text-sm font-bold">Settings</div>
                    <div className="text-xs text-slate-500 dark:text-slate-400">
                      Appearance &amp; Theme
                    </div>
                  </div>
                </button>
              </div>
            </aside>
          </div>
        )}

        {/* Full-Width Tool Workspace + Global Footer */}
        <div className="flex min-w-0 flex-1 flex-col overflow-hidden">
          <main className="min-h-0 min-w-0 flex-1 overflow-y-auto p-2.5 sm:p-3">
            {activeToolId === 'about' ? (
              <AboutTool />
            ) : activeToolId === 'settings' ? (
              <SettingsTool themeMode={themeMode} onChangeTheme={setThemeMode} />
            ) : activeTool?.id === 'pdf-to-image' ? (
              <PdfToImageTool />
            ) : activeTool?.id === 'pdf-organizer' ? (
              <PdfOrganizerTool />
            ) : activeTool?.id === 'pdf-sign-stamp' ? (
              <PdfSignStampTool />
            ) : activeTool?.id === 'pdf-watermark-pages' ? (
              <PdfWatermarkTool />
            ) : activeTool?.id === 'id-card-sheet' ? (
              <IdCardSheetTool />
            ) : activeTool?.id === 'passport-photo' ? (
              <PassportPhotoTool />
            ) : activeTool?.id === 'repeat-grid-sheet' ? (
              <RepeatGridTool />
            ) : activeTool?.id === 'qr-studio' ? (
              <QrStudioTool />
            ) : activeTool?.id === 'image-to-text' ? (
              <OcrTool />
            ) : activeTool?.id === 'bulk-image-crop' ? (
              <BulkCropTool />
            ) : activeTool?.id === 'bulk-image-compressor' ? (
              <BulkCompressorTool />
            ) : (
              <DuplexTool />
            )}
          </main>

          <footer className="flex shrink-0 items-center justify-center gap-2 border-t border-slate-200 bg-white px-4 py-1.5 dark:border-slate-800/80 dark:bg-slate-900">
            <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
              Developed By
            </span>
            <a
              href={APP_CONFIG.portalUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-slate-50 px-2.5 py-0.5 transition hover:border-sky-400/60 hover:bg-slate-100 dark:border-slate-700/80 dark:bg-slate-800/75 dark:hover:border-sky-500/50 dark:hover:bg-slate-800"
              title="DESH Digital Hub"
            >
              <img
                src={deshShieldImg}
                alt="DESH Shield"
                className="h-4 w-4 shrink-0 object-contain"
              />
              <span className="text-[11px] font-extrabold tracking-wider text-slate-800 dark:text-white">
                DESH
              </span>
            </a>
          </footer>
        </div>
      </div>
    </div>
  );
}
