import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { safeNextPath } from './safeNextPath.ts';
import { authedRequest, getAuthState, login, logout, refreshSession, restoreSession, setAuthStateForTests } from './session.ts';

const user = { id: 'u1', fullName: 'דנה', role: 'physiotherapist', mustChangePassword: false, departmentIds: [] } as const;
const tokens = (accessToken: string) => ({ accessToken, expiresIn: 900, user });
const json = (status: number, body?: unknown) =>
  new Response(body === undefined ? null : JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

let fetchMock: ReturnType<typeof vi.fn>;
beforeEach(() => {
  fetchMock = vi.fn();
  vi.stubGlobal('fetch', fetchMock);
  setAuthStateForTests({ status: 'loading' });
});
afterEach(() => vi.unstubAllGlobals());

const calls = () => fetchMock.mock.calls.map(([url, init]) => [String(url), (init as RequestInit).method]);

describe('session', () => {
  it('logs in and sends the client header', async () => {
    fetchMock.mockResolvedValueOnce(json(200, tokens('A1')));
    await login('dana', 'pw');
    expect(getAuthState()).toEqual({ status: 'authenticated', user });
    const [, init] = fetchMock.mock.calls[0]!;
    expect((init as RequestInit).headers).toMatchObject({ 'x-galgalook-client': 'web' });
  });

  it('shows the Hebrew server message on a failed login', async () => {
    fetchMock.mockResolvedValueOnce(json(401, { message: 'שם המשתמש או הסיסמה שגויים' }));
    await expect(login('dana', 'bad')).rejects.toThrow('שם המשתמש או הסיסמה שגויים');
  });

  it('restores the session from the refresh cookie on start, or becomes anonymous', async () => {
    fetchMock.mockResolvedValueOnce(json(200, tokens('A1')));
    await restoreSession();
    expect(getAuthState().status).toBe('authenticated');

    setAuthStateForTests({ status: 'loading' });
    fetchMock.mockResolvedValueOnce(json(401, { message: 'x' }));
    await restoreSession();
    expect(getAuthState()).toEqual({ status: 'anonymous' });
  });

  it('renews an expired access token once and repeats the call', async () => {
    setAuthStateForTests({ status: 'authenticated', user }, 'OLD');
    fetchMock
      .mockResolvedValueOnce(json(401, { message: 'expired' }))
      .mockResolvedValueOnce(json(200, tokens('NEW')))
      .mockResolvedValueOnce(json(200, { ok: true }));
    await expect(authedRequest('/thing')).resolves.toEqual({ ok: true });
    expect(calls().map(([u]) => u)).toEqual(['/api/v1/thing', '/api/v1/auth/refresh', '/api/v1/thing']);
    const retry = fetchMock.mock.calls[2]![1] as RequestInit;
    expect(retry.headers).toMatchObject({ Authorization: 'Bearer NEW' });
  });

  it('sends the user to login when the session cannot be renewed', async () => {
    setAuthStateForTests({ status: 'authenticated', user }, 'OLD');
    fetchMock.mockResolvedValueOnce(json(401, {})).mockResolvedValueOnce(json(401, {}));
    await expect(authedRequest('/thing')).rejects.toThrow('יש להתחבר מחדש');
    expect(getAuthState()).toEqual({ status: 'anonymous', reason: 'expired' });
  });

  it('shares one refresh between parallel callers', async () => {
    fetchMock.mockResolvedValue(json(200, tokens('A')));
    await Promise.all([refreshSession(), refreshSession(), refreshSession()]);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('logs out locally even when the server cannot be reached', async () => {
    setAuthStateForTests({ status: 'authenticated', user }, 'T');
    fetchMock.mockRejectedValueOnce(new TypeError('offline'));
    await logout();
    expect(getAuthState()).toEqual({ status: 'anonymous', reason: 'logged-out' });
  });
});

describe('safeNextPath', () => {
  it('allows only paths inside the app', () => {
    expect(safeNextPath('/wheelchairs?status=available')).toBe('/wheelchairs?status=available');
    expect(safeNextPath('https://evil.example')).toBe('/');
    expect(safeNextPath('//evil.example')).toBe('/');
    expect(safeNextPath('/login')).toBe('/');
    expect(safeNextPath(null)).toBe('/');
  });
});
