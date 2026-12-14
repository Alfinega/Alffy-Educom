/**
 * System notifications on Android. Showing them needs a native module (and, for when the app is closed, push
 * through Firebase), which a new installer has to bring; until then the app shows its own pop-ups and the bell.
 */
export const osNotifySupported = () => false;
export async function osNotifyPermission(): Promise<"granted" | "denied" | "default" | "unsupported"> { return "unsupported"; }
export async function osNotifyAsk(): Promise<boolean> { return false; }
export async function osNotify(_title: string, _body?: string): Promise<void> {}
