import data from "./vocab.json";
import type { VocabEntry, VocabTopic } from "./types";

type FileShape = { topics: VocabTopic[]; entries: VocabEntry[] };
const file = data as FileShape;

export const MIXED_TOPIC_ID = "all";
export const MIXED_TOPIC: VocabTopic = { id: MIXED_TOPIC_ID, title: "Alle Themen gemischt", order: 0 };

const contentTopics: VocabTopic[] = file.topics.slice().sort((a, b) => a.order - b.order);

/** Includes the virtual mixed topic so route titles resolve without extra App.tsx logic. */
export const VOCAB_TOPICS: VocabTopic[] = [MIXED_TOPIC, ...contentTopics];

/** Real subject topics only (no mixed card). */
export const VOCAB_CONTENT_TOPICS: VocabTopic[] = contentTopics;

export const VOCAB: VocabEntry[] = file.entries;

export function vocabInTopic(topicId: string): VocabEntry[] {
  if (topicId === MIXED_TOPIC_ID) return VOCAB.slice();
  return VOCAB.filter((v) => v.topic === topicId);
}

export function vocabById(id: string): VocabEntry | undefined {
  return VOCAB.find((v) => v.id === id);
}

export function vocabTopicTitle(id: string): string {
  return (VOCAB_TOPICS.find((x) => x.id === id) || { title: id }).title;
}

export const VOCAB_SOURCES =
  "Eigene Auswahl gebräuchlicher Seefunk- und SMCP-Wendungen mit deutschen Entsprechungen, angelehnt an IMO Standard Marine Communication Phrases, GMDSS-Bezeichnungen und die Betriebsverfahren der ITU-VO Funk. Keine Übernahme fremder Vokabellisten.";
