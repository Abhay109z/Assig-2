import dns from 'node:dns/promises';
import net from 'node:net';
import * as cheerio from 'cheerio';
import { getSetting } from './db.ts';

function isPrivateOrBlockedIp(ip: string): boolean {
  if (!net.isIP(ip)) return true;

  // IPv6 checks
  if (ip.includes(':')) {
    const lower = ip.toLowerCase();
    if (
      lower === '::1' ||
      lower === '::' ||
      lower.startsWith('fc') ||
      lower.startsWith('fd') ||
      lower.startsWith('fe80') ||
      lower.startsWith('::ffff:127.') ||
      lower.startsWith('::ffff:10.') ||
      lower.startsWith('::ffff:192.168.') ||
      lower.startsWith('::ffff:169.254.')
    ) {
      return true;
    }
    return false;
  }

  // IPv4 checks
  const parts = ip.split('.').map((n) => Number.parseInt(n, 10));
  if (parts.length !== 4 || parts.some((n) => !Number.isFinite(n))) return true;
  const [a, b] = parts;
  if (a === 0 || a === 10 || a === 127) return true;
  if (a === 169 && b === 254) return true; // link-local / metadata
  if (a === 172 && b >= 16 && b <= 31) return true; // RFC1918
  if (a === 192 && b === 168) return true; // RFC1918
  if (a === 100 && b >= 64 && b <= 127) return true; // CGNAT
  if (a >= 224) return true; // multicast / reserved
  return false;
}

export interface WebSnapshotResult {
  url: string;
  title: string;
  extracted_text: string;
  fetched_at: string;
  byte_length: number;
}

export async function fetchPermittedPublicWebSnapshot(rawUrl: string): Promise<WebSnapshotResult> {
  // Enforce Offline Air-Gap Mode strictly before any outbound network call
  const offlineMode = getSetting('offline_mode', 'false') === 'true';
  if (offlineMode) {
    throw new Error(
      'Offline air-gap mode is enabled. External web research is blocked; use locally stored prospect data instead.'
    );
  }

  let parsed: URL;
  try {
    parsed = new URL(rawUrl.trim());
  } catch {
    throw new Error('Enter a valid public website URL starting with https:// or http://.');
  }

  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    throw new Error('Only http:// and https:// public web URLs are permitted.');
  }

  const hostname = parsed.hostname.toLowerCase();
  if (
    hostname === 'localhost' ||
    hostname.endsWith('.local') ||
    hostname.endsWith('.internal') ||
    hostname === 'metadata.google.internal'
  ) {
    throw new Error('Local or internal hostnames cannot be fetched by public-web research.');
  }

  // Resolve DNS and block loopback / RFC1918 / link-local / cloud metadata IPs
  let resolvedAddresses: Array<{ address: string }>;
  try {
    resolvedAddresses = await dns.lookup(hostname, { all: true });
  } catch {
    throw new Error(`Could not resolve hostname "${hostname}". Check connectivity or use local archived data.`);
  }

  if (resolvedAddresses.length === 0 || resolvedAddresses.some((r) => isPrivateOrBlockedIp(r.address))) {
    throw new Error('The target host resolves to a restricted private or loopback network address.');
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 8000);

  try {
    const response = await fetch(parsed.toString(), {
      method: 'GET',
      redirect: 'manual',
      signal: controller.signal,
      headers: {
        'User-Agent': 'HarveyLocalResearchBot/1.0 (+public-web-snapshot)',
        Accept: 'text/html,text/plain;q=0.9',
      },
    });

    if (response.status >= 300 && response.status < 400) {
      throw new Error('Target URL redirected. Please provide the direct canonical public page URL.');
    }

    if (!response.ok) {
      throw new Error(`Public page returned HTTP ${response.status}.`);
    }

    const contentType = response.headers.get('content-type') || '';
    if (!contentType.includes('text/html') && !contentType.includes('text/plain')) {
      throw new Error('Only public HTML or plain-text pages can be archived for prospect research.');
    }

    const rawText = await response.text();
    const bounded = rawText.slice(0, 512_000);

    const $ = cheerio.load(bounded);
    $('script, style, noscript, iframe, svg, nav, footer, header').remove();
    const title = ($('title').first().text() || hostname).replace(/\s+/g, ' ').trim();
    const metaDesc = ($('meta[name="description"]').attr('content') || '').trim();
    const bodyText = $('body').text().replace(/\s+/g, ' ').trim();

    const combined = [
      `Public web snapshot captured from ${parsed.toString()}`,
      `Page title: ${title}`,
      metaDesc ? `Meta summary: ${metaDesc}` : '',
      bodyText.slice(0, 3500),
    ]
      .filter(Boolean)
      .join('\n\n');

    return {
      url: parsed.toString(),
      title,
      extracted_text: combined,
      fetched_at: new Date().toISOString(),
      byte_length: bounded.length,
    };
  } catch (err) {
    if (err instanceof Error && err.name === 'AbortError') {
      throw new Error('Public web fetch timed out after 8 seconds.');
    }
    throw err;
  } finally {
    clearTimeout(timeout);
  }
}
