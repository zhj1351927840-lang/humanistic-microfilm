# Contributing to `humanistic-microfilm`

We welcome empirical filmmaking discoveries, counter-examples, new rehearsal fixtures, and improvements to the CLI tools.

## Design Principles

1. **Falsifiable over decorative.** Every added directing rule should come with a concrete counter-example or a test that proves when the rule should *not* be applied.
2. **Progressive disclosure.** Keep `skills/humanistic-microfilm/SKILL.md` concise so agents never bloat their context window on simple edits. Put deep guidance into `references/` and keep `scripts/guide.mjs` sections scannable.
3. **Zero runtime dependencies.** All CLI tools under `skills/humanistic-microfilm/scripts/` must run on stock Node.js 22+ (plus `ffmpeg` / `ffprobe` on `PATH` for media tools) with zero `npm install`.
4. **Honest evidence.** Never claim an automated script proves artistic success, audience retention, or full-speed visual/audio sign-off.
5. **Privacy & vendor neutrality.** Do not commit API keys, private project assets, unconsented personal identifiers, or hardcoded single-vendor rules to `references/lessons.jsonl`.

## Local Verification

Run from the repository root and `skills/humanistic-microfilm/`:

```bash
node install.mjs --list
node install.mjs --target all-cn --dry-run

cd skills/humanistic-microfilm
node --test tests/*.test.mjs
node scripts/guide.mjs --list
node scripts/lessons.mjs list
node scripts/stage.mjs assets/stage.json --between 9 --json
node scripts/stage.mjs assets/panel.json --json
node scripts/cues.mjs assets/cues.json --stress --json
node scripts/coverage.mjs assets/coverage.json --json
node scripts/windows.mjs assets/windows.json --json
```

## Submitting a Production Lesson

When contributing a verified production lesson to `references/lessons.jsonl`, use the built-in CLI so schema, optimistic versioning, and sanitization checks run automatically:

```bash
cd skills/humanistic-microfilm
node scripts/lessons.mjs list
```

Then submit a single-line JSON entry via `node scripts/lessons.mjs save` with concrete frame/timestamp evidence and explicit `例外` (when *not* to apply the lesson).
