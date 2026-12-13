import { Platform } from "react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";
import * as SecureStore from "expo-secure-store";

/*
 * Two kinds of storage on the device:
 *  - secret: the sign-in session. Android keeps it in the encrypted keystore; desktop in the app's own storage.
 *  - data: the offline copy of school data and the queue of changes waiting to sync.
 */
const SESSION_KEY = "educom.session";

export const secret = {
  async get(): Promise<string | null> {
    if (Platform.OS === "web") return globalThis.localStorage?.getItem(SESSION_KEY) ?? null;
    return SecureStore.getItemAsync(SESSION_KEY);
  },
  async set(v: string | null) {
    if (Platform.OS === "web") {
      if (v) globalThis.localStorage?.setItem(SESSION_KEY, v);
      else globalThis.localStorage?.removeItem(SESSION_KEY);
      return;
    }
    if (v) await SecureStore.setItemAsync(SESSION_KEY, v);
    else await SecureStore.deleteItemAsync(SESSION_KEY);
  },
};

export const data = {
  async get<T>(key: string): Promise<T | null> {
    const raw = await AsyncStorage.getItem(`educom.${key}`);
    if (!raw) return null;
    try { return JSON.parse(raw) as T; } catch { return null; }
  },
  async set(key: string, v: unknown) {
    if (v == null) await AsyncStorage.removeItem(`educom.${key}`);
    else await AsyncStorage.setItem(`educom.${key}`, JSON.stringify(v));
  },
};
