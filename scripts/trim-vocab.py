#!/usr/bin/env python3
"""Keep only SRC vocab that occurs in the app's radio-message sources.

Sources (English radio-message content, not third-party lists):
  - ORDER_DRILLS_SRC (Spruchbau)
  - SRC lesson example messages (via the Funkspruch builder templates)
  - SRC Hördiktate and DE→EN model texts
  - English terms in the official SRC catalogue
plus a short whitelist of essential procedure words, numbers and
the spelling alphabet.

Run after learn-content.py (or standalone). Overwrites src/learn/vocab.json.
"""
from __future__ import annotations

import json
import re
import sys
from collections import Counter
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
APP = ROOT / "src" / "App.tsx"
DICT = ROOT / "src" / "learn" / "dictations.json"
VOCAB_JSON = ROOT / "src" / "learn" / "vocab.json"
AUDIO = ROOT / "public" / "media" / "vocab" / "v1"

STOP = set("a an the of to and or on in at for with from by is are was were be this that i we you our my your".split())

# Essential procedure / spelling / numbers, even if a wording variant is slightly different.
# False friends: content words co-occur in a message but not as this term.
DENYLIST = {
    "person in the water",  # "taking water" + "persons on board"
    "routine call",         # "call sign" + "routine message"
}

WHITELIST = {
    "mayday", "mayday relay", "pan pan", "securite", "seelonce mayday", "seelonce feenee",
    "prudence", "silence mayday", "silence fini", "this is", "over", "out", "roger", "wilco",
    "say again", "correction", "i spell", "stand by", "all stations", "nothing heard",
    "how do you read", "acknowledge", "affirmative", "negative", "distress", "urgency",
    "safety", "position", "utc", "mmsi", "call sign", "channel", "persons on board", "abandon ship",
    "person overboard", "man overboard", "assistance", "immediate assistance", "require",
    "received", "cancel", "figures", "decimal", "i say again", "over and out",
    "zero", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine",
    "degrees", "minutes", "north", "south", "east", "west", "nautical mile", "knots",
    "hours", "metre",
    "alpha", "bravo", "charlie", "delta", "echo", "foxtrot", "golf", "hotel", "india",
    "juliett", "kilo", "lima", "mike", "november", "oscar", "papa", "quebec", "romeo",
    "sierra", "tango", "uniform", "victor", "whiskey", "x-ray", "yankee", "zulu",
}

# Merge leftover topics with fewer than this many entries into a parent topic.
MIN_TOPIC = 5
MERGE_INTO = {
    "colours": "ships",
    "cargo": "distress",
    "sar": "distress",
    "damage": "distress",
    "directions": "procedure",
    "nav": "procedure",
}

VESSEL_TYPES = (
    r"(?:sailing yacht|motor yacht|motor vessel|motor cruiser|"
    r"fishing vessel|cargo vessel|yacht)"
)

NAME_TRIPLE = re.compile(
    r"\b(" + VESSEL_TYPES + r")\s+([A-Z][A-Za-z]+(?:\s+[A-Z][A-Za-z]+){0,2})"
    r"(?:,\s+\2){0,2}\b",
    re.I,
)
BARE_TRIPLE = re.compile(
    r"\b([A-Z][A-Za-z]+(?:\s+[A-Z][A-Za-z]+)?),\s+\1,\s+\1\b"
)
FROM_VESSEL = re.compile(
    r"\bfrom\s+(?:" + VESSEL_TYPES + r")\s+([A-Z][A-Za-z]+(?:\s+[A-Z][A-Za-z]+){0,2})\b",
    re.I,
)


def norm(s: str) -> str:
    s = s.replace("’", "'").replace("é", "e").replace("É", "E").replace("ê", "e")
    s = s.replace("SÉCURITÉ", "SECURITE").replace("sécurité", "securite")
    s = s.lower()
    s = re.sub(r"[^a-z0-9+]+", " ", s)
    return re.sub(r"\s+", " ", s).strip()


def words(s: str) -> list[str]:
    return [w for w in norm(s).split() if w]


def mask_vessel_names(text: str) -> str:
    # Keep the vessel *type* (sailing yacht, cargo vessel, …); drop only the name.
    def keep_type(m: re.Match[str]) -> str:
        return " " + m.group(1) + " "
    text = NAME_TRIPLE.sub(keep_type, text)
    text = FROM_VESSEL.sub(" VESSEL ", text)
    text = BARE_TRIPLE.sub(" VESSEL ", text)
    return text


def extract_chunks() -> list[str]:
    app = APP.read_text(encoding="utf-8")
    dics = json.loads(DICT.read_text(encoding="utf-8"))
    chunks: list[str] = []

    for d in dics:
        if d.get("cert") != "SRC":
            continue
        if d.get("en"):
            chunks.append(mask_vessel_names(d["en"]))

    m = re.search(
        r"const ORDER_DRILLS_SRC: OrderDrill\[] = \[(.*?)\];\s*const ORDER_DRILLS_UBI",
        app,
        re.S,
    )
    if not m:
        raise SystemExit("ORDER_DRILLS_SRC not found")
    drills = m.group(1)
    for lab, hint, ex, *_rest in re.findall(
        r'b\("((?:\\.|[^"\\])*)",\s*"((?:\\.|[^"\\])*)",\s*"((?:\\.|[^"\\])*)"(?:,\s*"((?:\\.|[^"\\])*)")?\)',
        drills,
    ):
        chunks.append(lab)
        chunks.append(ex)
        chunks.extend(re.findall(r"\b[A-Z][A-Z0-9 \-/]{1,}[A-Z0-9]\b", hint))
    for key in ("title", "note", "dsc", "short"):
        for s in re.findall(rf'{key}: "((?:\\.|[^"\\])*)"', drills):
            chunks.extend(re.findall(r"\b[A-Z][A-Z0-9 \-/]{1,}[A-Z0-9]\b", s))
            # English labels already in b(); German titles skipped aside from caps

    i = app.find('{ value: "sy", label: "Segelyacht"')
    j = app.find("function HoldSpruch")
    if i < 0 or j < 0:
        raise SystemExit("Funkspruch builder block not found")
    block = app[i:j]
    for en in re.findall(r'\ben: "((?:\\.|[^"\\])*)"', block):
        if en.strip():
            chunks.append(en)
    for arr in re.findall(r"en: clean\(\[([^\]]+)\]\)", block):
        parts = re.findall(r'"((?:\\.|[^"\\])*)"', arr)
        chunks.append(" ".join(parts))

    lm = re.search(
        r"const SRC_LESSONS: Lesson\[] = \[(.*?)\];\s*\n\s*const UBI_LESSONS",
        app,
        re.S,
    )
    if not lm:
        raise SystemExit("SRC_LESSONS not found")
    chunks.extend(re.findall(r"\b[A-Z][A-Z0-9 \-]{1,}[A-Z0-9]\b", lm.group(1)))

    sm = re.search(r"const S: Row\[] = \[(.*?)\];\s*\nconst U:", app, re.S)
    if not sm:
        raise SystemExit("SRC catalogue S not found")
    s = sm.group(1)
    chunks.extend(re.findall(r"\b[A-Z][A-Z0-9 \-]{1,}[A-Z0-9]\b", s))
    for par in re.findall(r"\(([A-Za-z][A-Za-z0-9 ,/\-]{4,})\)", s):
        if re.search(
            r"\b(and|the|of|for|in|or|System|Call|Alert|Position|Radio|Search|Rescue|Distress|Safety)\b",
            par,
        ):
            chunks.append(par)
    return chunks


def build_ngrams(chunks: list[str]) -> tuple[set[str], list[list[str]]]:
    ngrams: set[str] = set()
    token_lists: list[list[str]] = []
    for c in chunks:
        ws = words(c)
        token_lists.append(ws)
        for n in range(1, 7):
            for i in range(len(ws) - n + 1):
                ngrams.add(" ".join(ws[i : i + n]))
    ngrams.update(WHITELIST)
    return ngrams, token_lists


def inflections(word: str) -> set[str]:
    out = {word}
    if word.endswith("y") and len(word) > 2:
        out.add(word[:-1] + "ies")
    if word.endswith("e"):
        out.add(word + "d")
        out.add(word + "s")
        out.add(word[:-1] + "ing")
    else:
        out.add(word + "ed")
        out.add(word + "ing")
        out.add(word + "s")
        if word.endswith("s") or word.endswith("x") or word.endswith("ch"):
            out.add(word + "es")
    # recover recovered, sight sighted already via +ed
    return out


def entry_forms(en: str) -> set[str]:
    n = norm(en)
    forms = {n, n.replace("-", " ")}
    ws = words(en)
    if not ws:
        return forms
    # Inflect only one-word headwords ("sinking"), never "to port" via "port".
    if len(ws) == 1:
        forms |= inflections(ws[0])
    return {f for f in forms if f}


def nearby(content: list[str], token_lists: list[list[str]], window: int = 8) -> bool:
    """True if every content word (or an inflection) occurs inside one short window."""
    if not content:
        return False
    forms = [set(inflections(w)) | {w} for w in content]
    for ws in token_lists:
        hits: list[int] = []
        ok = True
        for group in forms:
            pos = [i for i, tok in enumerate(ws) if tok in group]
            if not pos:
                ok = False
                break
            hits.append(pos[len(pos)//2] if False else min(pos))
        if not ok:
            continue
        if max(hits) - min(hits) + 1 <= window:
            return True
    return False


def keep_reason(en: str, ngrams: set[str], token_lists: list[list[str]]) -> str | None:
    n = norm(en)
    if n in DENYLIST or n.replace("-", " ") in DENYLIST:
        return None
    if n in WHITELIST or n.replace("-", " ") in WHITELIST:
        return "whitelist"
    for form in entry_forms(en):
        if form in ngrams:
            return "source"
    content = [w for w in words(en) if w not in STOP]
    allw = words(en)
    # multi-word: a consecutive bigram occurs and all content words appear
    for i in range(len(allw) - 1):
        if " ".join(allw[i : i + 2]) in ngrams:
            if all(w in ngrams or any(f in ngrams for f in inflections(w)) for w in content):
                return "phrase-parts"
    if len(content) >= 2 and nearby(content, token_lists):
        return "nearby"
    # distinctive single content word in a longer phrase ("in the vicinity of")
    if len(allw) >= 2 and len(content) == 1 and len(content[0]) >= 6 and content[0] in ngrams:
        return "head-in-phrase"
    return None


def merge_topics(topics: list[dict], entries: list[dict]) -> tuple[list[dict], list[dict], list[str]]:
    counts = Counter(e["topic"] for e in entries)
    notes: list[str] = []
    remap: dict[str, str] = {}
    for tid, n in list(counts.items()):
        if n == 0:
            remap[tid] = ""
        elif n < MIN_TOPIC and tid in MERGE_INTO:
            dest = MERGE_INTO[tid]
            remap[tid] = dest
            notes.append(f"merged topic {tid} ({n} entries) into {dest}")
    for e in entries:
        if e["topic"] in remap and remap[e["topic"]]:
            e = e  # in-place below
    new_entries = []
    for e in entries:
        dest = remap.get(e["topic"])
        rec = dict(e)
        if dest:
            rec["topic"] = dest
        new_entries.append(rec)
    remaining = {e["topic"] for e in new_entries}
    # drop empty topics; keep order of remaining
    new_topics = []
    order = 1
    for t in topics:
        tid = t["id"]
        if tid in remaining and tid not in remap:
            rec = dict(t)
            rec["order"] = order
            new_topics.append(rec)
            order += 1
        elif tid in remaining and remap.get(tid) == "":
            pass
    # dest topics already in list
    # If a dest wasn't originally present, skip (all dests exist)
    # Re-number all remaining including dests that stayed
    # After dropping merged source topics, dests remain with old order; re-pack
    kept_ids = {e["topic"] for e in new_entries}
    final_topics = []
    order = 1
    for t in topics:
        if t["id"] in kept_ids and t["id"] not in remap:
            rec = dict(t)
            rec["order"] = order
            final_topics.append(rec)
            order += 1
    return final_topics, new_entries, notes


def main() -> int:
    chunks = extract_chunks()
    ngrams, token_lists = build_ngrams(chunks)
    data = json.loads(VOCAB_JSON.read_text(encoding="utf-8"))
    topics = data["topics"]
    entries = data["entries"]
    kept: list[dict] = []
    removed: list[dict] = []
    reasons: Counter[str] = Counter()
    for e in entries:
        r = keep_reason(e["en"], ngrams, token_lists)
        if r:
            kept.append(dict(e))
            reasons[r] += 1
        else:
            removed.append(e)

    for e in kept:
        if norm(e["en"]) == "channel" and "Fahrwasser" in e.get("de", ""):
            e["de"] = "Kanal"
            e["hint"] = "Arbeits- oder Anrufkanal, z. B. channel sixteen"

    topics, kept, merge_notes = merge_topics(topics, kept)

    out = {"topics": topics, "entries": kept}
    VOCAB_JSON.write_text(json.dumps(out, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")

    # delete unused audio
    keep_ids = {e["id"] for e in kept}
    deleted_audio = 0
    if AUDIO.is_dir():
        for p in AUDIO.glob("*.mp3"):
            if p.stem not in keep_ids:
                p.unlink()
                deleted_audio += 1

    print(f"source chunks: {len(chunks)}")
    print(f"kept: {len(kept)}  removed: {len(removed)}  of {len(entries)}")
    print(f"reasons: {dict(reasons)}")
    print(f"topics now: {len(topics)}")
    for t in topics:
        n = sum(1 for e in kept if e["topic"] == t["id"])
        print(f"  {t['id']}: {n}  {t['title']}")
    for n in merge_notes:
        print(n)
    print(f"deleted audio clips: {deleted_audio}")
    print("sample of removed words:")
    for e in removed[:40]:
        print(f"  - {e['en']} ({e['de']})")
    if len(removed) > 40:
        print(f"  … and {len(removed) - 40} more")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
