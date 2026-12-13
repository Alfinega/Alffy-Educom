import Constants from "expo-constants";
import { DEFAULT_BASE_URL } from "@educom/brain/client";

/** The EDUCOM server. Change `extra.apiUrl` in app.json to point at a preview or local server. */
export const API_URL: string = (Constants.expoConfig?.extra?.apiUrl as string | undefined) ?? DEFAULT_BASE_URL;

/** The commit this copy of the app was built from (set by the build), used to tell whether an update is newer. */
export const BUILD_COMMIT: string = process.env.EXPO_PUBLIC_COMMIT ?? "dev";

export const APP_VERSION: string = Constants.expoConfig?.version ?? "0.0.0";
