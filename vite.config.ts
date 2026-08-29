import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { readFileSync } from 'node:fs';

// A visible "analyzed with vX" stamp (addendum §6) — read from package.json at
// build time so it can't drift from the release.
const APP_VERSION = JSON.parse(readFileSync('./package.json', 'utf8')).version;

// One policy, used for the dev-server header AND injected as a meta tag into
// the production build (a statically-hosted app has no server to set headers).
// connect-src carries exactly four classes of endpoint, all user-triggered:
// the opt-in IP reveal, and the three Tier-3 BYOK model providers.
const CSP = [
  "default-src 'self'",
  "script-src 'self'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data:",
  "connect-src 'self' https://ipinfo.io https://api.anthropic.com https://api.openai.com https://generativelanguage.googleapis.com",
  "worker-src 'self' blob:",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'none'",
].join('; ');

// Dev needs vite's inline HMR/react-refresh scripts; the shipped build does not.
const DEV_CSP = CSP.replace("script-src 'self'", "script-src 'self' 'unsafe-inline'");

export default defineConfig({
  plugins: [
    react(),
    {
      name: 'inject-csp-meta',
      apply: 'build',
      transformIndexHtml(html) {
        return html.replace(
          '<head>',
          `<head>\n    <meta http-equiv="Content-Security-Policy" content="${CSP}" />`
        );
      },
    },
  ],
  define: {
    __APP_VERSION__: JSON.stringify(APP_VERSION),
  },
  worker: {
    format: 'es'
  },
  server: {
    headers: {
      'Content-Security-Policy': DEV_CSP
    }
  }
});
