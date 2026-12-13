import process from 'node:process';
import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig, loadEnv } from 'vite';

function socialMetaPlugin(siteOrigin) {
  return {
    name: 'docnook-social-meta',
    transformIndexHtml(html) {
      const ogImageUrl = siteOrigin ? `${siteOrigin}/og-card.jpg` : '/og-card.jpg';
      return html.replaceAll('__OG_IMAGE_URL__', ogImageUrl).replaceAll(
        '__SITE_URL__',
        siteOrigin || ''
      );
    },
  };
}

// https://vite.dev/config/
export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '');
  const rawHost =
    env.VITE_SITE_URL ||
    process.env.VERCEL_PROJECT_PRODUCTION_URL ||
    process.env.VERCEL_URL ||
    '';
  const siteOrigin = rawHost
    ? /^https?:\/\//i.test(rawHost)
      ? rawHost.replace(/\/+$/, '')
      : `https://${rawHost.replace(/\/+$/, '')}`
    : '';

  return {
    plugins: [react(), tailwindcss(), socialMetaPlugin(siteOrigin)],
  };
});
