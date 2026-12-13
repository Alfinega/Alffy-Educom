import { useEffect, useState } from "react";
import { Platform } from "react-native";
import * as Network from "expo-network";

/** Whether the device has a working connection, updated live. */
export function useOnline(): boolean {
  const [online, setOnline] = useState(true);
  useEffect(() => {
    if (Platform.OS === "web") {
      const update = () => setOnline(globalThis.navigator?.onLine ?? true);
      update();
      globalThis.addEventListener?.("online", update);
      globalThis.addEventListener?.("offline", update);
      return () => {
        globalThis.removeEventListener?.("online", update);
        globalThis.removeEventListener?.("offline", update);
      };
    }
    const read = (s: Network.NetworkState) => setOnline(!!s.isConnected && s.isInternetReachable !== false);
    Network.getNetworkStateAsync().then(read).catch(() => {});
    const sub = Network.addNetworkStateListener(read);
    return () => sub.remove();
  }, []);
  return online;
}
