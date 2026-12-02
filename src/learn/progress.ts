import type { DictProgress, Star, VocabProgress } from "./types";

export const DICT_STORE = "funkschein-trainer-dict-v1";
export const VOCAB_STORE = "funkschein-trainer-vocab-v1";
export const VOCAB_SET = "funkschein-trainer-vocab-settings-v1";

function read<T>(key: string): Record<string, T> {
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return {};
    const d = JSON.parse(raw);
    return d && typeof d === "object" ? d as Record<string, T> : {};
  } catch (_e) {
    return {};
  }
}

function write<T>(key: string, val: Record<string, T>): void {
  try {
    window.localStorage.setItem(key, JSON.stringify(val));
  } catch (_e) {
    /* quota / private mode */
  }
}

export function loadDictProg(): Record<string, DictProgress> {
  return read<DictProgress>(DICT_STORE);
}

export function saveDictProg(all: Record<string, DictProgress>): void {
  write(DICT_STORE, all);
}

export function patchDict(id: string, patch: Partial<DictProgress>): Record<string, DictProgress> {
  const all = loadDictProg();
  all[id] = { ...(all[id] || {}), ...patch };
  saveDictProg(all);
  return all;
}

export function loadVocabProg(): Record<string, VocabProgress> {
  return read<VocabProgress>(VOCAB_STORE);
}

/** Drop progress for entries that are no longer in the published list. */
export function pruneVocabProg(validIds: readonly string[]): Record<string, VocabProgress> {
  const all = loadVocabProg();
  const ok = new Set(validIds);
  let changed = false;
  for (const id of Object.keys(all)) {
    if (!ok.has(id)) {
      delete all[id];
      changed = true;
    }
  }
  if (changed) saveVocabProg(all);
  return all;
}

export function saveVocabProg(all: Record<string, VocabProgress>): void {
  write(VOCAB_STORE, all);
}

export function patchVocab(id: string, patch: Partial<VocabProgress>): Record<string, VocabProgress> {
  const all = loadVocabProg();
  all[id] = { ...(all[id] || {}), ...patch };
  saveVocabProg(all);
  return all;
}

/** Leitner-style intervals: 4 h, 1 d, 3 d, 7 d, 14 d, 30 d. */
const INTERVALS_MS = [0, 4 * 3600e3, 24 * 3600e3, 3 * 24 * 3600e3, 7 * 24 * 3600e3, 14 * 24 * 3600e3, 30 * 24 * 3600e3];

export function recordVocabAnswer(id: string, correct: boolean): Record<string, VocabProgress> {
  const all = loadVocabProg();
  const cur = all[id] || {};
  const seen = (cur.seen || 0) + 1;
  const ok = (cur.ok || 0) + (correct ? 1 : 0);
  const bad = (cur.bad || 0) + (correct ? 0 : 1);
  const weak = bad >= ok && seen >= 1;
  let stars: Star | undefined = cur.stars;
  if (correct && (stars === undefined || stars === 1)) stars = 3;
  if (correct && ok >= 3 && bad === 0) stars = 5;
  if (!correct) stars = 1;
  const now = Date.now();
  let box = cur.box || 0;
  if (correct) box = Math.min(INTERVALS_MS.length - 1, box + 1);
  else box = 0;
  const due = now + (INTERVALS_MS[box] || 0);
  all[id] = { ...cur, seen, ok, bad, weak, stars, box, due, last: now };
  saveVocabProg(all);
  return all;
}

export type VocabLength = "10" | "20" | "40" | "all";
export type VocabDir = "en-de" | "de-en" | "mix";
export type VocabAnswer = "mc" | "type";

export type VocabSettings = {
  length: VocabLength;
  dir: VocabDir;
  answer: VocabAnswer;
  listen: boolean;
  dueFirst: boolean;
  onlyDue: boolean;
  repeatWrong: boolean;
};

export const DEFAULT_VOCAB_SETTINGS: VocabSettings = {
  length: "20",
  dir: "en-de",
  answer: "mc",
  listen: false,
  dueFirst: true,
  onlyDue: false,
  repeatWrong: true,
};

export function loadVocabSettings(): VocabSettings {
  try {
    const raw = window.localStorage.getItem(VOCAB_SET);
    if (!raw) return { ...DEFAULT_VOCAB_SETTINGS };
    const d = JSON.parse(raw);
    if (!d || typeof d !== "object") return { ...DEFAULT_VOCAB_SETTINGS };
    return { ...DEFAULT_VOCAB_SETTINGS, ...d };
  } catch (_e) {
    return { ...DEFAULT_VOCAB_SETTINGS };
  }
}

export function saveVocabSettings(s: VocabSettings): void {
  try {
    window.localStorage.setItem(VOCAB_SET, JSON.stringify(s));
  } catch (_e) {
    /* quota / private mode */
  }
}

export type DueStats = { due: number; weak: number; unseen: number; seen: number; total: number };

export function isUnseen(p: VocabProgress | undefined): boolean {
  return !p || !p.seen;
}

export function isDue(p: VocabProgress | undefined, now = Date.now()): boolean {
  if (!p || !p.seen) return true;
  if (p.weak || p.stars === 1) return true;
  return p.due == null || p.due <= now;
}

export function vocabDueStats(ids: string[], now = Date.now()): DueStats {
  const all = loadVocabProg();
  let due = 0;
  let weak = 0;
  let unseen = 0;
  let seen = 0;
  for (const id of ids) {
    const p = all[id];
    if (isUnseen(p)) {
      unseen++;
      continue;
    }
    seen++;
    if (p.weak || p.stars === 1) weak++;
    if (p.due == null || p.due <= now || p.weak || p.stars === 1) due++;
  }
  return { due, weak, unseen, seen, total: ids.length };
}

export const STARS: Star[] = [1, 3, 5];

export function starLabel(s: Star | undefined): string {
  if (s === 5) return "sicher";
  if (s === 3) return "geht so";
  if (s === 1) return "noch unsicher";
  return "ohne Bewertung";
}
