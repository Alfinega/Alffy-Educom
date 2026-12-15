import type { Metadata } from "next";
import Link from "next/link";
import { formatSize, latestRelease, type Platform } from "@/lib/downloads";

export const metadata: Metadata = { title: "Download", description: "EDUCOM apps for Windows, Mac, Linux, Android and iPhone. The same account as the website." };

const PLATFORMS: { id: Platform; name: string; note: string; help: string }[] = [
  { id: "windows", name: "Windows", note: "Windows 10 and 11", help: "If Windows says it protected your PC, click More info, then Run anyway." },
  { id: "mac", name: "Mac", note: "macOS 11 or newer", help: "The first time, right-click EDUCOM in Applications, choose Open, then Open again." },
  { id: "linux", name: "Linux", note: "64-bit", help: "Make the AppImage executable (chmod +x), then run it. It has everything built in, so it works on any computer without internet. The .deb and .rpm use the web components most Linux desktops already have." },
  { id: "android", name: "Android", note: "Android 11 or newer", help: "Open the file on your phone and allow installs from your browser when asked." },
  { id: "ios", name: "iPhone (unsigned)", note: "iOS 16.4 or newer", help: "This file isn't signed yet, so an iPhone won't install it straight from the browser. Sign and install it from a computer, for example with Sideloadly or AltStore." },
];

export default async function DownloadPage() {
  const release = await latestRelease();
  return (
    <div className="mx-auto max-w-6xl px-5 pt-16">
      <h1 className="display max-w-3xl text-[2.6rem] font-extrabold leading-[1.05] sm:text-5xl">EDUCOM on your computer and phone</h1>
      <p className="s-muted mt-5 max-w-2xl text-lg leading-8">
        Sign in with the same account you use on the website. The apps keep working without internet: registers, timetables and news are saved on the device, and your changes sync as soon as you are back online. They update themselves, too. Every installer works without internet: everything it needs is inside the file.
        {release && <> Version {release.version}, released {new Date(release.publishedAt).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" })}.</>}
      </p>

      {release && release.downloads.length > 0 ? (
        <div className="mt-12 grid gap-6 sm:grid-cols-2">
          {PLATFORMS.map((p) => {
            const files = release.downloads.filter((d) => d.platform === p.id);
            const versionOf = (name: string) => name.match(/\d+\.\d+\.\d+/)?.[0] ?? release.version;
            return (
              <section key={p.id} className="rounded-3xl border border-[var(--s-line)] p-6 sm:p-8">
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <h2 className="display text-2xl font-bold">{p.name}</h2>
                  {files.length > 0 && <span className="rounded-full border border-[var(--s-line)] px-3 py-0.5 text-sm font-semibold">Version {versionOf(files[0].name)}</span>}
                </div>
                <p className="s-muted mt-1">{p.note}</p>
                {files.length === 0 ? <p className="s-muted mt-6">Coming soon.</p> : (
                  <ul className="mt-6 space-y-3">
                    {files.map((f) => (
                      <li key={f.name}>
                        <a href={f.href} download className={f.primary ? "s-btn" : "font-semibold text-[var(--s-link)] hover:underline"}>
                          {f.primary ? `Download for ${p.name}` : f.label}
                        </a>
                        <span className="s-muted ml-3 text-sm">{f.primary ? `${f.label}, ` : ""}v{versionOf(f.name)}, {formatSize(f.size)}</span>
                      </li>
                    ))}
                  </ul>
                )}
                {files.length > 0 && <p className="s-muted mt-5 text-sm leading-6">{p.help}</p>}
              </section>
            );
          })}
        </div>
      ) : (
        <p className="mt-12 rounded-3xl border border-[var(--s-line)] p-6 sm:p-8">
          The installers are on their way and will appear here shortly. Until then, use EDUCOM in your browser at <Link href="/login" className="font-semibold text-[var(--s-link)] hover:underline">educom.alfinega.com</Link>.
        </p>
      )}

      <section className="mt-16 max-w-3xl">
        <h2 className="display text-2xl font-bold">Why the warning when I install?</h2>
        <p className="s-muted mt-3 leading-7">
          Windows, Mac and Android warn about apps that aren&apos;t signed with a paid developer certificate yet. These files come straight from EDUCOM; signed versions and the app stores come next.
        </p>
      </section>
    </div>
  );
}
