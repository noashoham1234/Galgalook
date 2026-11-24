import { describe, expect, it } from 'vitest';
import { listAddresses, phoneBanner, pickLanAddress } from './lanAddress.ts';

const ipv4 = (address: string, internal = false) => ({ address, family: 'IPv4', internal });

describe('pickLanAddress', () => {
  it('prefers Wi-Fi and skips VirtualBox, WSL and loopback adapters', () => {
    const addresses = listAddresses({
      'Ethernet 2': [ipv4('192.168.56.1')],
      'Wi-Fi': [ipv4('10.0.0.252'), { address: 'fe80::1', family: 'IPv6', internal: false }],
      'Loopback Pseudo-Interface 1': [ipv4('127.0.0.1', true)],
      'vEthernet (WSL (Hyper-V firewall))': [ipv4('172.22.176.1')],
    });
    expect(pickLanAddress(addresses)).toBe('10.0.0.252');
  });

  it('falls back to a physical wired adapter', () => {
    const addresses = listAddresses({
      Ethernet: [ipv4('192.168.1.20')],
      'vEthernet (Default Switch)': [ipv4('172.20.0.1')],
    });
    expect(pickLanAddress(addresses)).toBe('192.168.1.20');
  });

  it('ignores public and numeric-family entries correctly', () => {
    const addresses = listAddresses({ 'Wi-Fi': [{ address: '192.168.0.7', family: 4, internal: false }], Other: [ipv4('8.8.8.8')] });
    expect(pickLanAddress(addresses)).toBe('192.168.0.7');
  });

  it('returns null when there is no LAN address', () => {
    expect(pickLanAddress(listAddresses({ lo: [ipv4('127.0.0.1', true)] }))).toBeNull();
  });
});

describe('phoneBanner', () => {
  it('shows the phone URL and the health check URL', () => {
    const text = phoneBanner('10.0.0.252', 5173);
    expect(text).toContain('http://10.0.0.252:5173');
    expect(text).toContain('http://10.0.0.252:5173/api/v1/health');
  });
});
