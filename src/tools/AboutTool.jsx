import {
  ExternalLink,
  FileStack,
  Layers,
  ShieldCheck,
  Smartphone,
  Zap,
} from 'lucide-react';
import deshShieldImg from '../assets/desh-shield.png';
import { APP_CONFIG } from '../config/appConfig';
import { TOOLS_REGISTRY } from '../config/toolsRegistry';

const HIGHLIGHTS = [
  {
    id: 'privacy',
    icon: ShieldCheck,
    accent: 'bg-emerald-50 text-emerald-600 dark:bg-emerald-950/60 dark:text-emerald-400',
    title: '100% Browser-Based & Private',
    description:
      'All PDFs, photos, NIC scans, and documents are processed locally on your device. Nothing is uploaded to external servers.',
  },
  {
    id: 'speed',
    icon: Zap,
    accent: 'bg-indigo-50 text-indigo-600 dark:bg-indigo-950/60 dark:text-indigo-400',
    title: 'Built for Real-World Workflows',
    description:
      'Designed for teachers, students, offices, and print shops — from calibrated A4 sheets and Sinhala OCR to bulk auto-crop & compression.',
  },
  {
    id: 'pwa',
    icon: Smartphone,
    accent: 'bg-sky-50 text-sky-600 dark:bg-sky-950/60 dark:text-sky-400',
    title: 'Installable & Offline-Ready',
    description:
      'Install DocNook as a desktop or mobile app (PWA) straight from your browser with full Light, Dark, and System theme support.',
  },
];

function YoutubeIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" className="h-5 w-5" aria-hidden="true">
      <path d="M23.5 6.2a3.02 3.02 0 0 0-2.12-2.14C19.52 3.55 12 3.55 12 3.55s-7.52 0-9.38.51A3.02 3.02 0 0 0 .5 6.2 31.6 31.6 0 0 0 0 12a31.6 31.6 0 0 0 .5 5.8 3.02 3.02 0 0 0 2.12 2.14c1.86.51 9.38.51 9.38.51s7.52 0 9.38-.51a3.02 3.02 0 0 0 2.12-2.14A31.6 31.6 0 0 0 24 12a31.6 31.6 0 0 0-.5-5.8ZM9.6 15.57V8.43L15.82 12 9.6 15.57Z" />
    </svg>
  );
}

function TiktokIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" className="h-5 w-5" aria-hidden="true">
      <path d="M19.59 6.69a4.83 4.83 0 0 1-3.77-4.25V2h-3.45v13.67a2.89 2.89 0 0 1-2.88 2.5 2.89 2.89 0 0 1-2.89-2.89 2.89 2.89 0 0 1 2.89-2.89c.28 0 .54.04.79.1V9.01a6.33 6.33 0 0 0-.79-.05 6.34 6.34 0 0 0-6.34 6.34 6.34 6.34 0 0 0 6.34 6.34 6.34 6.34 0 0 0 6.33-6.34V8.69a8.18 8.18 0 0 0 4.78 1.52V6.76a4.85 4.85 0 0 1-1.01-.07Z" />
    </svg>
  );
}

function WhatsappIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" className="h-5 w-5" aria-hidden="true">
      <path d="M12.04 2C6.58 2 2.13 6.45 2.13 11.91c0 1.75.46 3.45 1.32 4.95L2.05 22l5.25-1.38a9.87 9.87 0 0 0 4.74 1.2h.01c5.46 0 9.91-4.45 9.91-9.91A9.86 9.86 0 0 0 12.04 2Zm5.76 14.12c-.24.68-1.42 1.3-1.97 1.38-.5.07-1.15.1-1.85-.12-.43-.14-.98-.32-1.69-.63-2.97-1.28-4.91-4.27-5.06-4.47-.15-.2-1.21-1.61-1.21-3.07 0-1.46.76-2.18 1.03-2.48.27-.3.59-.37.79-.37.2 0 .4 0 .57.01.18.01.43-.07.67.51.24.59.84 2.04.91 2.19.07.15.12.33.02.53-.1.2-.15.33-.3.5-.15.17-.31.38-.44.51-.15.15-.3.31-.13.6.17.3.77 1.27 1.65 2.05 1.14 1.01 2.1 1.33 2.4 1.48.3.15.47.12.64-.08.18-.2.74-.86.94-1.16.2-.3.4-.25.67-.15.27.1 1.74.82 2.04.97.3.15.5.22.57.34.07.12.07.7-.17 1.38Z" />
    </svg>
  );
}

function FacebookIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" className="h-5 w-5" aria-hidden="true">
      <path d="M22.675 0H1.325C.593 0 0 .593 0 1.325v21.351C0 23.407.593 24 1.325 24H12.82v-9.294H9.692v-3.622h3.128V8.413c0-3.1 1.893-4.788 4.659-4.788 1.325 0 2.463.099 2.795.143v3.24l-1.918.001c-1.504 0-1.795.715-1.795 1.763v2.313h3.587l-.467 3.622h-3.12V24h6.116c.73 0 1.323-.593 1.323-1.325V1.325C24 .593 23.407 0 22.675 0Z" />
    </svg>
  );
}

function PortalShieldIcon() {
  return (
    <img
      src={deshShieldImg}
      alt="DESH Digital Hub"
      className="h-5 w-5 object-contain"
    />
  );
}

const DESH_LINKS = [
  {
    id: 'portal',
    label: 'DESH Digital Hub',
    url: 'https://desh.s.gy/desh-digital-hub',
    icon: PortalShieldIcon,
    badgeClass: 'bg-sky-50 text-sky-600 dark:bg-sky-950/60 dark:text-sky-400',
    hoverBorder: 'hover:border-sky-300 dark:hover:border-sky-700',
  },
  {
    id: 'youtube',
    label: 'YouTube',
    url: 'https://desh.s.gy/youtube',
    icon: YoutubeIcon,
    badgeClass: 'bg-rose-50 text-rose-600 dark:bg-rose-950/60 dark:text-rose-400',
    hoverBorder: 'hover:border-rose-300 dark:hover:border-rose-700',
  },
  {
    id: 'tiktok',
    label: 'TikTok',
    url: 'https://desh.s.gy/tiktok',
    icon: TiktokIcon,
    badgeClass: 'bg-slate-100 text-slate-900 dark:bg-slate-800 dark:text-white',
    hoverBorder: 'hover:border-slate-400 dark:hover:border-slate-600',
  },
  {
    id: 'whatsapp',
    label: 'WhatsApp Community',
    url: 'https://desh.s.gy/whatsapp-community',
    icon: WhatsappIcon,
    badgeClass: 'bg-emerald-50 text-emerald-600 dark:bg-emerald-950/60 dark:text-emerald-400',
    hoverBorder: 'hover:border-emerald-300 dark:hover:border-emerald-700',
  },
  {
    id: 'facebook',
    label: 'Facebook',
    url: 'https://desh.s.gy/desh-digital-hub-fb',
    icon: FacebookIcon,
    badgeClass: 'bg-blue-50 text-blue-600 dark:bg-blue-950/60 dark:text-blue-400',
    hoverBorder: 'hover:border-blue-300 dark:hover:border-blue-700',
  },
];

export default function AboutTool() {
  const readyTools = TOOLS_REGISTRY.filter((tool) => tool.ready);

  return (
    <div className="mx-auto flex h-full max-w-6xl flex-col gap-3 overflow-y-auto pr-0.5">
      {/* DocNook Overview Hero */}
      <section className="rounded-lg border border-indigo-200/80 bg-gradient-to-br from-indigo-50 via-white to-sky-50 p-5 dark:border-indigo-900/60 dark:from-indigo-950/40 dark:via-slate-900 dark:to-slate-900">
        <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
          <div className="flex items-start gap-3.5">
            <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-indigo-600 text-white shadow-sm">
              <FileStack className="h-6 w-6" />
            </div>
            <div className="space-y-1.5">
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="text-lg font-extrabold tracking-tight text-slate-900 dark:text-white sm:text-xl">
                  About {APP_CONFIG.name}
                </h1>
                <span className="rounded-full bg-indigo-600/10 px-2.5 py-0.5 text-[11px] font-bold text-indigo-700 dark:bg-indigo-500/20 dark:text-indigo-300">
                  {readyTools.length} Free Browser Tools
                </span>
              </div>
              <p className="max-w-3xl text-xs leading-relaxed text-slate-600 dark:text-slate-300 sm:text-sm">
                <strong>DocNook</strong> is an all-in-one, free, and 100% browser-based document, print, OCR, and image utility suite. Everything runs privately on your own device without uploads, logins, or watermarks.
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* Core Principles */}
      <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
        {HIGHLIGHTS.map((item) => {
          const Icon = item.icon;
          return (
            <section
              key={item.id}
              className="flex flex-col gap-2 rounded-lg border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900"
            >
              <div className="flex items-center gap-2.5">
                <div className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg ${item.accent}`}>
                  <Icon className="h-4.5 w-4.5" />
                </div>
                <h2 className="text-sm font-bold text-slate-900 dark:text-white">
                  {item.title}
                </h2>
              </div>
              <p className="text-xs leading-relaxed text-slate-600 dark:text-slate-400">
                {item.description}
              </p>
            </section>
          );
        })}
      </div>

      {/* Included Utilities Overview */}
      <section className="rounded-lg border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
        <div className="mb-3 flex items-center gap-2">
          <Layers className="h-4 w-4 text-indigo-600 dark:text-indigo-400" />
          <h2 className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
            Included Toolkit ({readyTools.length} Tools)
          </h2>
        </div>

        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
          {readyTools.map((tool) => {
            const ToolIcon = tool.icon;
            return (
              <div
                key={tool.id}
                className="flex items-start gap-2.5 rounded-md border border-slate-100 bg-slate-50/70 p-2.5 dark:border-slate-800 dark:bg-slate-950/50"
              >
                <ToolIcon className="h-8 w-8 shrink-0 rounded-md" />
                <div className="min-w-0">
                  <div className="truncate text-xs font-bold text-slate-800 dark:text-slate-100">
                    {tool.name}
                  </div>
                  <p className="mt-0.5 line-clamp-2 text-[11px] leading-snug text-slate-500 dark:text-slate-400">
                    {tool.description}
                  </p>
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* DESH Official Links */}
      <section className="rounded-lg border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <img
              src={deshShieldImg}
              alt="DESH Shield"
              className="h-5 w-5 object-contain"
            />
            <h2 className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              DESH Official Links
            </h2>
          </div>
          <span className="text-[11px] font-medium text-slate-400 dark:text-slate-500">
            Connect &amp; follow updates
          </span>
        </div>

        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-5">
          {DESH_LINKS.map((link) => {
            const Icon = link.icon;
            return (
              <a
                key={link.id}
                href={link.url}
                target="_blank"
                rel="noopener noreferrer"
                className={`group flex items-center gap-3 rounded-lg border border-slate-200 bg-slate-50/70 p-3 transition hover:bg-white hover:shadow-xs dark:border-slate-800 dark:bg-slate-950/60 dark:hover:bg-slate-800/70 ${link.hoverBorder}`}
              >
                <div
                  className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg ${link.badgeClass}`}
                >
                  <Icon />
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-1 text-xs font-bold text-slate-800 group-hover:text-indigo-600 dark:text-slate-100 dark:group-hover:text-indigo-400">
                    <span className="truncate">{link.label}</span>
                    <ExternalLink className="h-3 w-3 shrink-0 opacity-60 transition group-hover:opacity-100" />
                  </div>
                  <div className="truncate text-[10px] text-slate-500 dark:text-slate-400">
                    {link.url.replace(/^https?:\/\//, '')}
                  </div>
                </div>
              </a>
            );
          })}
        </div>
      </section>
    </div>
  );
}
