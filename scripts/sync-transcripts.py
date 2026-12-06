#!/usr/bin/env python3
"""
Regenerate src/lib/voice-guide-transcripts.ts from the GUIDES dict in
scripts/generate_voice_guides.py (decision #21).

The transcripts module must carry the EXACT narration text that was rendered
into public/audio/guides/<clip>.mp3 — so it is ast-parsed out of the
generator source (byte-exact, implicit string concatenation already merged
by the parser), never hand-copied. The TS module is written wholesale.

Safety: parses the .py file with ast only — the generator is never imported
or executed (it hard-depends on edge-tts and would sys.exit without it).

Run:  python3 scripts/sync-transcripts.py
Then: bun run test (voice-guide-transcripts.test.ts pins the three layers
      together: MP3 files <-> clip ids <-> transcripts <-> generator source).
"""
import ast
import io
import json
import os
import sys

ROOT = os.path.join(os.path.dirname(__file__), "..")
GEN_PATH = os.path.join(ROOT, "scripts", "generate_voice_guides.py")
OUT_PATH = os.path.join(ROOT, "src", "lib", "voice-guide-transcripts.ts")

HEADER = """/**
 * Persian transcript for every voice-guide clip (decision #21): the exact
 * narration text that scripts/generate_voice_guides.py rendered into
 * public/audio/guides/<clip>.mp3. Shown as a caption while the guide plays
 * so the guide stays usable when audio cannot be heard (noise, muted
 * devices, deaf or hard-of-hearing users).
 *
 * GENERATED from the generator's GUIDES dict by scripts/sync-transcripts.py
 * (ast-parsed, byte-exact) — do not hand-edit; regenerate instead.
 * tests/unit/voice-guide-transcripts.test.ts pins the three layers
 * (MP3 files <-> clip ids <-> transcripts <-> generator source) together,
 * so none of them can drift apart silently.
 */
export const VOICE_GUIDE_TRANSCRIPTS = {
"""


def extract_guides() -> dict[str, str]:
    src = io.open(GEN_PATH, encoding="utf-8").read()
    tree = ast.parse(src)
    for node in tree.body:
        if isinstance(node, ast.AnnAssign) and getattr(node.target, "id", None) == "GUIDES":
            value = node.value
            if not isinstance(value, ast.Dict):
                sys.exit("GUIDES is not a dict literal — sync-transcripts.py must be updated")
            guides: dict[str, str] = {}
            for key_node, value_node in zip(value.keys, value.values):
                if not isinstance(key_node, ast.Constant) or not isinstance(key_node.value, str):
                    sys.exit("non-string GUIDES key found")
                texts: list[str] = []
                parts = value_node.elts if isinstance(value_node, ast.Tuple) else [value_node]
                for part in parts:
                    if not isinstance(part, ast.Constant) or not isinstance(part.value, str):
                        sys.exit(f"non-string narration part in clip {key_node.value!r}")
                    texts.append(part.value)
                guides[key_node.value] = "".join(texts)
            return guides
    sys.exit("GUIDES dict not found at module top level")


def ts_str(text: str) -> str:
    # JSON escaping is valid TS string escaping for these texts.
    return json.dumps(text, ensure_ascii=False)


def main() -> None:
    guides = extract_guides()
    if len(guides) < 33:
        sys.exit(f"refusing to write: only {len(guides)} clips parsed (expected >= 33)")
    body = ",\n".join(f'  "{cid}": {ts_str(text)}' for cid, text in guides.items())
    out = HEADER + body + ",\n} as const;\n\nexport type VoiceGuideTranscript = keyof typeof VOICE_GUIDE_TRANSCRIPTS;\n"
    io.open(OUT_PATH, "w", encoding="utf-8").write(out)
    print(f"OK {len(guides)} transcripts -> {os.path.abspath(OUT_PATH)}")


if __name__ == "__main__":
    main()
