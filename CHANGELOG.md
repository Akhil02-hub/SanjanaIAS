# Changelog

All notable changes to the SanjanaIAS project will be documented in this file.

## [1.2.0] - 2026-12-29

### Changed — Summaries are now 3 points × 6–9 words (every current affair)
- **New `SI_SUMMARY` module** (in `app.js`, exported for tests, the collector and
  the SEO renderer). `SI_SUMMARY.points(topic)` returns **exactly three points**,
  **each strictly 6–9 words**, for every one of the 400 current-affair topics.
  - Point 1 — *what happened*: a real clause extracted from the headline/body.
    Clause-aware `fit()` never cuts mid-phrase: it splits sentences while
    protecting abbreviations (`U.S.`, `C.P.`, `Dr.`), keeps numeric commas
    ("2,000 MW"), resolves HTML entities (`&#8217;` → ’), skips junk rows
    ("Sr No", `&#8377` fragments), prefers the news-bearing side of a colon
    ("Kopardi rape-murder: …" → "Bombay High Court commutes death penalty…"),
    and rejects dangling verbs ("…tobacco farmers bat").
  - Point 2 — *why it matters*: real `whyItMatters` when present, otherwise the
    classifier's own relevance signals (constitutional/legal, economic, social,
    long-term, exam recurrence, national significance, India impact), then
    category, then GS paper — no invented facts, no filler.
  - Point 3 — *exam takeaway*: GS-paper-aware revision line, category and
    region-specific mains angle, with a generic fallback.
  - Editor override: a curated `summaryPoints: [p1, p2, p3]` array always wins
    (validated; malformed arrays fall back to the generator).
- **Rendered everywhere**: article lede (hero 3-point block, dots accent → gold →
  green), topic cards, list rows, dashboard "Topic of the day", weekly "Topic of
  the week", briefing "in depth", tutor `summary` intent, quiz explanations, the
  compare table and the bot-facing `api/render.js` page. New `.summary-points`
  CSS (light + dark themes, per-surface sizing).
- **Data**: all 400 topics in `data/news.json` now carry their precomputed
  `summaryPoints` (3 × 6–9 words); `scripts/collect-news.js` writes them for new
  items, and Supabase rows accept `summary_points`. Client recomputes lazily if a
  row has none (non-enumerable cache on the topic object).
- **QA**: suite grew from **96 → 111 checks** — every topic yields exactly 3
  points, every point 6–9 words, no duplicates within a topic, curated overrides
  work, malformed overrides fall back, entities/abbreviations never leak, and the
  UI renders 3-point lists on cards, lists and the article lede.
- **Service worker** cache bumped to `sanjana-v2` so returning users pick up the
  new assets.

## [1.1.0] - 2026-12-29

### Added — Flagship features
- **Read aloud (Text-to-Speech)** on every article. Uses the Web Speech API with
  sentence-level highlighting, play/pause/resume, a 0.75×–1.75× speed control, voice
  preference persistence, and clean teardown when navigating away. Browsers without
  `speechSynthesis` hide the control entirely (progressive enhancement).
- **Study streak + activity heatmap** on the Progress page. Consecutive-day streak,
  personal best, and a 26-week GitHub-style contribution grid. Works for signed-out
  users too (stored locally).
- **Command palette (⌘K / Ctrl-K)**: jump to any page, run actions (toggle dark mode,
  eye protection, open the tutor, start a quiz), or search the library — all with full
  keyboard navigation (↑ ↓ Enter Esc).
- **AI tutor upgrades**: grounded retrieval with confidence score, "cached" indicator,
  follow-up suggestion chips, and typewriter streaming of each answer.
- **Quiz gamification**: performance tiers, confetti burst on strong scores, and a
  per-question answer review with correct answers and explanations.

### Added — AI engineering
- **Retrieval engine rewritten** as a real IR pipeline: BM25 ranking (k1=1.5, b=0.75),
  light stemming, stop-word removal, a bidirectional domain concept graph, Levenshtein
  typo tolerance, title-phrase boost, and an LRU query cache. Replaces the previous
  keyword-scoring matcher.
- **Conversation memory** in the tutor: deictic follow-ups ("what are its challenges?")
  resolve against the topic of the previous turn, while explicit new topics still win.
- **Structured tutor output** — `answer()` now returns
  `{ html, intent, topic, topics, confidence, cached, ms, followUps }` instead of raw HTML.
- **Answer caching** with corpus-signature invalidation.

### Fixed — QA audit
- Nonsense/unknown questions no longer return an unrelated top-ranked topic (previously
  a confident-sounding hallucination); the tutor now honestly answers "Not in the
  library yet" with a low confidence score.
- Crash on `new Date(undefined).toISOString()` in Progress "Recent quiz attempts" and
  Library "Last saved" (invalid/missing timestamps) — replaced with `fmtFromMs()`.
- Unguarded `localStorage` access in theme, eye-protection and night-popup code crashed
  in private mode / blocked-storage webviews; all access now goes through `lsGet`/
  `lsSet`/`lsRemove`.
- `decodeURIComponent` in the router threw on malformed URLs; replaced with `safeDecode`.
- NaN quiz scores could corrupt "best score"; `saveQuiz` now sanitises input.
- Long comma-free sentences were not chunked for TTS; chunker now splits on word
  boundaries.
- Guests never recorded reads or active days (Progress was always empty); read/days/
  quiz now persist locally for signed-out users.
- "Start over" in the quiz left the stage visible in some paths; now fully resets.

### Changed
- UI polish: hero gradient + dot texture, tactile stat cards, focus-visible rings,
  smooth page-in transitions, responsive spacing, dashboard streak pill.
- Theme toggle now updates `theme-color` meta and its own aria-label (accessible name).
- Added `npm test` (QA suite) and `npm run check` (syntax + tests), plus a GitHub
  Actions workflow (`.github/workflows/qa.yml`).

### Tests
- `tests/run.js` expanded into an 83-check QA suite covering boot + all 16 routes,
  404 handling, the retrieval engine, tutor grounding/memory/cache/confidence, streak
  maths, heatmap rendering, TTS chunking, the full quiz flow, blocked storage, corrupt
  storage, feed-failure fallback, and XSS escaping.

## [1.0.0] - 2026-11-11
### Added
- Initial production release of SanjanaIAS.
- Free daily UPSC current affairs (World, India, Telangana).
- Sanjana AI Tutor (Library-grounded).
- Prelims & Mains practice modules.
- User accounts, bookmarks, notes, and progress tracking via Supabase.
- AI & Search Engine discoverability (`llms.txt`, `ai.txt`, `robots.txt`).
- Vercel Edge Serverless rendering for Social Media & Bots (`api/render.js`).
- PWA Support with Offline Mode (`manifest.json`, `sw.js`).
