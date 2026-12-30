# SanjanaIAS — UPSC Study Intelligence

A ₹0, source-grounded UPSC current affairs platform. Built as a static frontend with a Supabase backend and automated news collection via GitHub Actions.

## 🚀 Features
- **Automated News:** Collects from 14+ official and news RSS feeds hourly.
- **UPSC Classification:** Auto-tags news to GS Papers and regions (World, India, Telangana).
- **7-Day Auto-Pruning:** Automatically deletes news older than 7 days (curated seeds stay forever).
- **User Accounts:** Username/password signup with security questions for password recovery.
- **Isolated Data:** Bookmarks, notes, and Mains drafts are securely synced per-user via Supabase Row Level Security (RLS).
- **Prep Tools:** Daily Briefing, AI Tutor (grounded in local data), Prelims MCQs, and Mains practice.
- **Read Aloud:** Every article can be spoken aloud (Web Speech API) with sentence highlighting, pause/resume and speed control — a genuine accessibility win.
- **Study Streak & Heatmap:** Consecutive-day streak, personal best, and a 26-week activity grid on the Progress page (works logged out too).
- **Command Palette (⌘K):** Jump to any page, run actions, or search the library with full keyboard navigation.
- **Retrieval Engine:** BM25 ranking with concept expansion, typo tolerance and an LRU query cache — the AI tutor is grounded, cites sources, shows a confidence score, and remembers the topic you were discussing.
- **Quiz Insights:** Performance tiers, confetti on strong scores, and a question-by-question answer review.

## 🧪 Testing
```bash
npm install
npm test          # 126-check QA suite (jsdom): routes, retrieval, tutor, streak, quiz, summaries, robustness
npm run check     # syntax check + full suite
```
The suite covers every route plus edge cases: blocked/corrupt storage, feed fetch failure, unknown routes, XSS escaping and malformed URLs. It also asserts the summary contract — every current affair renders exactly 3 points of 6–9 words each. It runs in CI via `.github/workflows/qa.yml`.

## 📝 Summaries
Every current affair is summarised as **three short points, each 6–9 words**:
1. **What happened** — a real clause extracted from the headline/body.
2. **Why it matters** — the editor's `whyItMatters`, else the classifier's own relevance signals (constitutional, economic, social, exam recurrence…).
3. **Exam takeaway** — a GS-paper/region-aware revision line.

Curated items can override the generated text with `"summaryPoints": ["…", "…", "…"]` in `data/news.json`; the app validates and falls back safely if the array is malformed.

## 🛠️ Tech Stack
- **Frontend:** HTML5, CSS3, Vanilla JavaScript (Single-file `app.js`).
- **Database & Auth:** Supabase (PostgreSQL + RLS).
- **Automation:** GitHub Actions (Cron) + Node.js collector script.
- **Hosting:** vercel.

## ⚙️ Setup Instructions

### 1. Database Setup (Supabase)
1. Create a free project at [Supabase](https://supabase.com).
2. Go to **SQL Editor** and run the SQL scripts provided in the project documentation to create the `topics`, `profiles`, `bookmarks`, `notes`, `mains_drafts`, `revision_entries`, and `progress` tables. Ensure RLS policies are applied.

### 2. Edge Function (Password Reset)
1. Go to **Edge Functions** in Supabase.
2. Click **Deploy a new function** → **Via Editor**.
3. Name it `reset-password`, paste the provided Deno code, and click **Deploy**.
4. Go to settings and turn **Verify JWT** to **OFF**.

### 3. Frontend Configuration
1. Open `app.js` and find:
   ```javascript
   var SUPABASE_URL = '';
   var SUPABASE_ANON_KEY = '';#
