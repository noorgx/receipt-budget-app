import * as Crypto from 'expo-crypto';
import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';
import type { Api } from '@/data/api';

const INSTALL = 'installation_id';
const TOKEN = 'api_token';
const USER = 'user_id';

/** Secure storage on device; plain localStorage on web preview. */
const get = (k: string) =>
  Platform.OS === 'web' ? Promise.resolve(globalThis.localStorage?.getItem(k) ?? null) : SecureStore.getItemAsync(k);
const set = (k: string, v: string) =>
  Platform.OS === 'web' ? Promise.resolve(globalThis.localStorage?.setItem(k, v)) : SecureStore.setItemAsync(k, v);

export const installationId = async (): Promise<string> => {
  const existing = await get(INSTALL);
  if (existing) return existing;
  const id = Crypto.randomUUID();
  await set(INSTALL, id);
  return id;
};

export const token = () => get(TOKEN);
export const userId = () => get(USER);

/** Anonymous account bound to this installation; the server returns the same user on re-register. */
export const ensureSession = async (api: Api): Promise<{ userId: string }> => {
  const [t, u] = await Promise.all([get(TOKEN), get(USER)]);
  if (t && u) return { userId: u };
  const res = await api.register(await installationId(), Platform.OS === 'ios' ? 'ios' : Platform.OS === 'android' ? 'android' : 'web');
  await set(TOKEN, res.token);
  await set(USER, res.userId);
  return { userId: res.userId };
};
