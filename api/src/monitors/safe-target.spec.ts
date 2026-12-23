import { BadRequestException, ForbiddenException } from '@nestjs/common';
import { MonitorType } from '../database/entities';
import { isPublicAddress, resolveSafeTarget } from './safe-target';

describe('monitor target network policy', () => {
  it.each(['127.0.0.1', '10.0.0.8', '172.16.10.2', '192.168.1.2', '169.254.169.254', '100.64.0.1', '224.0.0.1', '::1', 'fc00::1', 'fe80::1'])('blocks reserved address %s', (address) => {
    expect(isPublicAddress(address)).toBe(false);
  });

  it.each(['1.1.1.1', '8.8.8.8', '2606:4700:4700::1111'])('allows public address %s', (address) => {
    expect(isPublicAddress(address)).toBe(true);
  });

  it('rejects a URL whose scheme does not match the selected check type', async () => {
    await expect(resolveSafeTarget(MonitorType.Http, 'https://example.com', false)).rejects.toBeInstanceOf(BadRequestException);
  });

  it('blocks loopback endpoints when private monitoring is disabled', async () => {
    await expect(resolveSafeTarget(MonitorType.Http, 'http://127.0.0.1/health', false)).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('allows loopback endpoints only when the explicit private network setting is enabled', async () => {
    await expect(resolveSafeTarget(MonitorType.Http, 'http://127.0.0.1/health', true)).resolves.toMatchObject({ host: '127.0.0.1', address: '127.0.0.1' });
  });
});
