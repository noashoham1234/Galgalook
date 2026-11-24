/**
 * Picks the computer's address on the local Wi-Fi/Ethernet network, so a phone
 * on the same network can open the dev server. Windows usually has several
 * adapters (WSL, Docker, VirtualBox, VPN); those are skipped.
 */

export interface NetworkAddress {
  /** Adapter name, e.g. "Wi-Fi". */
  name: string;
  address: string;
  family: string | number;
  internal: boolean;
}

/** Adapters created by virtual machines, containers and VPNs – never reachable from a phone. */
const VIRTUAL_ADAPTER = /vethernet|wsl|docker|hyper-v|virtualbox|vmware|vbox|loopback|bluetooth|tailscale|zerotier|vpn|tap-|tun/i;
const WIRELESS_ADAPTER = /wi-?fi|wlan|wireless/i;

function isPrivateIPv4(address: string): boolean {
  const [a, b] = address.split('.').map(Number);
  return a === 10 || (a === 192 && b === 168) || (a === 172 && b !== undefined && b >= 16 && b <= 31);
}

/**
 * Returns the best LAN IPv4 address: Wi-Fi first, then other physical adapters.
 * null when none is found (e.g. not connected to a network).
 */
export function pickLanAddress(addresses: NetworkAddress[]): string | null {
  const candidates = addresses.filter(
    (a) =>
      (a.family === 'IPv4' || a.family === 4) &&
      !a.internal &&
      isPrivateIPv4(a.address) &&
      !VIRTUAL_ADAPTER.test(a.name),
  );
  const wireless = candidates.find((a) => WIRELESS_ADAPTER.test(a.name));
  return (wireless ?? candidates[0])?.address ?? null;
}

/** Flattens os.networkInterfaces() into a list with adapter names. */
export function listAddresses(
  interfaces: Record<string, Array<Omit<NetworkAddress, 'name'>> | undefined>,
): NetworkAddress[] {
  return Object.entries(interfaces).flatMap(([name, list]) => (list ?? []).map((a) => ({ ...a, name })));
}

/** The Hebrew message printed when the dev server is opened to the network. */
export function phoneBanner(address: string | null, port: number): string {
  const line = '─'.repeat(58);
  if (!address) {
    return [
      line,
      ' לא נמצאה כתובת רשת מקומית. ודאו שהמחשב מחובר ל-Wi-Fi,',
      ' ואז הפעילו מחדש: npm run dev:phone',
      line,
    ].join('\n');
  }
  return [
    line,
    ' 📱 כתובת לפתיחה בטלפון (באותה רשת Wi-Fi):',
    '',
    `    http://${address}:${port}`,
    '',
    ` בדיקת השרת מהטלפון: http://${address}:${port}/api/v1/health`,
    line,
  ].join('\n');
}
