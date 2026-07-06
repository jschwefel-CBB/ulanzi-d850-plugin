// Config loader — mirrors mx-d850-plugin's config handling.
//
// Reads ~/.config/ulanzi-d850/config.json (git-ignored). Every key is optional;
// a missing/invalid file falls back to defaults. No secrets here — the app's
// loopback WebSocket needs no auth (it binds 127.0.0.1 only).
//
// Schema (see ../../config.example.json):
//   { host, port, focusStep }
//     host       - D850Control WebSocket host (default 127.0.0.1)
//     port       - D850Control WebSocket port (default 54127)
//     focusStep  - focus magnitude sent per encoder detent (default 25; tuned on hardware — 3 was imperceptible)

import { readFileSync } from 'fs';
import { homedir } from 'os';
import { join } from 'path';

const DEFAULTS = {
  host: '127.0.0.1',
  port: 54127,
  focusStep: 25, // magnitude per dial detent; the app's coalescing focus queue absorbs bursts
};

export function configPath() {
  return join(homedir(), '.config', 'ulanzi-d850', 'config.json');
}

export function loadConfig() {
  let fileCfg = {};
  try {
    fileCfg = JSON.parse(readFileSync(configPath(), 'utf8'));
  } catch {
    // Missing/unreadable/invalid -> defaults apply.
  }
  return { ...DEFAULTS, ...pickKnown(fileCfg) };
}

// Only accept the known scalar keys (ignore _comment-style keys).
function pickKnown(o) {
  const out = {};
  for (const k of ['host', 'port', 'focusStep']) {
    if (o[k] !== undefined && o[k] !== null) out[k] = o[k];
  }
  for (const numKey of ['port', 'focusStep']) {
    if (typeof out[numKey] === 'string') {
      const n = parseInt(out[numKey], 10);
      out[numKey] = Number.isNaN(n) ? DEFAULTS[numKey] : n;
    }
  }
  return out;
}
