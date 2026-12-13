import {
  Check,
  CheckCircle2,
  Copy,
  ExternalLink,
  FileCheck2,
  Globe,
  Laptop,
  MessageCircle,
  Palette,
  Sparkles,
} from 'lucide-react';
import { useState } from 'react';

const PORTAL_URL = 'https://desh.s.gy/desh-digital-hub';

const SERVICE_GROUPS = [
  {
    id: 'gov-jobs',
    title: 'රජයේ හා රැකියා ඔන්ලයින් අයදුම්පත්',
    subtitle: 'Government & Career Online Applications',
    icon: FileCheck2,
    iconBg: 'bg-indigo-50 text-indigo-600 dark:bg-indigo-950/60 dark:text-indigo-400',
    borderAccent: 'border-indigo-200/80 dark:border-indigo-900/60',
    items: [
      'පොලිස් වාර්තා (Police Clearance Certificate) ඔන්ලයින් අයදුම් කිරීම',
      'විභාග අයදුම්පත් (A/L, O/L, රජයේ විභාග, ගුරු විභාග)',
      'විශ්වවිද්‍යාල අයදුම්පත් හා ලියාපදිංචි කිරීම්',
      'Passport ඔන්ලයින් දිනයන් වෙන් කිරීම',
      'විදේශ රැකියා හා NVQ ලියාපදිංචි කිරීම්',
      'වාහන ආදායම් බලපත්‍ර (Revenue License) අලුත් කිරීම',
      'අස්වැසුම අභියාචනා / විරෝධතා අයදුම් කිරීම',
      'TIN අංක ලියාපදිංචි කිරීම',
    ],
  },
  {
    id: 'design-cv',
    title: 'CV සහ ග්‍රැෆික් නිර්මාණ',
    subtitle: 'CV Writing & Graphic Design',
    icon: Palette,
    iconBg: 'bg-rose-50 text-rose-600 dark:bg-rose-950/60 dark:text-rose-400',
    borderAccent: 'border-rose-200/80 dark:border-rose-900/60',
    items: [
      'ATS-Friendly CV / Resume (Sinhala & English)',
      'Social Media Flyers, FB/Insta Ads & Banners',
      'Visiting Cards, Wedding/Invitation Cards & Book Covers',
      'Softcopy (PDF/JPG) WhatsApp වෙතම ලබා දීම',
    ],
  },
  {
    id: 'remote-support',
    title: 'දුරස්ථ පරිගණක සහය (AnyDesk / TeamViewer)',
    subtitle: 'Live Remote PC & Software Support',
    icon: Laptop,
    iconBg: 'bg-amber-50 text-amber-600 dark:bg-amber-950/60 dark:text-amber-400',
    borderAccent: 'border-amber-200/80 dark:border-amber-900/60',
    items: [
      'Live Remote Connection & Software Setup',
      'Windows OS / MS Office Activation & Anti-Virus Setup',
      'Driver Fixes, Printer/Scanner Setup & Tech Guidance',
    ],
  },
  {
    id: 'web-software',
    title: 'වෙබ් අඩවි සහ මෘදුකාංග නිර්මාණය',
    subtitle: 'Websites & Full-Stack Software Solutions',
    icon: Globe,
    iconBg: 'bg-emerald-50 text-emerald-600 dark:bg-emerald-950/60 dark:text-emerald-400',
    borderAccent: 'border-emerald-200/80 dark:border-emerald-900/60',
    items: [
      'Business, Corporate & Portfolio Websites',
      'E-Commerce Stores & Cloud Web Applications (React / Full-Stack)',
      'Mobile Responsive Design & Maintenance',
    ],
  },
];

export default function AboutTool() {
  const [copiedUrl, setCopiedUrl] = useState(false);

  const handleCopyUrl = async () => {
    try {
      await navigator.clipboard.writeText(PORTAL_URL);
      setCopiedUrl(true);
      setTimeout(() => setCopiedUrl(false), 2000);
    } catch {
      // ignore clipboard errors
    }
  };

  return (
    <div className="flex h-full flex-col gap-3 overflow-y-auto pr-0.5">
      {/* Hero Banner */}
      <section className="rounded-lg border border-indigo-200 bg-gradient-to-br from-indigo-50 via-white to-sky-50 p-5 dark:border-indigo-900/70 dark:from-indigo-950/50 dark:via-slate-900 dark:to-slate-900">
        <div className="flex flex-col justify-between gap-4 lg:flex-row lg:items-center">
          <div className="space-y-2">
            <div className="inline-flex items-center gap-1.5 rounded bg-indigo-600/10 px-2.5 py-1 text-[11px] font-bold text-indigo-700 dark:bg-indigo-500/20 dark:text-indigo-300">
              <Sparkles className="h-3.5 w-3.5" />
              100% Online &amp; Shop Services
            </div>

            <h1 className="text-lg font-extrabold tracking-tight text-slate-900 dark:text-white sm:text-xl">
              DESH Digital Hub සේවාවන් දැන් අලුත්ම Redesign එකකින් — 100% Online හා Shop සේවාවන් එකම තැනකින්!
            </h1>

            <p className="max-w-3xl text-xs leading-relaxed text-slate-600 dark:text-slate-300 sm:text-sm">
              පෝලිම් වල රස්තියාදු නොවී, ගමන් බිමන් අඩු කරගෙන ඔබේ ෆෝන් එකෙන්ම හෝ PC එකෙන්ම මේ සේවාවන් දැන් පහසුවෙන්ම කරගන්න පුළුවන්.
            </p>
          </div>

          <div className="flex shrink-0 flex-wrap items-center gap-2">
            <a
              href={PORTAL_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-2 rounded-md bg-indigo-600 px-4 py-2.5 text-xs font-bold text-white shadow-xs transition hover:bg-indigo-700"
            >
              <ExternalLink className="h-4 w-4" />
              Visit DESH Digital Hub
            </a>
            <button
              type="button"
              onClick={handleCopyUrl}
              className="inline-flex cursor-pointer items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 py-2.5 text-xs font-semibold text-slate-700 transition hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
            >
              {copiedUrl ? (
                <>
                  <Check className="h-3.5 w-3.5 text-emerald-600" />
                  Copied
                </>
              ) : (
                <>
                  <Copy className="h-3.5 w-3.5" />
                  Copy Link
                </>
              )}
            </button>
          </div>
        </div>

        {/* How it works highlight */}
        <div className="mt-4 flex flex-wrap items-center gap-2 rounded-md border border-indigo-200/80 bg-white/80 px-3.5 py-2.5 text-xs text-slate-700 dark:border-indigo-900/60 dark:bg-slate-950/60 dark:text-slate-200">
          <MessageCircle className="h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
          <span>
            <strong className="font-bold text-slate-900 dark:text-white">කොහොමද කරන්නේ?</strong>{' '}
            <a
              href={PORTAL_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="font-semibold text-indigo-600 underline decoration-indigo-300 underline-offset-2 hover:text-indigo-700 dark:text-indigo-400"
            >
              {PORTAL_URL}
            </a>{' '}
            අපේ Site එකට ගිහින් විස්තර බලලා, WhatsApp message එකක් හෝ System එක හරහා message එකක් දාන්න — අපි ඔයාව contact කරගන්නම්!
          </span>
        </div>
      </section>

      {/* Services Cards Grid */}
      <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
        {SERVICE_GROUPS.map((group) => {
          const Icon = group.icon;
          return (
            <section
              key={group.id}
              className={`flex flex-col rounded-lg border bg-white p-4 dark:bg-slate-900 ${group.borderAccent}`}
            >
              <div className="mb-3 flex items-center gap-3 border-b border-slate-100 pb-3 dark:border-slate-800">
                <div
                  className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-md ${group.iconBg}`}
                >
                  <Icon className="h-4.5 w-4.5" />
                </div>
                <div className="min-w-0">
                  <h2 className="text-sm font-bold text-slate-900 dark:text-white">
                    {group.title}
                  </h2>
                  <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                    {group.subtitle}
                  </p>
                </div>
              </div>

              <ul className="space-y-2 text-xs text-slate-700 dark:text-slate-300">
                {group.items.map((item) => (
                  <li key={item} className="flex items-start gap-2">
                    <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-600 dark:text-emerald-400" />
                    <span className="leading-snug">{item}</span>
                  </li>
                ))}
              </ul>
            </section>
          );
        })}
      </div>

      {/* Footer Note */}
      <div className="rounded-lg border border-slate-200 bg-white px-4 py-3 text-xs text-slate-500 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-400">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span>
            <strong className="font-semibold text-slate-700 dark:text-slate-200">
              ShopToolsHub
            </strong>{' '}
            &middot; Built-in PDF, Compression &amp; NIC Print tools run 100% locally in your browser.
          </span>
          <a
            href={PORTAL_URL}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1 font-semibold text-indigo-600 hover:underline dark:text-indigo-400"
          >
            {PORTAL_URL}
            <ExternalLink className="h-3 w-3" />
          </a>
        </div>
      </div>
    </div>
  );
}
