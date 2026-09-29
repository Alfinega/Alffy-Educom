export function PageHero({
  eyebrow,
  title,
  lede,
}: {
  eyebrow: string;
  title: string;
  lede: string;
}) {
  return (
    <section className="mx-auto max-w-6xl px-6 pt-20 pb-12 sm:pt-24">
      <p className="mb-4 inline-block rounded-full border border-indigo-200 bg-indigo-50 px-4 py-1 text-xs font-semibold tracking-wide text-indigo-700 uppercase dark:border-indigo-900 dark:bg-indigo-950 dark:text-indigo-300">
        {eyebrow}
      </p>
      <h1 className="max-w-3xl text-4xl font-bold tracking-tight text-zinc-900 sm:text-5xl dark:text-zinc-50">
        {title}
      </h1>
      <p className="mt-5 max-w-2xl text-lg leading-8 text-zinc-600 dark:text-zinc-400">
        {lede}
      </p>
    </section>
  );
}
