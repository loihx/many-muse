import type { ProxyType } from '../shared/types.js';

export interface ParsedProxy {
  proxyType: ProxyType;
  proxyHost: string;
  proxyLabel: string;
  proxyRules: string;
  username?: string;
  password?: string;
}

/**
 * Parses proxy strings in formats:
 * - "" or "system" -> system proxy
 * - "http://user:pass@host:port"
 * - "https://host:port"
 * - "socks5://user:pass@host:port"
 * - "host:port:user:pass" (common proxy list format)
 * - "host:port"
 */
export function parseProxyInput(rawInput?: string, fallbackType: ProxyType = 'http'): ParsedProxy {
  const input = (rawInput ?? '').trim();
  if (!input || input.toLowerCase() === 'system' || input.toLowerCase() === 'direct') {
    return {
      proxyType: 'system',
      proxyHost: '',
      proxyLabel: 'Proxy hệ thống (US • Tự động)',
      proxyRules: 'direct://',
    };
  }

  // Handle host:port:user:pass format
  if (!input.includes('://')) {
    const colonParts = input.split(':');
    if (colonParts.length === 4) {
      const [host, port, username, password] = colonParts;
      const scheme = fallbackType === 'system' ? 'http' : fallbackType;
      return {
        proxyType: scheme,
        proxyHost: `${host}:${port}`,
        proxyLabel: `${scheme.toUpperCase()} • ${host}:${port}`,
        proxyRules: `${scheme}=${host}:${port}`,
        username,
        password,
      };
    }
    if (colonParts.length === 2) {
      const [host, port] = colonParts;
      const scheme = fallbackType === 'system' ? 'http' : fallbackType;
      return {
        proxyType: scheme,
        proxyHost: `${host}:${port}`,
        proxyLabel: `${scheme.toUpperCase()} • ${host}:${port}`,
        proxyRules: `${scheme}=${host}:${port}`,
      };
    }
  }

  try {
    const withProtocol = input.includes('://') ? input : `${fallbackType === 'system' ? 'http' : fallbackType}://${input}`;
    const url = new URL(withProtocol);
    const rawProto = url.protocol.replace(':', '').toLowerCase();
    const proxyType: ProxyType =
      rawProto === 'socks5' || rawProto === 'socks'
        ? 'socks5'
        : rawProto === 'https'
          ? 'https'
          : 'http';
    const hostPort = url.port ? `${url.hostname}:${url.port}` : url.hostname;
    const username = url.username ? decodeURIComponent(url.username) : undefined;
    const password = url.password ? decodeURIComponent(url.password) : undefined;
    const electronScheme = proxyType === 'socks5' ? 'socks5' : 'http';

    return {
      proxyType,
      proxyHost: hostPort,
      proxyLabel: `${proxyType.toUpperCase()} • ${hostPort}`,
      proxyRules: `${electronScheme}://${hostPort}`,
      username,
      password,
    };
  } catch {
    return {
      proxyType: 'system',
      proxyHost: '',
      proxyLabel: 'Proxy hệ thống (US • Tự động)',
      proxyRules: 'direct://',
    };
  }
}

/**
 * Parses cookie text pasted from DevTools / EditThisCookie JSON / Cookie header string
 */
export function normalizeCookieInput(raw: string): {
  valid: boolean;
  normalized: string;
  cookieCount: number;
  preview: string;
  detectedEmail?: string;
} {
  const trimmed = raw.trim();
  if (!trimmed) {
    return { valid: false, normalized: '', cookieCount: 0, preview: '' };
  }

  // Case 1: JSON array (Cookie-Editor / EditThisCookie export)
  if (trimmed.startsWith('[') || trimmed.startsWith('{')) {
    try {
      const parsed = JSON.parse(trimmed);
      const list = Array.isArray(parsed)
        ? parsed
        : Array.isArray(parsed.cookies)
          ? parsed.cookies
          : [parsed];
      const validPairs = list.filter(
        (item: Record<string, unknown>) => typeof item?.name === 'string' && typeof item?.value === 'string',
      );
      if (validPairs.length > 0) {
        const headerStr = validPairs.map((c: { name: string; value: string }) => `${c.name}=${c.value}`).join('; ');
        const emailMatch = trimmed.match(/[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/);
        return {
          valid: true,
          normalized: JSON.stringify(validPairs),
          cookieCount: validPairs.length,
          preview: `${validPairs.length} cookies (${headerStr.slice(0, 28)}...)`,
          detectedEmail: emailMatch?.[0],
        };
      }
    } catch {
      // fall through to raw header parsing
    }
  }

  // Case 2: Raw "name=value; name2=value2" cookie header string
  const pairs = trimmed
    .split(';')
    .map((segment) => segment.trim())
    .filter((segment) => segment.includes('='));

  if (pairs.length === 0) {
    return { valid: false, normalized: '', cookieCount: 0, preview: '' };
  }

  const structured = pairs.map((pair) => {
    const idx = pair.indexOf('=');
    return {
      name: pair.slice(0, idx).trim(),
      value: pair.slice(idx + 1).trim(),
      domain: '.muse.ai',
      path: '/',
    };
  });
  const emailMatch = trimmed.match(/[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/);

  return {
    valid: true,
    normalized: JSON.stringify(structured),
    cookieCount: structured.length,
    preview: `${structured.length} cookies (${pairs[0].slice(0, 26)}...)`,
    detectedEmail: emailMatch?.[0],
  };
}
