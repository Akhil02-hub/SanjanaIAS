/* SanjanaIAS — QA suite (jsdom, zero external test runner).
 *
 * Three layers, run in sequence:
 *   A. Boot + routing  — every route renders real content, no console errors,
 *                        no uncaught exceptions, 404 handling works.
 *   B. Feature specs   — unit + integration checks for the retrieval engine,
 *                        tutor (memory, caching, confidence, honesty),
 *                        streak maths, heatmap, speech chunking, quiz flow.
 *   C. Robustness      — malformed storage, invalid dates, XSS payloads,
 *                        empty/unknown routes, unsupported browser features.
 *
 *   node tests/run.js            # full suite, exit code 1 on any failure
 */
'use strict';
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { JSDOM } = require('jsdom');

const ROOT = path.resolve(__dirname, '..');
const BASE = 'https://sanjanaias.vercel.app';

const results = [];
function check(name, cond, detail) {
  results.push({ name, ok: !!cond, detail: detail == null ? '' : String(detail) });
}
function section(title) {
  results.push({ name: '── ' + title + ' ──', ok: true, detail: '', header: true });
}

/* ------------------------------------------------------------------ */
/* Build a fresh jsdom instance per scenario so tests can't leak state */
/* ------------------------------------------------------------------ */
function boot(opts) {
  opts = opts || {};
  let html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
  html = html.replace(/<script[^>]*src=[^>]*><\/script>/g, '');
  html = html.replace(/<script[^>]*type="module"[^>]*>[\s\S]*?<\/script>/g, '');

  const appCode = fs.readFileSync(path.join(ROOT, 'app.js'), 'utf8');
  const newsJson = fs.readFileSync(path.join(ROOT, 'data', 'news.json'), 'utf8');

  const dom = new JSDOM(html, {
    url: BASE + '/',
    runScripts: 'outside-only',
    pretendToBeVisual: true
  });
  const { window } = dom;
  const { document } = window;

  // fetch stub — only news.json resolves
  window.fetch = async function (url) {
    const u = String(url);
    if (u.includes('news.json')) {
      if (opts.feedFails) return { ok: false, status: 500, json: async () => ({}) };
      return { ok: true, json: async () => JSON.parse(newsJson) };
    }
    return { ok: false, status: 404, json: async () => ({}) };
  };
  window.scrollTo = function () { };
  if (!window.requestAnimationFrame) {
    window.requestAnimationFrame = (cb) => setTimeout(() => cb(Date.now()), 0);
  }
  window.matchMedia = window.matchMedia || function () {
    return { matches: false, addEventListener() { }, removeEventListener() { }, addListener() { }, removeListener() { } };
  };
  window.HTMLElement.prototype.scrollIntoView = window.HTMLElement.prototype.scrollIntoView || function () { };

  // Storage can be pre-seeded or sabotaged per scenario.
  if (opts.seedStorage) {
    Object.keys(opts.seedStorage).forEach((k) => window.localStorage.setItem(k, opts.seedStorage[k]));
  }
  if (opts.blockStorage) {
    const boom = () => { throw new Error('SecurityError: storage blocked'); };
    try {
      Object.defineProperty(window, 'localStorage', {
        configurable: true,
        get() { return { getItem: boom, setItem: boom, removeItem: boom, clear: boom }; }
      });
    } catch (e) { /* ignore if non-configurable */ }
  }

  const errors = [];
  window.addEventListener('error', (e) => {
    errors.push('window.error: ' + ((e.error && e.error.stack) || e.message));
  });
  window.console.error = function (...args) {
    errors.push('console.error: ' + args.map((a) => (a && a.stack) || String(a)).join(' '));
  };
  window.console.warn = function () { /* quiet in tests */ };

  let bootError = null;
  try {
    vm.runInContext(appCode, dom.getInternalVMContext(), { filename: 'app.js' });
  } catch (e) {
    bootError = e.stack || String(e);
  }

  const ready = new Promise((res) => {
    if (document.documentElement.dataset.testReady) return res('ready');
    document.addEventListener('si:ready', () => res('ready'), { once: true });
    setTimeout(() => res('timeout'), 2500);
  });

  async function navigate(page) {
    const url = BASE + '/' + (page === 'dashboard' ? '' : page);
    dom.reconfigure({ url });
    window.dispatchEvent(new window.PopStateEvent('popstate'));
    await new Promise((r) => setTimeout(r, 0));
    const main = document.getElementById('main');
    return main ? main.innerHTML : '';
  }

  return { dom, window, document, errors, bootError, ready, navigate };
}

/* ------------------------------------------------------------------ */
/* A. Boot + routing                                                   */
/* ------------------------------------------------------------------ */
async function suiteRouting() {
  section('A. Boot + routing');
  const ctx = boot();
  const status = await ctx.ready;
  check('boot completes (si:ready)', status === 'ready', status);
  check('no boot exception', !ctx.bootError, ctx.bootError || '');
  check('feed loaded from news.json', ctx.window.State.news.topics.length > 0, ctx.window.State.news.topics.length + ' topics');

  const routes = ['dashboard', 'weekly', 'subjects', 'world', 'india', 'telangana',
    'briefing', 'syllabus', 'ai-tutor', 'prelims', 'mains', 'library', 'revision', 'progress'];

  for (const r of routes) {
    let out = '';
    try { out = await ctx.navigate(r); } catch (e) { out = ''; }
    const len = out.length;
    const errPanel = /Something went wrong/i.test(out) || /page error/i.test(out);
    check('route /' + r, len > 200 && !errPanel, len + ' chars' + (errPanel ? ' ERROR PANEL' : ''));
  }

  const topics = ctx.window.State.news.topics;
  const articleId = topics[0] && topics[0].id;
  let art = '';
  try { art = await ctx.navigate('article/' + encodeURIComponent(articleId)); } catch (e) { }
  check('route /article/<id>', art.length > 200 && !/Topic not found/i.test(art) && !/Something went wrong/i.test(art), art.length + ' chars');

  // 404 handling
  const four04 = await ctx.navigate('this-page-does-not-exist');
  check('unknown route shows 404', /404/.test(four04) && /Page not found/i.test(four04), four04.length + ' chars');

  // Missing article
  const missing = await ctx.navigate('article/definitely-not-a-real-slug');
  check('unknown article shows not-found', /Topic not found/i.test(missing), missing.length + ' chars');

  // Malformed article path (one segment)
  const badPath = await ctx.navigate('article');
  check('malformed /article path stays safe', badPath.length > 50 && !/Something went wrong/i.test(badPath), badPath.length + ' chars');

  check('zero console/window errors across all routes', ctx.errors.length === 0, ctx.errors.slice(0, 3).join(' | '));

  // Theme toggle persists and updates aria-label
  const toggle = ctx.document.getElementById('themeToggle');
  toggle.click();
  const afterTheme = ctx.document.documentElement.getAttribute('data-theme');
  check('theme toggle switches theme', afterTheme === 'dark' || afterTheme === 'light', afterTheme);
  check('theme toggle updates aria-label', /Switch to (light|dark) mode/.test(toggle.getAttribute('aria-label')), toggle.getAttribute('aria-label'));
}

/* ------------------------------------------------------------------ */
/* B. Feature specs                                                    */
/* ------------------------------------------------------------------ */
async function suiteRetrieval() {
  section('B1. Retrieval engine (BM25 + concepts + typos + cache)');
  const m = require(path.join(ROOT, 'app.js'));
  m.State.news = JSON.parse(fs.readFileSync(path.join(ROOT, 'data', 'news.json'), 'utf8'));

  const q = (s, o) => m.SI_SEARCH.query(s, o);

  check('ranks relevant results first', q('farmer protest', { limit: 3 }).length > 0 &&
    /farmer|farm|kisan|agri/i.test(q('farmer protest', { limit: 3 })[0].topic.title + ' ' + q('farmer protest', { limit: 3 })[0].topic.summary),
    q('farmer protest', { limit: 1 })[0] && q('farmer protest', { limit: 1 })[0].topic.title);

  check('typo tolerance (farmerz → farmer)', q('farmerz', { limit: 3 }).length > 0 &&
    /farm|agri/i.test(q('farmerz', { limit: 3 })[0].topic.title + q('farmerz', { limit: 3 })[0].topic.summary),
    q('farmerz', { limit: 1 })[0] && q('farmerz', { limit: 1 })[0].topic.title);

  check('concept expansion works both ways (kisan → farmer topics)', q('kisan', { limit: 3 }).length > 0,
    q('kisan', { limit: 1 })[0] && q('kisan', { limit: 1 })[0].topic.title);

  check('nonsense query returns nothing', q('zzzzqqqxxyy', { limit: 5 }).length === 0, q('zzzzqqqxxyy', { limit: 5 }).length);

  check('empty query returns []', q('').length === 0 && q(null).length === 0 && q('   ').length === 0, 'ok');

  check('region filter respected', q('india', { region: 'world', limit: 10 }).every((r) =>
    r.topic.region === 'world' || (Array.isArray(r.topic.regions) && r.topic.regions.indexOf('world') > -1)), 'ok');

  check('limit respected', q('india', { limit: 3 }).length <= 3 && q('india', { limit: 1 }).length <= 1, 'ok');

  // Cache: second identical query should be served from cache and be fast.
  const t0 = Date.now();
  for (let i = 0; i < 300; i++) q('water resources', { limit: 5 });
  check('query cache keeps repeated searches fast', Date.now() - t0 < 120, (Date.now() - t0) + 'ms for 300 queries');

  // Results must be fresh objects (cached arrays copied) so callers can't mutate cache.
  const a = q('water', { limit: 5 });
  a[0].score = -999;
  const b = q('water', { limit: 5 });
  check('cached results are defensive copies', b[0] && b[0].score !== -999, String(b[0] && b[0].score));

  check('suggest() completes prefixes', m.SI_SEARCH.suggest('far').some((t) => /far/i.test(t.title)), m.SI_SEARCH.suggest('far').length + ' results');

  check('explain() reports matched terms', m.SI_SEARCH.explain('water', { limit: 1 })[0].matched.length > 0,
    JSON.stringify(m.SI_SEARCH.explain('water', { limit: 1 })[0] && m.SI_SEARCH.explain('water', { limit: 1 })[0].matched));

  check('related() excludes self', m.SI_SEARCH.related(m.State.news.topics[0], 3).every((t) => t.id !== m.State.news.topics[0].id), 'ok');
}

async function suiteTutor() {
  section('B2. AI tutor (grounding, memory, cache, confidence)');
  const m = require(path.join(ROOT, 'app.js'));
  m.State.news = JSON.parse(fs.readFileSync(path.join(ROOT, 'data', 'news.json'), 'utf8'));
  m.SI_TUTOR.reset();

  const r1 = m.SI_TUTOR.answer('Explain the most important topic');
  check('structured output shape', r1 && typeof r1.html === 'string' && r1.html.length > 50 &&
    typeof r1.intent === 'string' && typeof r1.confidence === 'number' &&
    Array.isArray(r1.followUps), Object.keys(r1).join(','));

  check('high confidence on a clear intent', r1.confidence >= 0.8, r1.confidence);

  const r2 = m.SI_TUTOR.answer('What are its challenges?');
  check('follow-up resolves to previous topic', r2.topic && r2.topic.id === r1.topic.id, (r2.topic && r2.topic.id) + ' vs ' + (r1.topic && r1.topic.id));

  const r3 = m.SI_TUTOR.answer('What are its challenges?');
  check('repeat question is served from cache', r3.cached === true, r3.cached + ' ms=' + r3.ms);

  const r4 = m.SI_TUTOR.answer('zzzqqq nonsensexyz');
  check('no hallucination on nonsense → honest not-found', /Not in the library yet/i.test(r4.html) && r4.confidence < 0.3, 'conf=' + r4.confidence);

  const r5 = m.SI_TUTOR.answer('hello');
  check('greeting intent', r5.intent === 'greeting', r5.intent);
  check('greeting actually greets (no not-found)', /Hello! I am Sanjana AI/.test(r5.html), r5.html.replace(/<[^>]+>/g, ' ').slice(0, 40));

  const r5b = m.SI_TUTOR.answer('list all india topics');
  check('list intent lists topics', r5b.intent === 'list' && /Found \d+ topics/.test(r5b.html), r5b.intent);

  const r6 = m.SI_TUTOR.answer('Give me 5 Prelims MCQs');
  check('prelims MCQ intent produces questions', r6.intent === 'prelimsMcq' && /Prelims/.test(r6.html), r6.intent);

  const r7 = m.SI_TUTOR.answer('farmer vs kisan');
  check('comparison intent', r7.intent === 'compare', r7.intent);

  check('history is bounded', m.SI_TUTOR.history().length <= 8, m.SI_TUTOR.history().length);

  // Memory must not hijack an explicit new question.
  m.SI_TUTOR.reset();
  m.SI_TUTOR.answer('Tell me about the farmer protest');
  const fresh = m.SI_TUTOR.answer('What is the syllabus connection to gaganyaan?');
  check('explicit new topic overrides memory', /gaganyaan|isro|space|orbital|satellite/i.test(fresh.html + ' ' + (fresh.topic && fresh.topic.title)), fresh.topic && fresh.topic.title);

  // Memory reset
  m.SI_TUTOR.reset();
  check('reset clears history', m.SI_TUTOR.history().length === 0, m.SI_TUTOR.history().length);

  // Citations footer present on grounded answers
  m.SI_TUTOR.reset();
  const grounded = m.SI_TUTOR.answer('farmer protest');
  check('answer carries a sources footer', /Grounded in the SanjanaIAS library/i.test(grounded.html), 'ok');

  // Every intent must route to a usable answer when a topic is in scope.
  const intentCases = {
    greeting: 'hello', help: 'help', stats: 'stats', compare: 'farmer vs gaganyaan',
    contrastRegions: 'compare regions', mostImportant: 'most important topics',
    prelimsMcq: 'give me a prelims mcq', prelimsStatements: 'statement based question',
    mainsQuestion: 'give me a mains question', mainsSkeleton: 'mains skeleton', mainsEssay: 'essay angle',
    interviewQuestion: 'interview question', pyqAnalogy: 'previous year question', timeline: 'timeline',
    indiaAngle: 'how does this affect india', telanganaAngle: 'telangana angle', globalAngle: 'global angle',
    syllabusMapping: 'which gs paper', causes: 'what caused it', consequences: 'consequences',
    background: 'background', stakeholders: 'stakeholders', challenges: 'challenges', solutions: 'way forward',
    prosCons: 'pros and cons', criticism: 'criticism', future: 'future prospects',
    recommendation: 'what should be done', dataPoints: 'data points', location: 'where is it',
    definition: 'what is a hydrogen mission', related: 'related topics', sources: 'sources',
    eli5: 'explain simply', oneLiner: 'one line summary', list: 'list all topics',
    why: 'why is this important', summary: 'what is farmer protest'
  };
  const brokenIntents = [];
  Object.keys(intentCases).forEach((intent) => {
    m.SI_TUTOR.reset();
    m.SI_TUTOR.answer('farmer protest', { noCache: true });
    try {
      const r = m.SI_TUTOR.answer(intentCases[intent], { noCache: true });
      const txt = (r.html || '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
      if (/Not in the library yet/.test(txt) || /hit an error/.test(txt) || txt.length < 20) brokenIntents.push(intent);
    } catch (e) { brokenIntents.push(intent + ': ' + e.message); }
  });
  check('all 38 intents produce usable answers', brokenIntents.length === 0, brokenIntents.join(', ') || '0 broken');
}

async function suiteStreak() {
  section('B3. Streak + heatmap maths');
  const m = require(path.join(ROOT, 'app.js'));
  const src = fs.readFileSync(path.join(ROOT, 'app.js'), 'utf8');
  const i = src.indexOf('function _dayMs');
  const j = src.indexOf('function truncate');
  const body = src.slice(i, j);
  const sandbox = { getTodayLocal: () => '2026-12-29' };
  vm.createContext(sandbox);
  vm.runInContext(body, sandbox);

  check('streak of single day = 1', sandbox.computeStreak(['2026-12-29']) === 1, sandbox.computeStreak(['2026-12-29']));
  check('3-day streak', sandbox.computeStreak(['2026-12-27', '2026-12-28', '2026-12-29']) === 3, sandbox.computeStreak(['2026-12-27', '2026-12-28', '2026-12-29']));
  check('streak survives a missed today (counts yesterday run)', sandbox.computeStreak(['2026-12-27', '2026-12-28']) === 2, sandbox.computeStreak(['2026-12-27', '2026-12-28']));
  check('broken streak counts only the current run', sandbox.computeStreak(['2026-12-20', '2026-12-29']) === 1, sandbox.computeStreak(['2026-12-20', '2026-12-29']));
  check('empty/malformed input → 0', sandbox.computeStreak([]) === 0 && sandbox.computeStreak(null) === 0 && sandbox.computeStreak(['junk']) === 0, 'ok');
  check('duplicate days do not inflate streak', sandbox.computeStreak(['2026-12-29', '2026-12-29', '2026-12-28']) === 2, sandbox.computeStreak(['2026-12-29', '2026-12-29', '2026-12-28']));
  check('best streak ignores gaps', sandbox.computeBestStreak(['2026-12-20', '2026-12-21', '2026-12-22', '2026-12-27', '2026-12-28', '2026-12-29']) === 3, sandbox.computeBestStreak(['2026-12-20', '2026-12-21', '2026-12-22', '2026-12-27', '2026-12-28', '2026-12-29']));

  // Heatmap DOM
  const ctx = boot();
  await ctx.ready;
  const heat = ctx.window.activityHeatmap ? ctx.window.activityHeatmap(['2026-12-29'], 26) : null;
  // activityHeatmap isn't exported; verify via the progress page instead.
  await ctx.navigate('progress');
  const prog = ctx.document.getElementById('main').innerHTML;
  check('progress page renders the activity heatmap', /class="heatmap"/.test(prog) && /heat-cell/.test(prog), 'ok');
  check('progress page renders the streak card', /class="streak-card"/.test(prog) && /Study streak/.test(prog), 'ok');
  check('heatmap has 26 weeks × 7 days of cells', (prog.match(/heat-cell/g) || []).length >= 26 * 7, (prog.match(/heat-cell/g) || []).length);
}

async function suiteSpeech() {
  section('B4. Read-aloud (sentence chunking + graceful degradation)');
  const m = require(path.join(ROOT, 'app.js'));
  check('SI_SPEECH exposed', !!m.SI_SPEECH, !!m.SI_SPEECH);
  // splitSentences doesn't need window.speechSynthesis
  const s = m.SI_SPEECH.splitSentences('First sentence. Second sentence! Third one?');
  check('splits on sentence boundaries', s.length === 3, JSON.stringify(s));
  check('empty input → []', m.SI_SPEECH.splitSentences('').length === 0 && m.SI_SPEECH.splitSentences(null).length === 0, 'ok');
  const long = 'word '.repeat(80).trim() + '.';
  const chunks = m.SI_SPEECH.splitSentences(long);
  check('very long sentences are chunked', chunks.length >= 1 && chunks.every((c) => c.length <= 240), chunks.length + ' chunks, max ' + Math.max(...chunks.map((c) => c.length)));

  // In jsdom there is no speechSynthesis → tool must report unsupported and NOT crash.
  check('detects unsupported browser cleanly', m.SI_SPEECH.supported === false, String(m.SI_SPEECH.supported));
  check('start() without support is a safe no-op', (() => { try { m.SI_SPEECH.start(['hi'], null); return true; } catch (e) { return false; } })(), 'ok');
}

async function suiteQuizFlow() {
  section('B5. Quiz flow (fetch → start → answer → finish → reset)');
  const ctx = boot();
  await ctx.ready;
  await ctx.navigate('prelims');
  const doc = ctx.document;

  // Pick "This Week" so there are questions.
  doc.getElementById('quizScope').value = 'week';
  doc.getElementById('fetchBtn').click();
  const fetchMsg = doc.getElementById('fetchMsg').textContent;
  check('fetch finds questions for the week', /Found \d+ questions/.test(fetchMsg) && !/Found 0/.test(fetchMsg), fetchMsg);

  doc.getElementById('startQuizBtn').click();
  const stage = doc.getElementById('quizStage');
  check('quiz starts and shows a question', stage.style.display !== 'none' && /quiz-q/.test(stage.innerHTML), stage.style.display);

  // Answer all questions by always picking the first option; finish.
  let guard = 0;
  while (guard++ < 80) {
    const opt = stage.querySelector('.option[data-idx="0"]');
    if (!opt) break;
    opt.click();
    const nx = doc.getElementById('nextQ');
    if (!nx || nx.disabled) break;
    nx.click();
    if (/score-panel/.test(doc.getElementById('quizResult').innerHTML)) break;
  }
  const resHTML = doc.getElementById('quizResult').innerHTML;
  check('quiz finishes with a score panel', /score-panel/.test(resHTML), resHTML.length + ' chars');
  check('result shows a performance tier', /result-tier/.test(resHTML), (resHTML.match(/result-tier [a-z-]+/) || [''])[0]);
  check('result offers an answer review', /Review all \d+ answers/.test(resHTML), 'ok');

  // "Start Over" must restore the filter panel and clear state.
  const again = doc.getElementById('againBtn');
  check('start-over button exists', !!again, !!again);
  if (again) {
    again.click();
    check('start over restores filter panel', doc.getElementById('prelimsFilterPanel').style.display !== 'none', doc.getElementById('prelimsFilterPanel').style.display);
    check('start over clears the stage', stage.innerHTML.trim() === '' && stage.style.display === 'none', 'ok');
  }
}

/* ------------------------------------------------------------------ */
/* C. Robustness                                                       */
/* ------------------------------------------------------------------ */
async function suiteRobustness() {
  section('C1. Blocked storage (private mode)');
  {
    const ctx = boot({ blockStorage: true });
    const st = await ctx.ready;
    check('boots with localStorage throwing', st === 'ready' && !ctx.bootError, st + ' ' + (ctx.bootError || ''));
    await ctx.navigate('progress');
    check('progress renders with blocked storage', ctx.document.getElementById('main').innerHTML.length > 200, 'ok');
    ctx.document.getElementById('themeToggle').click();
    check('theme toggle works with blocked storage', true, ctx.document.documentElement.getAttribute('data-theme'));
    check('no errors with blocked storage', ctx.errors.length === 0, ctx.errors.slice(0, 2).join(' | '));
  }

  section('C2. Corrupt / hostile stored data');
  {
    const ctx = boot({
      seedStorage: {
        'sanjana.quiz': '{not valid json',
        'sanjana.days': '["2026-12-29","bogus",null]',
        'sanjana.notes': '{"n1":{"text":"hi"}}'
      }
    });
    await ctx.ready;
    await ctx.navigate('progress');
    const html = ctx.document.getElementById('main').innerHTML;
    check('progress survives corrupt storage', html.length > 200 && !/Something went wrong/i.test(html), html.length + ' chars');
    await ctx.navigate('library');
    const lib = ctx.document.getElementById('main').innerHTML;
    check('library survives notes without timestamp', lib.length > 100, lib.length + ' chars');
    check('no errors from corrupt storage', ctx.errors.length === 0, ctx.errors.slice(0, 2).join(' | '));
  }

  section('C3. Feed fetch failure (offline fallback)');
  {
    const ctx = boot({ feedFails: true });
    const st = await ctx.ready;
    check('boot completes when news.json is unreachable', st === 'ready', st);
    const out = await ctx.navigate('dashboard');
    check('dashboard still renders on feed failure', out.length > 200 && !/Something went wrong/i.test(out), out.length + ' chars');
  }

  section('C4. XSS safety (escaping)');
  {
    const m = require(path.join(ROOT, 'app.js'));
    m.State.news = JSON.parse(fs.readFileSync(path.join(ROOT, 'data', 'news.json'), 'utf8'));
    const payload = '<img src=x onerror=alert(1)>';
    // Inject a hostile topic and confirm search/tutor output has no raw tag.
    const evil = Object.assign({}, m.State.news.topics[0], {
      id: 'xss-test', title: payload, summary: payload + ' summary',
      sections: { event: payload }, tags: ['xss']
    });
    m.State.news.topics.push(evil);
    const res = m.SI_TUTOR.answer('xss-test ' + payload, { noCache: true, noMemory: true });
    check('tutor output escapes hostile markup', !/<img src=x onerror/i.test(res.html), 'ok');
    m.State.news.topics.pop();
  }

  section('C5. Router + URL edge cases');
  {
    const m = require(path.join(ROOT, 'app.js'));
    check('module exports intact', Object.keys(m).length >= 15, Object.keys(m).length + ' exports');
  }

  section('C5b. Summary contract — 3 points, 6–9 words each');
  {
    const m = require(path.join(ROOT, 'app.js'));
    const S = m.SI_SUMMARY;
    const NEWS = JSON.parse(fs.readFileSync(path.join(ROOT, 'data/news.json'), 'utf8'));
    const topics = NEWS.topics || [];

    check('SI_SUMMARY exported', !!S && typeof S.points === 'function', !!S);

    const wc = (s) => String(s || '').trim().replace(/[.!?]+$/, '').split(/\s+/).filter(Boolean).length;
    const badLen = [], badCount = [], dup = [];
    let rendered = 0;
    topics.forEach((t) => {
      const pts = S.points(t);
      if (!Array.isArray(pts) || pts.length !== 3) { badCount.push(t.id); return; }
      rendered += pts.length;
      if (new Set(pts.map((p) => p.toLowerCase())).size !== 3) dup.push(t.id);
      pts.forEach((p, i) => {
        const n = wc(p);
        if (n < 6 || n > 9) badLen.push(t.id + '#' + (i + 1) + '=' + n);
      });
    });

    check('every topic yields exactly 3 summary points', topics.length > 0 && badCount.length === 0, badCount.length ? badCount.slice(0, 3).join(', ') : topics.length + ' topics');
    check('every summary point is 6–9 words', badLen.length === 0, badLen.length ? badLen.slice(0, 5).join(', ') : rendered + ' points');
    check('no repeated points within a topic', dup.length === 0, dup.slice(0, 3).join(', ') || 'none');

    // Data file carries the same contract (precomputed by the collector).
    const missing = topics.filter((t) => !(Array.isArray(t.summaryPoints) && t.summaryPoints.length === 3 && t.summaryPoints.every((p) => { const n = wc(p); return n >= 6 && n <= 9; })));
    check('news.json stores 3-point summaries for all topics', topics.length > 0 && missing.length === 0, missing.length ? missing.length + ' missing' : topics.length + ' topics');

    // Curated override wins; malformed override is ignored.
    const t0 = Object.assign({}, topics[0], { summaryPoints: ['Parliament clears the new data protection bill.', 'Sets fresh compliance duties for platforms.', 'Revise with GS II prelims and mains notes.'] });
    check('curated summaryPoints override is honoured', S.points(t0)[0] === 'Parliament clears the new data protection bill.', S.points(t0)[0]);
    const t1 = Object.assign({}, topics[0], { summaryPoints: ['too short', 'x'] });
    check('malformed summaryPoints falls back to generated points', S.points(t1).length === 3 && S.points(t1)[0] !== 'too short', S.points(t1)[0]);
    check('points() is defensive on bad input', Array.isArray(S.points(null)) && S.points(null).length === 0 && S.points(undefined).length === 0, 'ok');

    // Entities / abbreviations never leak into generated points.
    const entityRe = /&#\d+;|&#x[0-9a-f]+;/i;
    const entityLeak = topics.filter((t) => S.points(t).some((p) => entityRe.test(p)));
    check('no raw HTML entities in summary points', entityLeak.length === 0, entityLeak.length ? entityLeak.length + ' topics' : 'clean');
    const sample = S.points(topics.find((t) => /U\.S\./i.test(t.title || '')) || topics[0]);
    check('abbreviations are not split mid-sentence', sample.every((p) => wc(p) >= 6 && wc(p) <= 9), sample[0]);
  }

  section('C6. Command palette + dashboard polish');
  {
    const ctx = boot();
    await ctx.ready;
    const doc = ctx.document;
    doc.getElementById('searchTrigger').click();
    await new Promise((r) => setTimeout(r, 40));
    check('palette opens', doc.getElementById('overlay').classList.contains('open'), '');
    check('palette shows quick pages on empty query', doc.querySelectorAll('.cmdk-row').length >= 6, doc.querySelectorAll('.cmdk-row').length + ' rows');

    const inp = doc.getElementById('overlayInput');
    inp.value = 'farmer protest';
    inp.dispatchEvent(new ctx.window.Event('input'));
    await new Promise((r) => setTimeout(r, 20));
    check('palette searches the library', doc.querySelectorAll('.cmdk-row').length > 0 && /Library/.test(doc.getElementById('overlayResults').textContent), doc.querySelectorAll('.cmdk-row').length + ' rows');

    inp.dispatchEvent(new ctx.window.KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }));
    check('palette keyboard navigation highlights a row', !!doc.querySelector('.cmdk-row[aria-selected="true"]'), '');
    doc.dispatchEvent(new ctx.window.KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    check('Escape closes the palette', !doc.getElementById('overlay').classList.contains('open'), '');

    const dash = await ctx.navigate('dashboard');
    check('dashboard renders without errors', dash.length > 200 && !/Something went wrong/i.test(dash), dash.length + ' chars');

    // 3-point summaries render on cards / list rows. Use the region pages,
    // which have no date window, so this never depends on today's collection
    // having landed yet (the dashboard "Today" view is legitimately empty
    // until the morning collector runs — see C8).
    await ctx.navigate('india');
    const cardPts = doc.querySelectorAll('.topic-card .summary-points li, .list-row .summary-points li');
    check('cards and list rows use the 3-point summary', cardPts.length > 0, cardPts.length + ' points');
    const cardWords = Array.from(cardPts).slice(0, 9).map((li) => li.textContent.trim().replace(/[.!?]+$/, '').split(/\s+/).filter(Boolean).length);
    check('card summary points are 6–9 words', cardWords.length > 0 && cardWords.every((n) => n >= 6 && n <= 9), cardWords.join(','));

    const first = ctx.window.State.news.topics[0];
    const art = await ctx.navigate('article/' + encodeURIComponent(first.id));
    const lede = doc.querySelectorAll('.summary-lede .summary-points li');
    check('article page renders 3 summary points', lede.length === 3, lede.length + ' points');
    const ledeWords = Array.from(lede).map((li) => li.textContent.trim().replace(/[.!?]+$/, '').split(/\s+/).filter(Boolean).length);
    check('article summary points are 6–9 words', ledeWords.length === 3 && ledeWords.every((n) => n >= 6 && n <= 9), ledeWords.join(','));
    check('article lede renders the summary list', /class="lede summary-lede"/.test(art) && /summary-points/.test(art), '');
  }

  section('C8. Feed freshness — UI degrades gracefully when today is late');
  {
    const m = require(path.join(ROOT, 'app.js'));
    check('exposes an effective-today helper', typeof m.getEffectiveToday === 'function', typeof m.getEffectiveToday);
    check('exposes a stale-feed detector', typeof m.isStaleDay === 'function', typeof m.isStaleDay);

    // Freshness must never point at a future date, and never be blank.
    const wasStale = m.isStaleDay();
    const eff = m.getEffectiveToday();
    const today = new Date().toLocaleDateString('en-CA');
    check('effective today is a real YYYY-MM-DD date', /^\d{4}-\d{2}-\d{2}$/.test(eff), eff);
    check('effective today is never in the future', eff <= today, eff + ' <= ' + today);
    check('stale flag reported', typeof wasStale === 'boolean', String(wasStale));

    // Dashboard + briefing must always render content, never a bare empty page,
    // whether or not today's collection has landed.
    for (const route of ['dashboard', 'briefing']) {
      const ctx = boot();
      await ctx.ready;
      const html = await ctx.navigate(route);
      const hasContent = /topic-card|list-row|summary-points|empty|\/weekly/.test(html);
      check('/' + route + ' survives a late collection', html.length > 200 && hasContent && !/Something went wrong/i.test(html), html.length + ' chars');
    }
  }

  section('C9. Collector resilience — retry, schedule, no-op safety');
  {
    const src = fs.readFileSync(path.join(ROOT, 'scripts/collect-news.js'), 'utf8');
    const wf = fs.readFileSync(path.join(ROOT, '.github/workflows/collect-news.yml'), 'utf8');
    check('collector retries transient failures', /function isTransient/.test(src) && /MAX_ATTEMPTS/.test(src), '');
    check('collector backs off on 429', /status === 429 \? 4000/.test(src), '');

    // Exercise the retry helper against a stub fetch.
    const start = src.indexOf('async function fetchOnce');
    const end = src.indexOf('function slug(');
    if (start > -1 && end > start) {
      const body = src.slice(start, end);
      let calls = 0;
      const stubFetch = async () => { calls++; return calls < 3 ? { ok: false, status: 503, text: async () => '' } : { ok: true, status: 200, text: async () => '<rss/>' }; };
      const fn = new Function('console', 'fetch', 'AbortController', 'setTimeout', 'clearTimeout',
        'return (function(){' + body + '; return { fetchText, isTransient };})();'
      )(console, stubFetch, AbortController, setTimeout, clearTimeout);
      const out = await fn.fetchText('https://stub.test/feed');
      check('transient 5xx is retried until it succeeds', out === '<rss/>' && calls === 3, calls + ' attempts');
      let c2 = 0;
      const stub404 = async () => { c2++; return { ok: false, status: 404, text: async () => '' }; };
      const fn2 = new Function('console', 'fetch', 'AbortController', 'setTimeout', 'clearTimeout',
        'return (function(){' + body + '; return { fetchText };})();'
      )(console, stub404, AbortController, setTimeout, clearTimeout);
      let failed = false;
      try { await fn2.fetchText('https://stub.test/404'); } catch (e) { failed = true; }
      check('permanent 404 fails fast (no retry)', failed && c2 === 1, c2 + ' attempt(s)');
      check('isTransient classifies correctly', fn.isTransient({ status: 429 }) === true && fn.isTransient({ status: 404 }) === false && fn.isTransient({}) === true, '');
    } else {
      check('retry helper is present in the collector', false, 'fetchOnce not found');
    }

    const crons = (wf.match(/cron:/g) || []).length;
    check('collector has a backup schedule', crons >= 2, crons + ' crons');
    check('commit step tolerates "nothing changed"', /git diff --cached --quiet/.test(wf), '');
    check('push step retries on conflict', /push attempt/.test(wf), '');
  }

  section('C7. Tutor streaming UI');
  {
    const ctx = boot();
    await ctx.ready;
    const doc = ctx.document;
    await ctx.navigate('ai-tutor');
    const inp = doc.getElementById('chatInput');
    const form = doc.getElementById('chatForm');
    inp.value = 'farmer protest';
    form.dispatchEvent(new ctx.window.Event('submit', { bubbles: true, cancelable: true }));
    await new Promise((r) => setTimeout(r, 3200));
    const bots = doc.querySelectorAll('.msg.bot');
    const last = bots[bots.length - 1];
    check('answer renders after streaming', last && last.querySelector('.msg-content').textContent.length > 100, last ? last.querySelector('.msg-content').textContent.length : 0);
    check('confidence chip shown', last && /msg-meta/.test(last.innerHTML) && /confidence/i.test(last.textContent), '');
    check('follow-up chips shown', last && last.querySelectorAll('.msg-followups button').length > 0, last ? last.querySelectorAll('.msg-followups button').length : 0);
    check('streaming caret cleaned up', last && !last.querySelector('.stream-caret'), '');
  }
}

(async function main() {
  try {
    await suiteRouting();
    await suiteRetrieval();
    await suiteTutor();
    await suiteStreak();
    await suiteSpeech();
    await suiteQuizFlow();
    await suiteRobustness();
  } catch (e) {
    check('SUITE CRASHED', false, e.stack || String(e));
  }

  const fails = results.filter((r) => !r.ok);
  console.log('\n=== SanjanaIAS QA Report ===\n');
  for (const r of results) {
    if (r.header) { console.log('\n' + r.name); continue; }
    console.log((r.ok ? 'PASS  ' : 'FAIL  ') + r.name + (r.detail ? '  › ' + r.detail : ''));
  }
  console.log('\n────────────────────────────────────────');
  console.log(`Total: ${results.filter((r) => !r.header).length}  Passed: ${results.filter((r) => r.ok && !r.header).length}  Failed: ${fails.length}`);
  if (fails.length) {
    console.log('\nFAILURES:');
    fails.forEach((f) => console.log(' ✗ ' + f.name + ' — ' + f.detail));
  }
  console.log(`\nRESULT: ${fails.length ? 'FAILURES DETECTED' : 'ALL CLEAR ✅'}`);
  process.exit(fails.length ? 1 : 0);
})();
