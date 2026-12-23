import { spawn, execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { getAllSettings, logActivity } from '../database/db.js';

const execFileAsync = promisify(execFile);

export const SEARCH_ENGINES = {
  google: {
    name: 'Google',
    url: (q) => `https://www.google.com/search?q=${encodeURIComponent(q)}`,
  },
  youtube: {
    name: 'YouTube',
    url: (q) => `https://www.youtube.com/results?search_query=${encodeURIComponent(q)}`,
  },
  duckduckgo: {
    name: 'DuckDuckGo',
    url: (q) => `https://duckduckgo.com/?q=${encodeURIComponent(q)}`,
  },
  bing: {
    name: 'Bing',
    url: (q) => `https://www.bing.com/search?q=${encodeURIComponent(q)}`,
  },
  github: {
    name: 'GitHub',
    url: (q) => `https://github.com/search?q=${encodeURIComponent(q)}`,
  },
  wikipedia: {
    name: 'Wikipedia',
    url: (q) => `https://en.wikipedia.org/w/index.php?search=${encodeURIComponent(q)}`,
  },
  stackoverflow: {
    name: 'Stack Overflow',
    url: (q) => `https://stackoverflow.com/search?q=${encodeURIComponent(q)}`,
  },
  amazon: {
    name: 'Amazon',
    url: (q) => `https://www.amazon.com/s?k=${encodeURIComponent(q)}`,
  },
  maps: {
    name: 'Google Maps',
    url: (q) => `https://www.google.com/maps/search/${encodeURIComponent(q)}`,
  },
  reddit: {
    name: 'Reddit',
    url: (q) => `https://www.reddit.com/search/?q=${encodeURIComponent(q)}`,
  },
  news: {
    name: 'Google News',
    url: (q) => `https://news.google.com/search?q=${encodeURIComponent(q)}`,
  },
};

function normalizeUrl(rawUrl) {
  const trimmed = String(rawUrl || '').trim();
  if (!trimmed) throw new Error('URL cannot be empty.');
  const withProto = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
  const parsed = new URL(withProto);
  if (!['http:', 'https:'].includes(parsed.protocol)) {
    throw new Error('Only http and https URLs are permitted.');
  }
  return parsed.toString();
}

const WIN_BROWSERS = {
  chrome: 'chrome',
  edge: 'msedge',
  firefox: 'firefox',
  brave: 'brave',
  opera: 'opera',
};

const LINUX_BROWSERS = {
  chrome: ['google-chrome', 'chromium', 'chromium-browser'],
  edge: ['microsoft-edge'],
  firefox: ['firefox'],
  brave: ['brave-browser'],
};

const MAC_BROWSERS = {
  chrome: 'Google Chrome',
  edge: 'Microsoft Edge',
  firefox: 'Firefox',
  brave: 'Brave Browser',
  safari: 'Safari',
};

export async function openUrlInBrowser(rawUrl, preferredBrowser = '') {
  const url = normalizeUrl(rawUrl);
  const settings = getAllSettings();
  const browserKey = String(preferredBrowser || settings.preferredBrowser || 'default').toLowerCase().trim();

  try {
    if (process.platform === 'win32') {
      if (browserKey !== 'default' && WIN_BROWSERS[browserKey]) {
        const child = spawn('cmd.exe', ['/c', 'start', '', WIN_BROWSERS[browserKey], url], {
          detached: true,
          stdio: 'ignore',
        });
        child.unref();
      } else {
        const child = spawn('cmd.exe', ['/c', 'start', '', url], {
          detached: true,
          stdio: 'ignore',
        });
        child.unref();
      }
      logActivity({
        category: 'browser',
        action: `Opened URL in ${browserKey === 'default' ? 'default browser' : browserKey}`,
        tier: 'reversible',
        target: url,
        status: 'completed',
      });
      return { ok: true, launched: true, url, browser: browserKey, platform: 'win32' };
    }

    if (process.platform === 'darwin') {
      const args = browserKey !== 'default' && MAC_BROWSERS[browserKey]
        ? ['-a', MAC_BROWSERS[browserKey], url]
        : [url];
      const child = spawn('open', args, { detached: true, stdio: 'ignore' });
      child.unref();
      logActivity({
        category: 'browser',
        action: `Opened URL in ${browserKey}`,
        tier: 'reversible',
        target: url,
        status: 'completed',
      });
      return { ok: true, launched: true, url, browser: browserKey, platform: 'darwin' };
    }

    // Linux: try requested browser or xdg-open if GUI session/binary exists
    const candidates =
      browserKey !== 'default' && LINUX_BROWSERS[browserKey]
        ? [...LINUX_BROWSERS[browserKey], 'xdg-open']
        : ['xdg-open', 'google-chrome', 'chromium', 'firefox'];

    let launchedBin = null;
    for (const bin of candidates) {
      try {
        await execFileAsync('which', [bin], { timeout: 1500 });
        if (process.env.DISPLAY || process.env.WAYLAND_DISPLAY) {
          const child = spawn(bin, [url], { detached: true, stdio: 'ignore' });
          child.unref();
          launchedBin = bin;
          break;
        }
      } catch {
        // try next
      }
    }

    if (launchedBin) {
      logActivity({
        category: 'browser',
        action: `Opened URL in ${launchedBin}`,
        tier: 'reversible',
        target: url,
        status: 'completed',
      });
      return { ok: true, launched: true, url, browser: launchedBin, platform: process.platform };
    }

    // Headless Linux environment (e.g., server/container): return the direct URL so UI can open in client browser tab!
    logActivity({
      category: 'browser',
      action: 'Prepared browser navigation link (delegated to client UI)',
      tier: 'reversible',
      target: url,
      status: 'completed',
    });
    return {
      ok: true,
      launched: false,
      clientOpenUrl: url,
      url,
      browser: browserKey,
      platform: process.platform,
      note: 'No local desktop display detected on server host; URL delegated to open directly in your active browser UI.',
    };
  } catch (err) {
    return { ok: false, url, error: err.message };
  }
}

function stripHtml(html) {
  return String(html || '')
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<noscript[\s\S]*?<\/noscript>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&nbsp;/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export async function webResearch(query, { maxResults = 6 } = {}) {
  const q = String(query || '').trim();
  if (!q) return { ok: false, error: 'Search query cannot be empty.' };

  const results = [];
  let instantAnswer = '';

  // 1. DuckDuckGo HTML lightweight search (real live web results)
  try {
    const res = await fetch(`https://html.duckduckgo.com/html/?q=${encodeURIComponent(q)}`, {
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/125.0.0.0 Safari/537.36',
        Accept: 'text/html,application/xhtml+xml',
      },
      signal: AbortSignal.timeout(8000),
    });
    if (res.ok) {
      const html = await res.text();
      const blockRegex = /<a[^>]*class="result__a"[^>]*href="([^"]+)"[^>]*>([\s\S]*?)<\/a>[\s\S]*?(?:<a[^>]*class="result__snippet"[^>]*>([\s\S]*?)<\/a>|<div[^>]*class="result__snippet"[^>]*>([\s\S]*?)<\/div>)/gi;
      let match;
      while ((match = blockRegex.exec(html)) !== null && results.length < maxResults) {
        let href = match[1];
        const uddgMatch = href.match(/[?&]uddg=([^&]+)/);
        if (uddgMatch) {
          try {
            href = decodeURIComponent(uddgMatch[1]);
          } catch {
            // keep original
          }
        }
        const title = stripHtml(match[2]);
        const snippet = stripHtml(match[3] || match[4] || '');
        if (title && href.startsWith('http')) {
          results.push({ title, url: href, snippet });
        }
      }
    }
  } catch {
    // continue to fallback APIs
  }

  // 2. DuckDuckGo Instant Answer API
  try {
    const apiRes = await fetch(
      `https://api.duckduckgo.com/?q=${encodeURIComponent(q)}&format=json&no_html=1&skip_disambig=1`,
      { signal: AbortSignal.timeout(5000) }
    );
    if (apiRes.ok) {
      const data = await apiRes.json();
      if (data.AbstractText) {
        instantAnswer = data.AbstractText;
        if (results.length < maxResults && data.AbstractURL) {
          results.unshift({
            title: data.Heading || q,
            url: data.AbstractURL,
            snippet: data.AbstractText,
          });
        }
      }
      if (results.length < maxResults && Array.isArray(data.RelatedTopics)) {
        for (const topic of data.RelatedTopics) {
          if (results.length >= maxResults) break;
          if (topic.Text && topic.FirstURL) {
            results.push({
              title: topic.Text.split(' - ')[0].slice(0, 120),
              url: topic.FirstURL,
              snippet: topic.Text,
            });
          }
        }
      }
    }
  } catch {
    // ignore
  }

  // 3. Wikipedia Opensearch fallback if still sparse
  if (results.length === 0) {
    try {
      const wikiRes = await fetch(
        `https://en.wikipedia.org/w/api.php?action=opensearch&search=${encodeURIComponent(q)}&limit=5&namespace=0&format=json`,
        { signal: AbortSignal.timeout(5000) }
      );
      if (wikiRes.ok) {
        const [, titles = [], descriptions = [], urls = []] = await wikiRes.json();
        for (let i = 0; i < titles.length; i++) {
          results.push({
            title: titles[i],
            url: urls[i],
            snippet: descriptions[i] || `Wikipedia article on ${titles[i]}`,
          });
        }
      }
    } catch {
      // ignore
    }
  }

  logActivity({
    category: 'browser',
    action: `Live web research: "${q}"`,
    tier: 'read_only',
    target: `${results.length} results`,
    status: 'completed',
  });

  return {
    ok: true,
    query: q,
    instantAnswer,
    results: results.slice(0, maxResults),
    searchUrl: SEARCH_ENGINES.google.url(q),
  };
}

export async function browserSearch(query, { engine = '', browser = '', alsoResearch = true } = {}) {
  const q = String(query || '').trim();
  if (!q) return { ok: false, error: 'Search query cannot be empty.' };

  const settings = getAllSettings();
  const engineKey = String(engine || settings.searchEngine || 'google').toLowerCase().trim();
  const selectedEngine = SEARCH_ENGINES[engineKey] || SEARCH_ENGINES.google;
  const targetUrl = selectedEngine.url(q);

  const [openRes, researchRes] = await Promise.all([
    openUrlInBrowser(targetUrl, browser),
    alsoResearch ? webResearch(q, { maxResults: 5 }).catch(() => null) : Promise.resolve(null),
  ]);

  return {
    ok: true,
    query: q,
    engine: selectedEngine.name,
    url: targetUrl,
    browserLaunch: openRes,
    clientOpenUrl: openRes.clientOpenUrl || targetUrl,
    research: researchRes?.ok ? researchRes : null,
  };
}

export async function fetchWebpage(rawUrl) {
  const url = normalizeUrl(rawUrl);
  try {
    const res = await fetch(url, {
      headers: {
        'User-Agent': 'Mozilla/5.0 (compatible; JARVIS-AI/7.0)',
        Accept: 'text/html,application/json,text/plain',
      },
      signal: AbortSignal.timeout(10000),
    });
    if (!res.ok) {
      return { ok: false, url, error: `HTTP ${res.status} fetching ${url}` };
    }
    const contentType = res.headers.get('content-type') || '';
    const raw = await res.text();
    const titleMatch = raw.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
    const title = titleMatch ? stripHtml(titleMatch[1]) : url;
    const text = contentType.includes('html') ? stripHtml(raw) : raw;

    logActivity({
      category: 'browser',
      action: `Fetched webpage content`,
      tier: 'read_only',
      target: url,
      status: 'completed',
    });

    return {
      ok: true,
      url,
      title,
      content: text.slice(0, 12000),
      truncated: text.length > 12000,
    };
  } catch (err) {
    return { ok: false, url, error: err.message };
  }
}
