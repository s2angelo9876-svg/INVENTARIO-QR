import os from 'node:os';
import type { Request } from 'express';

const LOOPBACK_ADDRESSES = new Set(['127.0.0.1', '::1', '::ffff:127.0.0.1']);
const WIFI_IFACE_REGEX = /(wi-?fi|wlan|wireless)/i;
const VIRTUAL_IFACE_REGEX =
  /(vethernet|virtual|vmware|vbox|hyper-v|wsl|docker|tailscale|zerotier|loopback|tun|tap)/i;

export interface LanAddress {
  iface: string;
  address: string;
}

export function isLoopbackAddress(address: string | undefined): boolean {
  if (!address) return false;
  return LOOPBACK_ADDRESSES.has(address);
}

export function defaultGetClientIp(req: Request): string {
  if (req.app?.get('trust proxy')) {
    return req.ip || req.socket?.remoteAddress || '';
  }
  return req.socket?.remoteAddress || req.ip || '';
}

function getInterfacePriority(ifaceName: string): number {
  if (WIFI_IFACE_REGEX.test(ifaceName)) return 0;
  if (VIRTUAL_IFACE_REGEX.test(ifaceName)) return 2;
  return 1;
}

export function extractLanAddresses(
  interfaces: NodeJS.Dict<os.NetworkInterfaceInfo[]> = os.networkInterfaces()
): LanAddress[] {
  const candidates: Array<{ iface: string; address: string; priority: number }> = [];

  for (const [iface, infos] of Object.entries(interfaces)) {
    if (!infos) continue;
    for (const info of infos) {
      const family = String(info.family);
      if ((family === 'IPv4' || family === '4') && !info.internal && info.address) {
        candidates.push({
          iface,
          address: info.address,
          priority: getInterfacePriority(iface),
        });
      }
    }
  }

  candidates.sort((a, b) => {
    if (a.priority !== b.priority) return a.priority - b.priority;
    return a.iface.localeCompare(b.iface);
  });

  return candidates.map(({ iface, address }) => ({ iface, address }));
}
