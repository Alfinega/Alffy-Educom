import { createAuthClient } from "better-auth/react";
import { expoClient } from "@better-auth/expo/client";
import { twoFactorClient } from "better-auth/client/plugins";
import * as SecureStore from "expo-secure-store";
import Constants from "expo-constants";
import { AUTH_COOKIE_PREFIX, MOBILE_SCHEME } from "@educom/brain/auth";
import { DEFAULT_BASE_URL } from "@educom/brain/client";

/** The EDUCOM server this app talks to. Change `extra.apiUrl` in app.json to point at a preview or local server. */
export const API_URL: string = (Constants.expoConfig?.extra?.apiUrl as string | undefined) ?? DEFAULT_BASE_URL;

/** Better Auth against the same server as the web. The session cookie is kept in the device's secure store. */
export const authClient = createAuthClient({
  baseURL: API_URL,
  plugins: [
    expoClient({
      scheme: MOBILE_SCHEME,
      storagePrefix: "educom",
      cookiePrefix: AUTH_COOKIE_PREFIX,
      storage: SecureStore,
    }),
    // Two-step sign-in with an authenticator app, same as the web.
    twoFactorClient(),
  ],
});
