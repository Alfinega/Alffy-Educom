/** Android shows EDUCOM pages in its own WebView screen (screens/Web.tsx), so these do nothing there. */
export type Rect = { x: number; y: number; width: number; height: number };
export const pageViewAvailable = () => false;
export async function showPage(_url: string, _r: Rect): Promise<boolean> { return false; }
export async function placePage(_r: Rect): Promise<void> {}
export async function hidePage(): Promise<void> {}
