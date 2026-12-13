# EDUCOM

School management for Ugandan schools first. One repository, four folders:

| Folder | What it is | Built with |
|---|---|---|
| [`brain/`](brain) | Shared code every app uses: the API contract (`.proto`) and its generated client, form schemas, theme colours, sign-in settings | TypeScript, Zod, ConnectRPC |
| [`web/`](web) | The EDUCOM web app and API, live at https://educom.alfinega.com | Next.js, PostgreSQL, Drizzle, Better Auth, Babylon.js |
| [`mobile/`](mobile) | Android and iPhone app. Signs in to the live site with Better Auth | React Native, Expo |
| [`desktop/`](desktop) | Windows, macOS and Linux app: a native window around the web app | Tauri (Rust) |

npm workspaces tie the folders together and Turborepo runs tasks across them.

```bash
npm install            # once, at the root, for all four
npm run dev            # web on http://localhost:3000 (needs web/.env.local, see web/README.md)
npm run mobile         # Expo dev server; open with Expo Go or a dev build
npm run desktop        # Tauri window (needs Rust and the Tauri system packages)
npm run build:web      # what Vercel runs
npm run typecheck && npm test && npm run lint
npm run gen:api        # after editing brain/proto
```

## Deploying

- **Web:** Vercel project `alffy-educom`, Root Directory `web`. Every push to `alffy` goes live; other branches get preview links.
- **Installers (desktop + Android):** the "Release apps" GitHub Action (`.github/workflows/release-apps.yml`) builds Windows `.exe`/`.msi`, Mac `.dmg` (Apple silicon + Intel), Linux `.AppImage`/`.deb`/`.rpm` and an Android `.apk`, and publishes them on a release tagged `apps-v<version>`. Run it from the Actions tab, or push a tag. Bump `version` in `desktop/src-tauri/tauri.conf.json` (and `mobile/app.json`) first. The site's `/download` page always shows the newest release.
- Builds are not code-signed yet, so Windows SmartScreen and Mac Gatekeeper warn on first open. The Android APK is signed with a throwaway key, so it can't later be updated in place by a Play Store build.
- The API address of the mobile app is `extra.apiUrl` in `mobile/app.json`. Local desktop builds: `npm run build -w @educom/desktop`.

## How the pieces fit

- `brain` is plain TypeScript source; the web compiles it through `transpilePackages`, Metro compiles it for mobile.
- The web's Better Auth server trusts the mobile app's `educom://` scheme (and `exp://` for Expo Go) through the `@better-auth/expo` plugin. Mobile keeps its session in the phone's secure storage.
- Desktop loads the live site, so it is always current. Links that leave EDUCOM open in the normal browser, and an offline screen shows when the site can't be reached. The site gets no native permissions.
- The web uses React 19.3.1 and the Expo SDK uses 19.3.0, so `mobile/metro.config.js` makes the mobile bundle use its own copy.
