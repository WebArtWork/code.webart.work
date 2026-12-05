import { defineConfig } from '@capawesome/capacitor-electron/config';
import { createHash } from 'node:crypto';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { app } from 'electron';

// The default policy of @capawesome/capacitor-electron, plus plain http/ws to this machine (127.0.0.1
// and localhost), where the agents run (ai-host or `my-agent --serve`), Google Fonts, and the inline
// scripts of the built pages (theme, startup screen, stylesheet loading), allowed by their hashes.
const LOCAL = 'http://127.0.0.1:* http://localhost:* ws://127.0.0.1:* ws://localhost:*';

/** 'sha256-...' for every inline <script> in the bundled pages, read when the app starts. */
function inlineScriptHashes(): string[] {
  const hashes = new Set<string>();
  const walk = (dir: string) => {
    for (const name of readdirSync(dir)) {
      const path = join(dir, name);
      if (statSync(path).isDirectory()) {
        walk(path);
      } else if (name.endsWith('.html')) {
        for (const match of readFileSync(path, 'utf8').matchAll(/<script(?![^>]*\bsrc=)[^>]*>([\s\S]*?)<\/script>/g)) {
          hashes.add(`'sha256-${createHash('sha256').update(match[1]).digest('base64')}'`);
        }
      }
    }
  };
  try {
    walk(join(app.getAppPath(), 'app'));
  } catch {
    // No bundled pages (the dev server serves them): no hashes.
  }
  return [...hashes];
}

export default defineConfig({
  window: {
    width: 1200,
    height: 800,
    minWidth: 400,
    minHeight: 600,
  },
  csp: {
    policy: [
      "default-src 'self'",
      ["script-src 'self'", ...inlineScriptHashes()].join(' '),
      "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
      "img-src 'self' data: blob: https:",
      "font-src 'self' data: https://fonts.gstatic.com",
      "media-src 'self' blob:",
      `connect-src 'self' https: wss: ${LOCAL}`,
      "object-src 'none'",
      "frame-src 'none'",
      "base-uri 'self'",
      "form-action 'self'",
    ].join('; '),
  },
});
