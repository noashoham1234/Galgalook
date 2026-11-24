import type { ClientKind } from '@galgalook/shared';

/**
 * Where the long-lived refresh token is kept.
 * - Browser / PWA: in an httpOnly cookie set by the server. JavaScript never sees
 *   it, so this store holds nothing.
 * - Native app (Phase 7, Capacitor): in the phone's secure storage (Keychain /
 *   Keystore), sent in the request body. Replace this module there.
 */
export interface RefreshTokenStore {
  kind: ClientKind;
  get(): Promise<string | null>;
  set(token: string | null): Promise<void>;
}

export const refreshTokenStore: RefreshTokenStore = {
  kind: 'web',
  get: async () => null,
  set: async () => {},
};
