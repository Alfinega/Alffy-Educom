/**
 * Maintenance mode. Set MAINTENANCE_MODE=1 in Vercel and redeploy: every page shows the maintenance screen
 * and the API answers 503 (next.config.ts rewrites). Optional MAINTENANCE_MESSAGE says what's happening and
 * MAINTENANCE_UNTIL when it should end (free text, e.g. "about 10:30 EAT"). Remove the variable and redeploy to end it.
 * Installers, app updates and /api/version keep working, so the apps can still fetch a fix.
 */
export const maintenanceOn = () => process.env.MAINTENANCE_MODE === "1" || process.env.MAINTENANCE_MODE === "true";
export const maintenanceMessage = () => process.env.MAINTENANCE_MESSAGE?.slice(0, 300) || null;
export const maintenanceUntil = () => process.env.MAINTENANCE_UNTIL?.slice(0, 80) || null;
