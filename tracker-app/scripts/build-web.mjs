/**
 * Builds the web version of the app into dashboard/public/app, where the dashboard serves it at /app.
 * On the iPhone: open https://<dashboard>/app in Safari, Share → Add to Home Screen.
 *
 *   node scripts/build-web.mjs        (from tracker-app; the dashboard build runs it too)
 *
 * The Clerk publishable key comes from EXPO_PUBLIC_CLERK_PUBLISHABLE_KEY, or the dashboard's
 * NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY (same Clerk app).
 */
import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync, rmSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const appDir = join(dirname(fileURLToPath(import.meta.url)), '..');
const outDir = join(appDir, '..', 'dashboard', 'public', 'app');

const env = { ...process.env };
env.EXPO_PUBLIC_CLERK_PUBLISHABLE_KEY ||= process.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY ?? '';
if (!env.EXPO_PUBLIC_CLERK_PUBLISHABLE_KEY) {
  console.error('build-web: set EXPO_PUBLIC_CLERK_PUBLISHABLE_KEY (or NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY)');
  process.exit(1);
}
delete env.EXPO_PUBLIC_DEV_SKIP_AUTH;

rmSync(outDir, { recursive: true, force: true });
execFileSync('npx', ['expo', 'export', '--platform', 'web', '--output-dir', outDir, ...process.argv.slice(2)], { cwd: appDir, env, stdio: 'inherit' });

// Home Screen web app: manifest, icon, full screen under the status bar, theme colors.
const head = [
  '<link rel="manifest" href="/app/manifest.webmanifest" />',
  '<link rel="apple-touch-icon" href="/app/apple-touch-icon.png" />',
  '<meta name="apple-mobile-web-app-capable" content="yes" />',
  '<meta name="mobile-web-app-capable" content="yes" />',
  '<meta name="apple-mobile-web-app-title" content="Life" />',
  '<meta name="apple-mobile-web-app-status-bar-style" content="black-translucent" />',
  '<meta name="theme-color" content="#F4F6F4" media="(prefers-color-scheme: light)" />',
  '<meta name="theme-color" content="#111816" media="(prefers-color-scheme: dark)" />',
  // Native feel: edge to edge under the status bar (brand strip behind its white text), no page bounce or
  // selection, no tap flash, text boxes in the app's font, focus ring in the app's green.
  '<style>' +
    'html{background:#F4F6F4;height:100%}@media (prefers-color-scheme:dark){html{background:#111816}}' +
    'html,body{overscroll-behavior:none;-webkit-tap-highlight-color:transparent;-webkit-text-size-adjust:100%}' +
    'body{position:fixed;inset:0;width:100%;-webkit-user-select:none;user-select:none;-webkit-touch-callout:none}' +
    '#root{box-sizing:border-box;padding-top:env(safe-area-inset-top);height:100%}' +
    'body::before{content:"";position:fixed;top:0;left:0;right:0;height:env(safe-area-inset-top);background:#0E6B5C;z-index:99999}' +
    '@media (prefers-color-scheme:dark){body::before{background:#111816}}' +
    'input,textarea{-webkit-user-select:text;user-select:text;font-family:IBMPlexSans_400Regular,-apple-system,system-ui,sans-serif;font-size:16px}' +
    ':focus-visible{outline:2px solid #0E6B5C;outline-offset:1px}' +
    '</style>',
].join('\n    ');
const indexPath = join(outDir, 'index.html');
let html = readFileSync(indexPath, 'utf8');
html = html.replace(/<meta name="viewport"[^>]*>/, '<meta name="viewport" content="width=device-width, initial-scale=1, maximum-scale=1, viewport-fit=cover" />');
html = html.replace(/<title>[^<]*<\/title>/, '<title>Life</title>');
html = html.replace('</head>', `    ${head}\n  </head>`);
writeFileSync(indexPath, html);
console.log(`build-web: web app ready in ${outDir}`);
