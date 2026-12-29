"use server";
// SCRATCH BRANCH ONLY, never merged: no database, so the screens can be looked at without signing in.
import { noteText, type Note } from "@/lib/office/notes";
export async function openWorkspace(v: { kind: string; title: string; content: unknown; from: string; notes: Note[] }): Promise<{ id?: string; error?: string; notes?: string[] }> { return { id: "x", notes: [`(${v.kind}, ${v.title}, ${JSON.stringify(v.content).length} characters)`, ...v.notes.map((n) => noteText(n))] }; }
export async function saveWorkspace(id: string, title: string, content: unknown, baseVersion: number): Promise<{ ok?: string; error?: string; version?: number }> { return { ok: `Saved ${title} ${JSON.stringify(content).length}`, version: baseVersion + 1 }; }
type S = Record<string, never>;
export async function newFile(): Promise<S> { return {}; } export async function shareWorkspace(): Promise<S> { return {}; } export async function unshareWorkspace(): Promise<S> { return {}; } export async function restoreWorkspaceVersion(): Promise<S> { return {}; } export async function binWorkspace(): Promise<S> { return {}; }
