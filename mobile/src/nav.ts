export type Tab = "home" | "attendance" | "timetable" | "news" | "more";

/** How screens move around: switch tabs, or open a website page inside the app (online only). */
export type Nav = { tab(t: Tab): void; web(path: string, title: string): void; twoStep(): void; notifications(): void };
