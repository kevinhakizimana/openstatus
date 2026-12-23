import { lookup } from 'node:dns/promises';
import { isIP } from 'node:net';
import { ForbiddenException, BadRequestException } from '@nestjs/common';
import { MonitorType } from '../database/entities';

export interface SafeTarget { url?: URL; host: string; port: number; address: string; }

export async function resolveSafeTarget(type: MonitorType, target: string, allowPrivate: boolean): Promise<SafeTarget> {
  let host: string; let port: number; let url: URL | undefined;
  if (type === MonitorType.Http || type === MonitorType.Https) {
    try { url = new URL(target); } catch { throw new BadRequestException('Enter a valid HTTP or HTTPS URL.'); }
    if (url.protocol !== `${type}:` || url.username || url.password || !url.hostname) throw new BadRequestException('The monitor URL protocol or authority is invalid.');
    host = url.hostname; port = Number(url.port || (type === MonitorType.Https ? 443 : 80));
  } else if (type === MonitorType.Ssl) {
    try { url = new URL(target.startsWith('https://') ? target : `https://${target}`); } catch { throw new BadRequestException('Enter a valid TLS hostname.'); }
    if (url.username || url.password) throw new BadRequestException('Credentials in the monitor target are not allowed.');
    host = url.hostname; port = Number(url.port || 443);
  } else if (type === MonitorType.Tcp) {
    const match = target.match(/^\[([0-9a-fA-F:]+)]:(\d{1,5})$|^([^:\s/]+):(\d{1,5})$/);
    if (!match) throw new BadRequestException('TCP targets must use host:port or [IPv6]:port.');
    host = match[1] || match[3]; port = Number(match[2] || match[4]);
  } else {
    host = target.trim().replace(/\.$/, ''); port = 53;
    if (!/^(?=.{1,253}$)([a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?\.)*[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?$/.test(host)) throw new BadRequestException('Enter a valid DNS hostname.');
  }
  if (port < 1 || port > 65535) throw new BadRequestException('Target port must be between 1 and 65535.');
  const addresses = isIP(host) ? [{ address: host }] : await lookup(host, { all: true, verbatim: true }).catch(() => { throw new BadRequestException('The target hostname cannot be resolved.'); });
  if (!addresses.length) throw new BadRequestException('The target hostname resolved to no addresses.');
  if (!allowPrivate && addresses.some(({ address }) => !isPublicAddress(address))) throw new ForbiddenException('Monitoring private, loopback, link-local, or reserved network addresses is disabled.');
  return { url, host, port, address: addresses[0].address };
}

export function isPublicAddress(address: string): boolean {
  const normalized = address.toLowerCase().split('%')[0];
  if (normalized.startsWith('::ffff:')) return isPublicAddress(normalized.slice(7));
  if (isIP(normalized) === 4) {
    const octets = normalized.split('.').map(Number); const [a, b] = octets;
    if (a === 0 || a === 10 || a === 127 || a >= 224) return false;
    if (a === 100 && b >= 64 && b <= 127) return false;
    if (a === 169 && b === 254) return false;
    if (a === 172 && b >= 16 && b <= 31) return false;
    if (a === 192 && (b === 0 || b === 168)) return false;
    if (a === 198 && (b === 18 || b === 19)) return false;
    if (a === 203 && b === 0 && octets[2] === 113) return false;
    return true;
  }
  if (isIP(normalized) === 6) {
    if (normalized === '::' || normalized === '::1') return false;
    if (/^(fc|fd|fe8|fe9|fea|feb)/.test(normalized)) return false;
    if (/^2001:db8:/i.test(normalized) || /^2001:0*10:/i.test(normalized)) return false;
    return true;
  }
  return false;
}
