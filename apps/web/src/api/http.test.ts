import { afterEach, describe, expect, it, vi } from 'vitest';
import { ApiError, NETWORK_ERROR_MESSAGE, rawRequest } from './http.ts';

afterEach(() => vi.unstubAllGlobals());

describe('rawRequest – server not available', () => {
  it('no answer at all (server stopped) → the clear "no connection" message', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('Failed to fetch')));
    await expect(rawRequest('/auth/login', { method: 'POST', body: {} })).rejects.toMatchObject({
      status: 0,
      message: 'אין חיבור לשרת כרגע. נסו שוב בעוד כמה שניות.',
    });
  });

  it.each([502, 503, 504])('a %i from a proxy (server restarting) → the same message', async (status) => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('<html>Bad Gateway</html>', { status })));
    const error = await rawRequest('/auth/login').catch((e: unknown) => e);
    expect(error).toBeInstanceOf(ApiError);
    expect(error).toMatchObject({ status: 0, message: NETWORK_ERROR_MESSAGE });
  });

  it('other errors keep the server message', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(new Response(JSON.stringify({ message: 'שם המשתמש או הסיסמה שגויים' }), { status: 401 })),
    );
    await expect(rawRequest('/auth/login')).rejects.toMatchObject({ status: 401, message: 'שם המשתמש או הסיסמה שגויים' });
  });
});
