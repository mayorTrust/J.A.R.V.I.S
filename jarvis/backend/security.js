import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

/**
 * Local-only security layer.
 *
 * 1. The server binds to 127.0.0.1 (see server.js) so the LAN cannot reach it.
 * 2. Every /api request must carry a per-boot token, either:
 *      - the HttpOnly SameSite=Strict cookie issued when the UI page loads, or
 *      - an `X-Jarvis-Token` header (for the wake-word daemon, CLI, scripts).
 * 3. The Host header must be a loopback host, which blocks DNS-rebinding.
 * 4. If an Origin header is present it must be our own origin.
 *
 * The token is also written to ~/.jarvis/token so local helper processes
 * you run yourself can read it.
 */

const COOKIE_NAME = 'jarvis_token';
export const TOKEN = crypto.randomBytes(32).toString('hex');

export function persistToken() {
  try {
    const dir = path.join(os.homedir(), '.jarvis');
    fs.mkdirSync(dir, { recursive: true });
    const file = path.join(dir, 'token');
    fs.writeFileSync(file, TOKEN, { mode: 0o600 });
    return file;
  } catch (err) {
    console.warn('Could not persist Jarvis token file:', err.message);
    return null;
  }
}

function safeEqual(a, b) {
  const ab = Buffer.from(String(a || ''));
  const bb = Buffer.from(String(b || ''));
  if (ab.length !== bb.length) return false;
  return crypto.timingSafeEqual(ab, bb);
}

function parseCookies(header = '') {
  const out = {};
  for (const part of header.split(';')) {
    const idx = part.indexOf('=');
    if (idx < 0) continue;
    out[part.slice(0, idx).trim()] = decodeURIComponent(part.slice(idx + 1).trim());
  }
  return out;
}

function allowedHosts(port) {
  return new Set([`127.0.0.1:${port}`, `localhost:${port}`, `[::1]:${port}`]);
}

/** Rejects requests whose Host header is not loopback (anti DNS-rebinding). */
export function hostGuard(port) {
  const hosts = allowedHosts(port);
  return (req, res, next) => {
    if (!hosts.has(String(req.headers.host || '').toLowerCase())) {
      return res.status(403).json({ ok: false, error: 'Forbidden host.' });
    }
    next();
  };
}

/** Issues the auth cookie on any non-API page load. */
export function issueCookie() {
  return (req, res, next) => {
    if (!req.path.startsWith('/api')) {
      res.setHeader(
        'Set-Cookie',
        `${COOKIE_NAME}=${TOKEN}; HttpOnly; SameSite=Strict; Path=/`
      );
    }
    next();
  };
}

/** Protects /api. */
export function requireToken(port) {
  const hosts = allowedHosts(port);
  return (req, res, next) => {
    const origin = req.headers.origin;
    if (origin) {
      let originHost = '';
      try {
        originHost = new URL(origin).host.toLowerCase();
      } catch {
        // fall through to rejection
      }
      if (!hosts.has(originHost)) {
        return res.status(403).json({ ok: false, error: 'Forbidden origin.' });
      }
    }
    const cookieToken = parseCookies(req.headers.cookie || '')[COOKIE_NAME];
    const headerToken = req.headers['x-jarvis-token'];
    if (safeEqual(cookieToken, TOKEN) || safeEqual(headerToken, TOKEN)) {
      return next();
    }
    return res.status(401).json({ ok: false, error: 'Unauthorized.' });
  };
}
