'use strict';
// Fortune Poem Interpreter · staged single-page interface.
// Privacy: the visitor's question, options and AI results live only in this tab's memory (no storage APIs).
// Cost: nothing here calls OpenAI except the explicit, confirmed submit on the reflection page.

const el = id => document.getElementById(id);
const systemId = 'lungshan-guanyin-100';
const isEn = () => document.documentElement.lang === 'en';
const bilingual = (zh, en) => isEn() ? en : zh;
const numberLabel = number => String(number).padStart(2, '0');
const setText = (id, text) => { el(id).textContent = text ?? ''; };
const reduceMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
const normalizeSearch = value => value.normalize('NFKC').toLowerCase().replace(/[\s，。、；：！？,.;:!?]/g, '');
function make(tag, props = {}, ...children) {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(props)) {
    if (value == null || value === false) continue;
    if (key === 'class') node.className = value;
    else if (key === 'text') node.textContent = value;
    else if (key.startsWith('on')) node.addEventListener(key.slice(2), value);
    else node.setAttribute(key, value === true ? '' : value);
  }
  node.append(...children.filter(child => child != null && child !== false));
  return node;
}
const link = (href, text) => make('a', { href, target: '_blank', rel: 'noopener noreferrer', text });

const POEM_STAGES = ['poem', 'reflect', 'result', 'card'];
const STAGES = ['landing', 'draw', 'culture', 'about', 'select', ...POEM_STAGES];
const uiLang = () => isEn() ? 'en' : 'zh-Hant';
const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
const shuffle = list => { const copy = [...list]; for (let i = copy.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [copy[i], copy[j]] = [copy[j], copy[i]]; } return copy; };
const state = {
  catalog: [],
  current: null,          // confirmed poem
  pending: null,          // highlighted on the selection page, not yet confirmed
  stage: null,
  previousStage: null,
  entry: 'interpret',
  tab: 'meaning',
  openLine: null,
  openTerm: null,
  reading: null,          // { key, poemNumber, language, data, reused }
  results: new Map(),     // identical requests reuse an existing result (page memory only)
  inflight: false,
  cooldownUntil: 0,
  health: null,
  healthAt: 0,
  cardToken: 0,
  cardUrl: null,
  draw: { step: 0, outcome: null, lot: null, busy: false },
  quiz: null,
  score: { right: 0, total: 0 },
};
const quoteRequests = new Map();        // public quotations only
const translationRequests = new Map();  // public translation references only

/* ---------- Catalog ---------- */
let catalogLoaded;
const catalogReady = new Promise(resolve => { catalogLoaded = resolve; });
async function loadCatalog() {
  try {
    const response = await fetch('/api/catalog');
    if (!response.ok) throw new Error();
    state.catalog = (await response.json()).records;
    for (let start = 1; start <= state.catalog.length; start += 10) {
      el('lot-range').append(make('option', { value: start, text: start + '–' + Math.min(start + 9, state.catalog.length) }));
    }
    el('draw').disabled = false;
    catalogLoaded(true);
  } catch {
    setText('app-status', bilingual('籤詩資料載入失敗，請重新整理。', 'Could not load the poem library. Refresh to retry.'));
    catalogLoaded(false);
  }
}
const findPoem = number => state.catalog.find(record => record.number === number) || null;

/* ---------- Routing ---------- */
function hashFor(name, number) {
  if (name === 'landing') return '#/';
  return '#/' + name + (POEM_STAGES.includes(name) && number ? '/' + number : '');
}
function parseHash() {
  const match = /^#\/?([a-z]*)(?:\/(\d{1,3}))?\/?$/.exec(location.hash) || [];
  const name = STAGES.includes(match[1]) ? match[1] : 'landing';
  return { name, number: match[2] ? Number(match[2]) : null };
}
function go(name, number = state.current?.number) {
  const hash = hashFor(name, number);
  if (location.hash === hash) route(); else location.hash = hash;
}
function replaceRoute(name, number) {
  history.replaceState(null, '', hashFor(name, number));
  route();
}
let routeToken = 0, firstRoute = true;
async function route() {
  const token = ++routeToken;
  const { name, number } = parseHash();
  if (!['landing', 'about'].includes(name)) {
    const loaded = await catalogReady;
    if (token !== routeToken) return;
    if (!loaded) return showStage('landing');
  }
  if (POEM_STAGES.includes(name)) {
    const record = findPoem(number);
    if (!record) return replaceRoute('select');
    setCurrent(record);
    if (name === 'result' && state.reading?.poemNumber !== record.number) return replaceRoute('reflect', record.number);
  }
  showStage(name);
}
window.addEventListener('hashchange', route);

function setCurrent(record) {
  if (state.current === record) return;
  state.current = record;
  state.pending = record;
  state.openLine = null;
  state.openTerm = null;
  state.tab = 'meaning';
}

function showStage(name) {
  const changed = state.stage !== name;
  if (changed) state.previousStage = state.stage;
  state.stage = name;
  for (const section of document.querySelectorAll('.stage')) {
    const active = section.dataset.stage === name;
    section.hidden = !active;
    section.inert = !active;
    section.classList.remove('entering');
    if (active && changed && !firstRoute && !reduceMotion()) {
      void section.offsetWidth;
      section.classList.add('entering');
    }
  }
  renderStage();
  updateSteps();
  if (changed && !firstRoute) {
    window.scrollTo({ top: 0, behavior: 'instant' });
    const heading = el('stage-' + name).querySelector('h1, h2');
    heading?.focus({ preventScroll: true });
  }
  firstRoute = false;
}
function renderStage() {
  const titles = {
    landing: bilingual('籤詩白話解讀', 'Fortune Poem Interpreter'),
    draw: bilingual('線上求籤小遊戲', 'Draw a lot online'),
    culture: bilingual('探索籤詩文化', 'Explore temple culture'),
    about: bilingual('關於我們與來源', 'About & sources'),
    select: bilingual('選擇籤號', 'Choose a lot'),
    poem: bilingual('文化解讀', 'Cultural reading'),
    reflect: bilingual('AI 反思', 'AI reflection'),
    result: bilingual('解讀結果', 'Your reading'),
    card: bilingual('數位籤詩卡', 'Poem card'),
  };
  const siteName = bilingual('籤詩白話解讀', 'Fortune Poem Interpreter');
  document.title = state.stage === 'landing'
    ? '籤詩白話解讀 · Fortune Poem Interpreter'
    : titles[state.stage] + ' · ' + siteName;
  ({ draw: renderDraw, culture: renderCulture, select: renderSelect, poem: renderPoem, reflect: renderReflect, result: renderResult, card: renderCard })[state.stage]?.();
}
function updateSteps() {
  const nav = el('steps').closest('nav');
  const inFlow = ['select', 'poem', 'reflect', 'result'].includes(state.stage);
  if (nav) nav.hidden = !inFlow;
  const reachable = {
    select: state.catalog.length > 0,
    poem: !!state.current,
    reflect: !!state.current,
    result: !!state.current && state.reading?.poemNumber === state.current.number,
  };
  for (const button of document.querySelectorAll('#steps button')) {
    const step = button.dataset.step;
    button.disabled = !reachable[step];
    if (step === state.stage) button.setAttribute('aria-current', 'step'); else button.removeAttribute('aria-current');
  }
}
for (const button of document.querySelectorAll('#steps button')) button.addEventListener('click', () => go(button.dataset.step));
for (const button of document.querySelectorAll('[data-go]')) button.addEventListener('click', () => go(button.dataset.go));
el('home-link').addEventListener('click', () => go('landing'));
el('entry-interpret').addEventListener('click', () => { state.entry = 'interpret'; go('select'); });
el('entry-explore').addEventListener('click', () => { state.entry = 'explore'; go('culture'); });
el('select-back').addEventListener('click', () => go(state.entry === 'explore' ? 'culture' : 'landing'));
el('card-back').addEventListener('click', () => go(['result', 'poem'].includes(state.previousStage) ? state.previousStage : 'poem'));
el('mirror-lot').addEventListener('click', async () => {
  if (!(await catalogReady)) return;
  setCurrent(findPoem(4));
  go('poem', 4);
});
el('culture-random').addEventListener('click', async () => {
  go('select');
  if (await catalogReady) drawRandom();
});

/* ---------- 壹 · Online drawing game (simulation, no religious validity) ---------- */
const DRAW_BLOCK_RESULTS = {
  sheng: { faces: ['flat', 'round'], zh: '聖筊（一平一凸）', en: 'Divine sign (one flat, one round)' },
  xiao: { faces: ['flat', 'flat'], zh: '笑筊（兩面皆平）', en: 'Smile sign (both flat)' },
  yin: { faces: ['round', 'round'], zh: '陰筊（兩面皆凸）', en: 'Negative sign (both round)' },
};
function throwDrawBlocks() {
  const roll = Math.random();
  return roll < 0.5 ? 'sheng' : roll < 0.75 ? 'xiao' : 'yin';
}
function renderDraw() {
  const { step, outcome, lot } = state.draw;
  for (const item of el('draw-steps').children) {
    const position = Number(item.dataset.drawStep);
    item.classList.toggle('done', position < step);
    if (position === step) item.setAttribute('aria-current', 'step'); else item.removeAttribute('aria-current');
  }
  el('draw-restart').hidden = step === 0 && !outcome;
  const visual = document.querySelector('.draw-visual');
  visual.dataset.focus = step === 2 ? 'tube' : 'blocks';
  const titles = [['默念問題', 'Think of your question'], ['擲筊請示', 'Ask with the moon blocks'], ['搖籤抽籤', 'Shake out a lot'], ['擲筊確認', 'Confirm the lot']];
  setText('draw-step-title', bilingual(titles[step][0], titles[step][1]));
  const texts = [
    ['在心裡想好想請教的事，例如目前的困擾，或正在考慮的決定。不需要打字。', 'Hold in mind what you would like to reflect on. No need to type it here.'],
    ['擲出筊杯，請示是否可以求籤。一平一凸是「聖筊」，代表同意。', 'Toss the moon blocks to ask whether you may draw. One flat and one round side up means yes.'],
    ['搖動籤筒，直到一支籤掉出來。', 'Shake the bamboo tube until one lot pops out.'],
    ['擲筊確認這支籤。聖筊代表就是這一支；不是聖筊就重新抽一支。', 'Toss the blocks to confirm this lot. A Divine sign confirms it; otherwise draw again.'],
  ];
  setText('draw-step-text', bilingual(texts[step][0], texts[step][1]));
  let result = '', action = '';
  if (step === 0) action = bilingual('我想好了', 'I’m ready');
  else if (step === 1) {
    if (!outcome) action = bilingual('擲筊', 'Throw the blocks');
    else if (outcome === 'sheng') { result = bilingual('聖筊！可以開始抽籤。', 'Divine sign! You may draw a lot.'); action = bilingual('下一步：抽籤', 'Next: draw a lot'); }
    else { result = bilingual(DRAW_BLOCK_RESULTS[outcome].zh + '：請再默念一次，重新擲筊。', DRAW_BLOCK_RESULTS[outcome].en + ': think of your question again and toss once more.'); action = bilingual('再擲一次', 'Throw again'); }
  } else if (step === 2) {
    if (!lot) action = bilingual('搖籤筒', 'Shake the tube');
    else { result = bilingual('抽到第 ' + lot.number + ' 首。', 'You drew lot ' + lot.number + '.'); action = bilingual('下一步：擲筊確認', 'Next: confirm it'); }
  } else {
    if (!outcome) { result = bilingual('抽到第 ' + lot.number + ' 首。', 'You drew lot ' + lot.number + '.'); action = bilingual('擲筊', 'Throw the blocks'); }
    else if (outcome === 'sheng') { result = bilingual('聖筊！第 ' + lot.number + ' 首就是你的籤。', 'Divine sign! Lot ' + lot.number + ' is your poem.'); action = bilingual('看我的籤詩', 'Read my poem') + ' →'; }
    else { result = bilingual(DRAW_BLOCK_RESULTS[outcome].zh + '：不是這一支，請重新抽籤。', DRAW_BLOCK_RESULTS[outcome].en + ': not this one. Draw again.'); action = bilingual('重新抽籤', 'Draw again'); }
  }
  setText('draw-result', result);
  const button = el('draw-action');
  button.textContent = action;
  button.disabled = state.draw.busy;
  const faces = outcome ? DRAW_BLOCK_RESULTS[outcome].faces : ['flat', 'round'];
  [...el('draw-blocks').children].forEach((block, index) => { block.dataset.face = faces[index]; });
}
async function animateNode(node, className, ms) {
  if (reduceMotion()) return;
  node.classList.remove(className);
  void node.offsetWidth;
  node.classList.add(className);
  await wait(ms);
  node.classList.remove(className);
}
el('draw-action')?.addEventListener('click', async () => {
  const draw = state.draw;
  if (draw.busy) return;
  if (draw.step === 0) { draw.step = 1; draw.outcome = null; return renderDraw(); }
  if ((draw.step === 1 || draw.step === 3) && !draw.outcome) {
    draw.busy = true; renderDraw();
    await animateNode(el('draw-blocks'), 'throwing', 650);
    draw.outcome = throwDrawBlocks(); draw.busy = false;
    return renderDraw();
  }
  if (draw.step === 1) {
    if (draw.outcome === 'sheng') { draw.step = 2; draw.lot = null; }
    draw.outcome = null;
    return renderDraw();
  }
  if (draw.step === 2 && !draw.lot) {
    if (!(await catalogReady)) return;
    draw.busy = true; renderDraw();
    await animateNode(el('draw-tube'), 'shaking', 720);
    draw.lot = state.catalog[Math.floor(Math.random() * state.catalog.length)];
    el('draw-tube').classList.add('drawn');
    draw.busy = false;
    return renderDraw();
  }
  if (draw.step === 2) { draw.step = 3; draw.outcome = null; return renderDraw(); }
  if (draw.step === 3) {
    if (draw.outcome === 'sheng') { setCurrent(draw.lot); return go('poem', draw.lot.number); }
    draw.step = 2; draw.lot = null; draw.outcome = null; el('draw-tube').classList.remove('drawn');
    return renderDraw();
  }
});
el('draw-restart')?.addEventListener('click', () => {
  state.draw = { step: 0, outcome: null, lot: null, busy: false };
  el('draw-tube').classList.remove('drawn');
  renderDraw();
  el('draw-action').focus();
});

/* ---------- 參 · Culture (moon-block demo + fortune poem quiz) ---------- */
const firstSentence = text => (text.match(/^.*?[.!?](\s|$)/) || [text])[0].trim();
function newQuiz() {
  if (!state.catalog.length) return;
  const picks = shuffle(state.catalog).slice(0, 4);
  state.quiz = { answer: picks[0], options: shuffle(picks), chosen: null };
}
function renderQuiz() {
  if (!state.catalog.length) return;
  if (!state.quiz) newQuiz();
  const { answer, options, chosen } = state.quiz;
  setText('quiz-score', state.score.total ? bilingual('答對 ' + state.score.right + ' / ' + state.score.total + ' 題', state.score.right + ' of ' + state.score.total + ' correct') : '');
  setText('quiz-question', bilingual('這首籤詩的籤題是哪一個？', 'Which verse goes with this story?'));
  el('quiz-prompt').lang = uiLang();
  el('quiz-prompt').className = 'quiz-prompt' + (isEn() ? ' quiz-story' : '');
  el('quiz-prompt').textContent = isEn() ? firstSentence(answer.cultural_note_en) : answer.original_zh.join('\n');
  el('quiz-options').setAttribute('aria-label', bilingual('選項', 'Answers'));
  el('quiz-options').replaceChildren(...options.map(option => {
    const correct = option === answer;
    const cls = chosen ? (correct ? 'correct' : option === chosen ? 'wrong' : '') : '';
    return make('button', {
      type: 'button', class: 'quiz-option ' + cls, lang: uiLang(), disabled: !!chosen,
      text: isEn() ? option.translation_en[0] : option.title_zh,
      onclick: () => {
        state.quiz.chosen = option;
        state.score.total++;
        if (correct) state.score.right++;
        renderQuiz();
      },
    });
  }));
  const feedback = el('quiz-feedback');
  feedback.hidden = !chosen;
  el('quiz-read').hidden = !chosen;
  if (chosen) {
    const right = chosen === answer;
    feedback.className = 'quiz-feedback ' + (right ? 'correct' : 'wrong');
    feedback.replaceChildren(
      make('p', { class: 'quiz-verdict', text: right ? bilingual('答對了！', 'Correct!') : bilingual('答案是「' + answer.title_zh + '」', 'The answer is lot ' + answer.number + '.') }),
      make('p', { lang: uiLang(), text: isEn() ? answer.plain_meaning_en : answer.allusion_summary_zh }),
    );
  }
}
el('quiz-next')?.addEventListener('click', () => { newQuiz(); renderQuiz(); el('quiz-options').querySelector('button')?.focus(); });
el('quiz-read')?.addEventListener('click', () => { const poem = state.quiz?.answer; if (!poem) return; setCurrent(poem); go('poem', poem.number); });
function renderCulture() {
  renderTossResult();
  renderQuiz();
}

/* ---------- Culture · Interactive moon-block demo (no AI, educational only) ---------- */
let lastToss = null;
function renderTossResult() {
  if (!lastToss) return;
  const info = {
    divine: {
      title: bilingual('聖筊（一平一凸）', 'Divine Sign (Flat + Convex)'),
      desc: bilingual('在廟裡代表「允許賜籤」或「確認為此籤號」（確認籤號需連擲三次聖筊）。',
        'At the temple, this means permission is granted—or a lot is confirmed (three in a row confirm a lot number).'),
    },
    smile: {
      title: bilingual('笑筊（兩平面）', 'Smile Sign (Two Flat Sides)'),
      desc: bilingual('在廟裡代表尚未決定或問題不夠明確，通常會重新稟告問題或重抽籤枝。',
        'At the temple, this means undecided or unclear—visitors usually restate their question or draw again.'),
    },
    negative: {
      title: bilingual('陰筊（兩凸面）', 'Negative Sign (Two Convex Sides)'),
      desc: bilingual('在廟裡代表今日不允求籤，或抽到的籤號並非所賜（需放回重抽）。',
        'At the temple, this means not granted today, or that the drawn lot is not the right one.'),
    },
  }[lastToss];
  el('jiaobei-result').replaceChildren(
    make('strong', { text: info.title }),
    make('p', { text: info.desc }),
  );
}
let tossing = false;
el('toss-blocks')?.addEventListener('click', async () => {
  if (tossing) return;
  tossing = true;
  const button = el('toss-blocks');
  const pair = el('jiaobei-pair');
  button.disabled = true;
  if (!reduceMotion()) {
    pair.classList.remove('tossing');
    void pair.offsetWidth;
    pair.classList.add('tossing');
    await new Promise(resolve => setTimeout(resolve, 500));
    pair.classList.remove('tossing');
  }
  const a = Math.random() < 0.5 ? 'flat' : 'convex';
  const b = Math.random() < 0.5 ? 'flat' : 'convex';
  const [first, second] = pair.querySelectorAll('.block');
  first.className = 'block ' + a;
  second.className = 'block ' + b;
  lastToss = a !== b ? 'divine' : a === 'flat' ? 'smile' : 'negative';
  renderTossResult();
  button.disabled = false;
  tossing = false;
});

/* ---------- Language ---------- */
function setLanguage(language, rerender = true) {
  document.documentElement.lang = language;
  el('zhBtn').setAttribute('aria-pressed', String(language !== 'en'));
  el('enBtn').setAttribute('aria-pressed', String(language === 'en'));
  // Existing AI results are kept; switching language never triggers a new API call.
  if (rerender && state.stage) renderStage();
}
el('zhBtn').addEventListener('click', () => setLanguage('zh-Hant'));
el('enBtn').addEventListener('click', () => setLanguage('en'));

/* ---------- Page 02 · Selection ---------- */
function renderSelect() {
  const pick = state.pending;
  el('lot-search').placeholder = bilingual('輸入 1–100、籤題或詩句關鍵字', 'Search 1–100, title, or verse');
  if (pick && !el('lot-search').value) el('lot-range').value = String(Math.floor((pick.number - 1) / 10) * 10 + 1);
  renderLots();
  renderPick();
}
function renderLots() {
  const rawQuery = el('lot-search').value.trim();
  const query = normalizeSearch(rawQuery);
  const start = Number(el('lot-range').value || 1);
  const matches = state.catalog.filter(record => query
    ? /^\d+$/.test(query) ? record.number === Number(query)
      : normalizeSearch(record.title_zh + (record.title_aliases || []).join('') + record.original_zh.join('') + record.translation_en.join(' ')).includes(query)
    : record.number >= start && record.number < start + 10);
  if (matches.length) {
    el('lots').replaceChildren(...matches.map(record => make('button', {
      class: 'lot', type: 'button', 'data-lot': record.number, title: record.title_zh, text: numberLabel(record.number),
      'aria-label': bilingual('第 ' + record.number + ' 首：', 'Lot ' + record.number + ': ') + record.title_zh,
      'aria-pressed': String(state.pending?.number === record.number),
      onclick: () => { state.pending = record; renderLots(); renderPick(); },
    })));
  } else {
    el('lots').replaceChildren(make('div', { class: 'lots-empty' },
      make('p', { text: bilingual('找不到符合「' + rawQuery + '」的籤詩。可試著輸入 1–100 的籤號、籤題或詩句關鍵字。',
        'No poems match “' + rawQuery + '”. Try a lot number (1–100), title, or keyword from the verse.') }),
      make('button', { type: 'button', class: 'secondary', text: bilingual('清除搜尋', 'Clear search'),
        onclick: () => { el('lot-search').value = ''; renderLots(); el('lot-search').focus(); } }),
    ));
  }
  setText('lot-count', query
    ? bilingual('找到 ' + matches.length + ' 首', matches.length + ' matching poem' + (matches.length === 1 ? '' : 's'))
    : bilingual('第 ' + start + '–' + Math.min(start + 9, state.catalog.length) + ' 首 · 共 ' + state.catalog.length + ' 首',
      'Lots ' + start + '–' + Math.min(start + 9, state.catalog.length) + ' of ' + state.catalog.length));
}
function renderPick() {
  const pick = state.pending, box = el('pick-preview'), confirm = el('confirm-lot');
  box.classList.toggle('chosen', !!pick);
  if (!pick) {
    box.replaceChildren(make('p', { class: 'hint', text: bilingual('尚未選擇籤號。請從左側選擇，或輸入籤紙上的號碼。', 'No lot selected yet. Choose one, or type the number on your slip.') }));
    confirm.disabled = true;
    confirm.textContent = bilingual('請先選擇籤號', 'Choose a lot first');
    return;
  }
  box.replaceChildren(
    make('p', { class: 'eyebrow', text: bilingual('已選擇', 'Selected') }),
    make('p', { class: 'pick-number', text: numberLabel(pick.number) }),
    make('p', { class: 'pick-title', lang: 'zh-Hant', text: pick.title_zh }),
    make('p', { class: 'pick-line', lang: 'zh-Hant', text: pick.original_zh[0] + '……' }),
    isEn() ? make('p', { class: 'hint', lang: 'en', text: pick.translation_en[0] }) : null,
  );
  confirm.disabled = false;
  confirm.textContent = bilingual('確認第 ' + pick.number + ' 首，開始閱讀 →', 'Confirm lot ' + pick.number + ' and read →');
}
el('lot-search').addEventListener('input', renderLots);
el('lot-search').addEventListener('keydown', event => {
  if (event.key !== 'Enter') return;
  const buttons = el('lots').querySelectorAll('button.lot');
  if (buttons.length === 1) {
    event.preventDefault();
    const record = findPoem(Number(buttons[0].dataset.lot));
    if (record) { state.pending = record; renderLots(); renderPick(); el('confirm-lot').focus(); }
  }
});
el('lot-range').addEventListener('change', () => { el('lot-search').value = ''; renderLots(); });
el('confirm-lot').addEventListener('click', () => {
  if (!state.pending) return;
  setCurrent(state.pending);
  go('poem', state.pending.number);
});
let drawing = false;
async function drawRandom() {
  if (drawing || !state.catalog.length) return;
  drawing = true;
  el('draw').disabled = true;
  const tube = el('tube');
  tube.classList.remove('drawn');
  if (!reduceMotion()) {
    tube.classList.add('shaking');
    await new Promise(resolve => setTimeout(resolve, 720));
    tube.classList.remove('shaking');
  }
  const choices = state.catalog.filter(record => record !== state.pending);
  state.pending = choices[Math.floor(Math.random() * choices.length)];
  tube.classList.add('drawn');
  el('lot-search').value = '';
  renderSelect();
  el('draw').disabled = false;
  drawing = false;
  el('confirm-lot').focus({ preventScroll: true });
}
el('draw').addEventListener('click', drawRandom);

/* ---------- Page 03 · Cultural interpretation (database only) ---------- */
function termEntries(record) {
  const terms = [];
  for (const figure of record.figures || []) terms.push({ id: 'figure:' + figure, label: figure, kind: 'figure' });
  for (const story of record.related_allusions || []) terms.push({ id: 'story:' + story, label: story, kind: 'story' });
  const lexical = record.grounded_translation?.payload?.lexical_notes;
  if (lexical) terms.push({ id: 'term:' + lexical.term_zh, label: lexical.term_zh, kind: 'term', note: lexical });
  return terms;
}
function renderPoem() {
  const record = state.current;
  if (!record) return;
  setText('poem-heading', bilingual('第 ' + record.number + ' 首 · ', 'Lot ' + record.number + ' · ') + record.title_zh);
  setText('slip-number', numberLabel(record.number));
  const title = el('slip-title');
  title.textContent = record.title_zh;
  title.lang = 'zh-Hant';
  title.setAttribute('aria-expanded', String(state.openTerm === 'title'));
  title.setAttribute('aria-label', bilingual('籤題「' + record.title_zh + '」，點選查看典故', 'Title ' + record.title_zh + ': show the story behind it'));
  const level = record.fortune_level;
  setText('slip-grade', level
    ? bilingual('傳統等級：' + level, 'Traditional grade: ' + level + (record.fortune_level_en && record.fortune_level_en !== level ? ' (' + record.fortune_level_en + ')' : ''))
    : bilingual('來源未列傳統等級', 'No traditional grade listed in the source'));
  renderVerse(record);
  renderTerms(record);
  const official = record.verification.evidence_tier === 'official_journal';
  setText('evidence-label', official
    ? bilingual('籤文：已核對龍山寺官方季刊', 'Verse: checked against the official temple journal')
    : bilingual('籤文：民間轉錄比對 · 待廟方原件覆核', 'Verse: compared transcriptions · temple-original review pending'));
  const edit = record.grounded_translation?.payload.editorial_revision || record.editorial_revision;
  el('poem-uncertainty').hidden = !edit?.provisional;
  setText('poem-uncertainty', edit?.provisional ? bilingual('暫譯提醒：' + edit.uncertainty_note_zh, 'Provisional translation: ' + edit.uncertainty_note_en) : '');
  renderPanels(record);
  selectTab(state.tab, false);
}
function renderVerse(record) {
  el('verse').replaceChildren(...record.original_zh.map((line, index) => {
    const open = state.openLine === index;
    const detailId = 'verse-detail-' + index;
    const button = make('button', {
      type: 'button', class: 'verse-line', 'aria-expanded': String(open), 'aria-controls': detailId,
      onclick: () => { state.openLine = open ? null : index; renderVerse(record); el('verse').querySelectorAll('.verse-line')[index].focus(); },
    }, make('span', { class: 'verse-zh', lang: 'zh-Hant', text: line }),
    isEn() ? make('span', { class: 'verse-en', lang: 'en', text: record.translation_en[index] }) : null);
    const basis = record.grounded_translation?.payload.line_basis?.[index];
    const detail = open ? make('div', { class: 'verse-detail', id: detailId },
      isEn()
        ? make('p', { lang: 'en', text: basis?.rationale_en ? basis.rationale_en : record.translation_en[index] })
        : make('p', { lang: 'zh-Hant', text: '白話：' + record.line_meanings_zh[index] }),
      isEn() ? make('p', { lang: 'en', text: 'Closer wording: ' + (record.close_translation_en || record.translation_en)[index] }) : null,
      isEn() ? make('p', { class: 'hint', lang: 'zh-Hant', text: 'Chinese reference: ' + record.line_meanings_zh[index] }) : null,
      make('p', { class: 'hint', text: bilingual('本站編輯整理，非廟方解釋。', 'Editorial note, not the temple’s interpretation.') }),
    ) : null;
    return make('li', {}, button, detail);
  }));
}
function renderTerms(record) {
  const terms = termEntries(record);
  el('term-chips').replaceChildren(...(terms.length ? [make('span', { class: 'hint', text: bilingual('典故與意象：', 'Names and images:') })] : []),
    ...terms.map(term => make('button', {
      type: 'button', class: 'term-chip', lang: 'zh-Hant', text: term.label, 'aria-controls': 'term-panel', 'aria-expanded': String(state.openTerm === term.id),
      onclick: () => toggleTerm(term.id),
    })));
  const panel = el('term-panel');
  const active = state.openTerm === 'title' ? { id: 'title', label: record.title_zh, kind: 'title' } : terms.find(term => term.id === state.openTerm);
  panel.hidden = !active;
  if (!active) { panel.replaceChildren(); return; }
  if (active.kind === 'term') {
    const note = active.note;
    panel.replaceChildren(
      make('h4', { lang: 'zh-Hant', text: note.term_zh + (note.locked_english ? ' · ' + note.locked_english : '') }),
      make('p', { lang: 'zh-Hant', text: (isEn() ? 'Chinese dictionary note: ' : '') + note.explanation_zh }),
      ...note.sources.map(url => link(url, bilingual('教育部辭典參考 ↗', 'Ministry of Education dictionary ↗'))),
      make('p', { class: 'hint', text: bilingual('詞義辨析參考教育部辭典，非廟方解釋。', 'Sense check using the Ministry of Education dictionary; not temple commentary.') }),
    );
    return;
  }
  const kindLabel = { title: bilingual('籤題典故', 'Title story'), figure: bilingual('籤題人物', 'Figure in the title'), story: bilingual('文章另引的故事', 'A separate story cited by the source') }[active.kind];
  panel.replaceChildren(
    make('h4', {}, make('span', { lang: 'zh-Hant', text: active.label }), make('span', { class: 'hint', text: ' · ' + kindLabel })),
    make('p', { lang: isEn() ? 'en' : 'zh-Hant', text: isEn() ? record.cultural_note_en : record.allusion_summary_zh }),
    make('p', { class: 'hint', text: bilingual('出處：', 'Source: ') + bilingual(record.source.citation_zh, record.source.citation_en) }),
    make('p', { class: 'hint', text: bilingual('典故是文化敘事，不代表個人的未來。', 'A traditional story is a cultural narrative, not a description of your future.') }),
  );
}
function toggleTerm(id) {
  state.openTerm = state.openTerm === id ? null : id;
  renderTerms(state.current);
  el('slip-title').setAttribute('aria-expanded', String(state.openTerm === 'title'));
}
el('slip-title').addEventListener('click', () => toggleTerm('title'));

function renderPanels(record) {
  const en = isEn();
  // Meaning
  setText('plain-meaning', en ? record.plain_meaning_en : record.plain_meaning_zh);
  el('guide-reflections').replaceChildren(...(en ? record.reflections_en : record.reflections_zh).map(text => make('li', { text })));
  // Lines
  const lineBases = record.grounded_translation?.payload?.line_basis || [];
  el('line-meanings').replaceChildren(...record.original_zh.map((line, index) => {
    const rationale = lineBases[index]?.rationale_en;
    return en
      ? make('div', {},
        make('dt', { lang: 'zh-Hant', text: line }),
        make('dd', { class: 'line-en', lang: 'en', text: record.translation_en[index] }),
        rationale ? make('dd', { lang: 'en', text: rationale }) : null,
      )
      : make('div', {},
        make('dt', { lang: 'zh-Hant', text: line }),
        make('dd', { lang: 'zh-Hant', text: record.line_meanings_zh[index] }),
        make('dd', { class: 'line-en', lang: 'en', text: record.translation_en[index] }),
      );
  }));
  // Story and imagery
  setText('guide-allusion', en ? record.cultural_note_en : record.allusion_summary_zh);
  el('guide-allusion').lang = en ? 'en' : 'zh-Hant';
  setText('guide-allusion-alt', '');
  setText('official-commentary', record.temple_commentary_summary_zh
    ? bilingual('官方季刊摘要：' + record.temple_commentary_summary_zh, 'Official journal note (original Chinese): ' + record.temple_commentary_summary_zh) : '');
  // English
  setText('translation', record.translation_en.join('\n'));
  const close = record.close_translation_en || record.translation_en;
  const same = close.join('\n') === record.translation_en.join('\n');
  setText('close-translation', close.join('\n'));
  setText('close-note', same
    ? bilingual('本籤兩種譯法目前一致。', 'Both renderings currently match for this lot.')
    : bilingual('較早的逐詞對照初稿，供比較用字與意象；以左側語境轉譯為主要版本。', 'An earlier close-reading draft for comparing words and images. The in-context version is the primary reading.'));
  renderGroundedTranslation(record);
  // Traditional
  setText('traditional-explanation', record.traditional_explanation);
  setText('traditional-provenance', bilingual('傳統「解」轉錄自民間網站「知籤意」，尚未逐首核對廟方原件；吉凶措辭屬傳統文化脈絡，不是預測或實際指示。',
    'Traditional commentary transcribed from the independent site Pdways and not yet checked against every temple original. Its wording belongs to tradition; it is not a prediction or practical instruction.'));
  setText('grade-note', record.fortune_level
    ? bilingual('等級「' + record.fortune_level + '」：' + (record.fortune_level_note || '屬傳統分類，不代表未來機率。'), 'Grade "' + record.fortune_level + '" is a traditional label, not a probability or a promised outcome.')
    : bilingual('來源未列等級，本站不推測。', 'No grade appears in the source; none is inferred.'));
  // Sources and review status
  const edit = record.grounded_translation?.payload.editorial_revision || record.editorial_revision;
  const rows = [
    [bilingual('籤文', 'Verse'), record.verification.evidence_tier === 'official_journal'
      ? bilingual('已核對官方季刊圖版（' + record.verification.date + '）', 'Checked against official journal facsimile (' + record.verification.date + ')')
      : bilingual('民間轉錄比對，待廟方原件覆核', 'Compared transcriptions; temple-original review pending')],
    [bilingual('白話與典故', 'Plain reading & story'), bilingual('本站編輯初稿，非廟方背書', 'Editorial draft, not endorsed by the temple')],
    [bilingual('傳統籤解', 'Traditional'), bilingual('民間轉錄（知籤意）', 'Secondary transcription (Pdways)')],
    [bilingual('英文', 'English'), (edit?.provisional ? bilingual('暫譯 · ', 'Provisional · ') : '') + bilingual('AI 編輯修訂，真人雙語與解籤者覆核待完成', 'AI editorial revision; human bilingual and practitioner review pending')],
    [bilingual('廟方授權', 'Temple endorsement'), bilingual('無', 'None')],
  ];
  el('review-status').replaceChildren(...rows.flatMap(([term, value]) => [make('dt', { text: term }), make('dd', { text: value })]));
  setText('source-citation', bilingual(record.source.citation_zh, record.source.citation_en));
  el('source-links').replaceChildren(...record.sources.map(source => make('li', {}, link(source.url, bilingual(source.title_zh, source.title_en) + ' ↗'))));
  setText('text-notes', bilingual(record.text_notes || '', record.text_notes_en || ''));
  if (state.tab === 'traditional') showPractitionerQuotes();
  if (el('references-details').open) showTranslationReferences();
}

function renderGroundedTranslation(record) {
  const translation = record.grounded_translation;
  const edit = translation?.payload.editorial_revision || record.editorial_revision;
  setText('grounded-status', translation
    ? edit
      ? bilingual('英文編輯修訂稿 · ' + (edit.provisional ? '暫譯，中文原義待核 · ' : '') + '真人雙語與解籤者覆核待完成', 'English editorial revision · ' + (edit.provisional ? 'Provisional; Chinese sense unverified · ' : '') + 'Human bilingual and practitioner review pending')
      : bilingual('中文錨點轉譯初稿 · 自動檢查通過 · 雙語與解籤者人工覆核待完成', 'Chinese-grounded draft · Automated check passed · Bilingual and practitioner review pending')
    : bilingual('英文編輯初稿 · 真人雙語覆核待完成（目前未連線翻譯資料庫）', 'English editorial draft · Human bilingual review pending (translation database not connected)'));
  el('translation-uncertainty').hidden = !edit?.provisional;
  setText('translation-uncertainty', edit?.provisional ? bilingual(edit.uncertainty_note_zh, edit.uncertainty_note_en) : '');
  setText('grounded-source-note', record.source_note_en || '');
  const items = [];
  if (translation) {
    for (const basis of translation.payload.line_basis) {
      items.push(make('p', { text: isEn()
        ? basis.line + '. ' + basis.rationale_en + ' (' + basis.basis_zh + ')'
        : basis.line + '. ' + basis.basis_zh + ' — ' + basis.rationale_en }));
    }
    for (const topic of translation.payload.topics_en) {
      items.push(make('p', { text: isEn()
        ? topic.label_en + ': no topic-specific verdict in the source; none inferred.'
        : topic.topic_zh + ' · ' + topic.label_en + '：原資料無此項的個別吉凶說明，不推測。' }));
    }
    const sourceCheck = edit?.source_check || record.translation_source_check;
    if (sourceCheck) {
      items.push(make('p', { text: bilingual('原件與典故查核：' + sourceCheck.finding_zh, 'Source and allusion check: ' + sourceCheck.finding_en) }));
      if (sourceCheck.unresolved_reason_zh) items.push(make('p', { text: bilingual('核對限制：' + sourceCheck.unresolved_reason_zh, 'Limits: ' + sourceCheck.unresolved_reason_en) }));
    }
    const note = translation.payload.lexical_notes;
    if (note) {
      items.push(make('p', { text: bilingual(note.explanation_zh, note.term_zh + ': ' + (note.locked_english || 'A traditional image; see the Chinese dictionary sources for its historical usage.')) }));
      for (const url of note.sources) items.push(link(url, bilingual('教育部詞義參考', 'Ministry of Education lexical reference')));
    }
    items.push(make('p', { class: 'hint quote-id', text: 'Chinese anchor SHA-256: ' + translation.anchor_hash }));
  } else {
    record.line_meanings_zh.forEach((basis, index) => items.push(make('p', { text: (index + 1) + '. ' + basis })));
  }
  el('grounded-basis').replaceChildren(...items);
  el('translation-feedback-submit').disabled = !translation;
  setText('translation-feedback-status', translation ? '' : bilingual('翻譯資料庫未連線時無法回報。', 'Reporting needs the translation database.'));
}

/* Tabs: WAI-ARIA tabs with arrow-key navigation */
const tabs = () => [...document.querySelectorAll('#poem-tabs [role="tab"]')];
function selectTab(name, focus = true) {
  state.tab = name;
  for (const tab of tabs()) {
    const active = tab.dataset.tab === name;
    tab.setAttribute('aria-selected', String(active));
    tab.tabIndex = active ? 0 : -1;
    const panel = el(tab.getAttribute('aria-controls'));
    const wasHidden = panel.hidden;
    panel.hidden = !active;
    if (active && wasHidden && focus && !reduceMotion()) { panel.classList.remove('entering'); void panel.offsetWidth; panel.classList.add('entering'); }
    if (active && focus) {
      tab.focus();
      tab.scrollIntoView({ behavior: reduceMotion() ? 'auto' : 'smooth', inline: 'nearest', block: 'nearest' });
    }
  }
  if (name === 'traditional') showPractitionerQuotes();
}
for (const tab of tabs()) tab.addEventListener('click', () => selectTab(tab.dataset.tab));
el('poem-tabs').addEventListener('keydown', event => {
  const list = tabs(), index = list.findIndex(tab => tab.dataset.tab === state.tab);
  const next = { ArrowRight: index + 1, ArrowLeft: index - 1, Home: 0, End: list.length - 1 }[event.key];
  if (next === undefined) return;
  event.preventDefault();
  selectTab(list[(next + list.length) % list.length].dataset.tab);
});
el('references-details').addEventListener('toggle', () => { if (el('references-details').open) showTranslationReferences(); });

el('translation-feedback-form').addEventListener('submit', async event => {
  event.preventDefault();
  const translation = state.current?.grounded_translation, number = state.current?.number;
  if (!translation || el('translation-feedback-submit').disabled) return;
  el('translation-feedback-submit').disabled = true;
  try {
    const response = await fetch('/api/translation-feedback', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ poemNumber: number, translationId: translation.id, category: el('translation-feedback-category').value }) });
    if (!response.ok) throw new Error();
    if (state.current?.number === number) setText('translation-feedback-status', bilingual('已記錄這個版本的問題分類，供後續審核。', 'This version’s issue category has been recorded for review.'));
  } catch {
    if (state.current?.number === number) setText('translation-feedback-status', bilingual('回報未送出，請稍後再試。', 'The report could not be saved. Please try again.'));
  } finally { el('translation-feedback-submit').disabled = !state.current?.grounded_translation; }
});

async function showTranslationReferences() {
  const number = state.current.number;
  el('translation-references').replaceChildren();
  el('translation-audit').replaceChildren();
  setText('translation-status', bilingual('正在讀取英文參考資料…', 'Loading English references…'));
  try {
    if (!translationRequests.has(number)) {
      translationRequests.set(number, fetch('/api/translation-references?poemNumber=' + number).then(async response => {
        if (!response.ok) throw new Error();
        return response.json();
      }).catch(error => { translationRequests.delete(number); throw error; }));
    }
    const data = await translationRequests.get(number);
    if (state.current?.number !== number) return;
    setText('translation-coverage', bilingual(
      '查核 ' + data.checkedAt + '：知籤意 100/100 首四句相符；吉祥寶聚寺 1/100 首正簡轉換後相符；另收錄第 14 首學術註解。',
      'Checked ' + data.checkedAt + ': Pdways 100/100 four-line matches; BW Monastery 1/100 after script conversion; plus an academic note for lot 14.'));
    setText('translation-status', bilingual('第 ' + number + ' 首 · ' + data.references.length + ' 則可追溯短摘錄', 'Lot ' + number + ' · ' + data.references.length + ' attributable excerpt(s)'));
    const kinds = {
      independent_translation: bilingual('民間英譯參考 · 專業雙語審校未確認', 'Independent translation · Professional bilingual review unverified'),
      monastery_translation: bilingual('他寺出版的英文解說 · 非龍山寺審定', 'Monastery-published explanation · Not Lungshan-approved'),
      academic_translation_note: bilingual('學術建議英譯註解 · 非廟方定譯', 'Proposed academic translation note · Not an official temple rendering'),
    };
    el('translation-references').replaceChildren(...data.references.map(row => make('article', { class: 'practitioner-quote' },
      make('p', { class: 'evidence-label', text: kinds[row.source_kind] }),
      make('blockquote', { lang: 'en', text: row.excerpt_en }),
      make('p', { text: bilingual(row.note_zh, row.note_en) }),
      make('p', { class: 'hint', text: row.excerpt_scope }),
      link(row.source_url, row.source_title),
      make('p', { class: 'hint', text: row.publisher + ' · ' + (row.match_status === 'exact' ? bilingual('四句逐字相符', 'Four-line character match') : bilingual('明列字形轉換後四句相符', 'Four-line match after documented glyph conversion')) }),
    )));
    const audit = data.audit;
    el('translation-audit').replaceChildren(
      make('p', { text: audit.pdways.title_matches
        ? bilingual('知籤意：四句與籤題相符；典故故事未作獨立核證，未匯入。', 'Pdways: all four lines and heading match; historical stories were not independently verified or imported.')
        : bilingual('知籤意：四句相符，籤題「' + audit.pdways.source_title_zh + '」與本站「' + audit.app_title_zh + '」不同；只採詩句短摘錄。', 'Pdways: four lines match, but the heading differs. Only a scoped line excerpt is admitted.') }),
      make('p', { text: audit.bw_monastery.four_lines_match_after_script_conversion
        ? bilingual('吉祥寶聚寺：正簡轉換後四句相符；僅採意象說明。', 'BW Monastery: four lines match after script conversion; only an imagery explanation is admitted.')
        : bilingual('吉祥寶聚寺：同號四句有異文，英文未加入本籤 RAG。', 'BW Monastery: the same-number verse differs; its English is excluded from this lot’s RAG.') }),
      make('p', { class: 'translation', lang: 'zh-Hant', text: audit.bw_monastery.source_original_zh.join('\n') }),
      link(audit.bw_monastery.chinese_url, bilingual('查看該寺原文', 'View the monastery’s Chinese source')),
    );
  } catch {
    if (state.current?.number === number) {
      setText('translation-status', bilingual('英文參考資料庫暫時無法讀取。', 'The English reference database is unavailable right now.'));
      setText('translation-coverage', '');
    }
  }
}

async function showPractitionerQuotes() {
  const number = state.current.number;
  el('practitioner-quotes').replaceChildren();
  setText('quote-status', bilingual('正在讀取原話資料庫…', 'Loading the quotation database…'));
  try {
    if (!quoteRequests.has(number)) {
      quoteRequests.set(number, fetch('/api/practitioner-quotes?poemNumber=' + number).then(async response => {
        if (!response.ok) throw new Error('Unavailable');
        return response.json();
      }).catch(error => { quoteRequests.delete(number); throw error; }));
    }
    const data = await quoteRequests.get(number);
    if (state.current?.number !== number) return;
    const count = data.coverage.reduce((sum, row) => sum + row.quote_count, 0);
    const lots = data.coverage.map(row => row.poem_number).join(bilingual('、', ', '));
    setText('quote-coverage', count
      ? bilingual('資料庫已收錄 ' + count + ' 則經原頁核對的公開著作短引述，對應第 ' + lots + ' 首。尚未收錄團隊訪談逐字稿。',
        'The database holds ' + count + ' source-checked published excerpts, covering lots ' + lots + '. No team interview transcripts have been collected.')
      : bilingual('資料庫目前沒有可顯示的解籤者原話。', 'The database currently has no practitioner quotations to show.'));
    setText('quote-status', data.quotes.length ? bilingual('第 ' + number + ' 首 · 已核對原文', 'Lot ' + number + ' · Original wording checked') : bilingual(
      '第 ' + number + ' 首尚未收錄可核對的解籤者原話；AI 不能據此聲稱有專家引述。',
      'No verified practitioner quotation is recorded for lot ' + number + '. AI cannot claim an expert quotation for this lot.'));
    el('practitioner-quotes').replaceChildren(...data.quotes.map(row => make('article', { class: 'practitioner-quote' },
      make('p', { class: 'evidence-label', text: row.source_kind === 'published_authored_excerpt'
        ? bilingual('公開著作原文摘錄 · 非訪談逐字稿', 'Published authored excerpt · Not an interview transcript')
        : bilingual('有來源的訪談摘錄', 'Sourced interview excerpt') }),
      make('blockquote', { lang: 'zh-Hant', text: '「' + row.quote_zh + '」' }),
      make('p', { text: row.author_zh + ' · ' + bilingual(row.role_zh, row.role_en) }),
      make('p', { lang: 'en', text: row.translation_en + ' (Editorial translation; bilingual review pending.)' }),
      make('p', { text: bilingual(row.context_zh, row.context_en) }),
      link(row.source_url, row.source_title + bilingual(' · 紙本第 ', ' · Printed p.') + row.printed_page + ' / PDF p.' + row.pdf_page),
      make('p', { class: 'hint', text: bilingual('出版：', 'Published: ') + row.publication_month + bilingual(' · 原頁查核：', ' · Source checked: ') + row.verified_at }),
      link(row.role_source_url, bilingual('核對作者的解籤者身分', 'Check the author’s practitioner role')),
      make('p', { class: 'hint quote-id', text: 'ID: ' + row.id }),
    )));
  } catch {
    if (state.current?.number === number) {
      setText('quote-status', bilingual('原話資料庫暫時無法讀取。', 'The quotation database is unavailable right now.'));
      setText('quote-coverage', '');
    }
  }
}

/* ---------- Page 04 · AI reflection ---------- */
const SITUATIONS = {
  general: [['decision', '做決定', 'Making a decision'], ['people', '人際相處', 'Getting along with people'], ['direction', '方向迷惘', 'Unsure of direction']],
  relationship: [['seeking', '尋找對象', 'Looking for a partner'], ['dating', '交往中', 'In a relationship'], ['repair', '關係修復', 'Repairing a relationship'], ['family', '家人關係', 'Family']],
  career: [['job_search', '求職', 'Looking for a job'], ['job_change', '轉職', 'Changing jobs'], ['promotion', '升遷', 'Seeking promotion'], ['work_pressure', '工作壓力', 'Pressure at work']],
  study: [['exam', '考試', 'Exams'], ['thesis', '論文或報告', 'Thesis or report'], ['field_choice', '選擇科系', 'Choosing a field'], ['motivation', '學習動機', 'Motivation']],
  wealth: [['budgeting', '日常收支', 'Everyday budgeting'], ['income', '工作收入', 'Income from work'], ['business_idea', '創業構想', 'A business idea']],
  health: [['self_wellbeing', '自己的身心', 'My own wellbeing'], ['caregiving', '照顧家人', 'Caring for family'], ['routine', '作息與休息', 'Routine and rest']],
};
const FEELINGS = [['calm', '平靜', 'Calm'], ['anxious', '不安', 'Anxious'], ['confused', '困惑', 'Confused'], ['hopeful', '期待', 'Hopeful']];
const formValue = name => document.querySelector('input[name="' + name + '"]:checked')?.value || '';
function chip(name, value, zh, en, checked) {
  return make('label', { class: 'chip' }, make('input', { type: 'radio', name, value, checked }),
    make('span', {}, isEn() ? (en || zh) : zh));
}
function renderSituations(keep = true) {
  const topic = formValue('topic') || 'general';
  const previous = keep ? formValue('situation') : '';
  const options = SITUATIONS[topic] || [];
  el('situation-chips').replaceChildren(
    chip('situation', '', bilingual('不指定', 'Not specified'), null, !options.some(([value]) => value === previous)),
    ...options.map(([value, zh, en]) => chip('situation', value, zh, en, value === previous)));
  setText('topic-note', {
    health: bilingual('健康主題僅提供文化與反思，不提供醫療判斷；身體或心理不適請尋求醫療專業協助。', 'Health readings offer cultural reflection only, never medical judgement. If you feel unwell, please seek professional care.'),
    wealth: bilingual('財務主題僅提供反思，不提供投資、借貸或其他財務決策建議。', 'Money readings offer reflection only, not investment, borrowing or other financial advice.'),
  }[topic] || '');
}
function renderFeelings() {
  const previous = formValue('feeling');
  el('mood-chips').replaceChildren(chip('feeling', '', bilingual('不指定', 'Not specified'), null, !previous),
    ...FEELINGS.map(([value, zh, en]) => chip('feeling', value, zh, en, value === previous)));
}
el('topic-chips').addEventListener('change', () => renderSituations(false));
function updateCount() {
  const length = el('question').value.length;
  setText('question-count', bilingual('已輸入 ' + length + ' / 500 字', length + ' / 500 characters') + (length >= 450 ? bilingual('，接近上限', ' · near the limit') : ''));
}
el('question').addEventListener('input', updateCount);
function clearPersonalInput() {
  el('question').value = '';
  for (const name of ['situation', 'feeling']) {
    const none = document.querySelector('input[name="' + name + '"][value=""]');
    if (none) none.checked = true;
  }
  el('consent').checked = false;
  updateCount();
}
el('clear-question').addEventListener('click', () => {
  clearPersonalInput();
  showReflectStatus(bilingual('已清除個人問題與選填情境。', 'Your question and optional context have been cleared.'));
  el('question').focus();
});

async function getHealth() {
  if (state.health && Date.now() - state.healthAt < 60000) return state.health;
  try {
    const response = await fetch('/api/health', { cache: 'no-store' });
    if (!response.ok) throw new Error();
    state.health = await response.json();
    state.healthAt = Date.now();
  } catch { state.health = null; }
  return state.health;
}
function renderReflect() {
  const record = state.current;
  if (!record) return;
  if (!el('situation-chips').children.length) renderSituations(); else {
    // Re-render chip labels in the current language while keeping choices.
    renderSituations(true);
  }
  renderFeelings();
  updateCount();
  setText('recap-label', bilingual('第 ' + record.number + ' 首', 'Lot ' + record.number));
  setText('recap-title', record.title_zh);
  setText('recap-verse', record.original_zh.join('\n'));
  setText('recap-english', isEn() ? record.translation_en.join('\n') : '');
  setInterpretLabel();
  if (!state.inflight) el('interpret').disabled = false;
  checkAvailability();
}
function setInterpretLabel() {
  setText('interpret-label', state.inflight
    ? bilingual('AI 正在產生反思…', 'AI is preparing your reflection…')
    : bilingual('確認送出，產生 AI 反思', 'Confirm and generate AI reflection'));
}
function dbModeButton() {
  return make('button', { type: 'button', class: 'secondary', onclick: () => { go('poem'); },
    text: bilingual('改用資料庫閱讀模式', 'Use the database reading instead') });
}
async function checkAvailability() {
  const notice = el('ai-availability');
  const health = await getHealth();
  if (state.stage !== 'reflect') return;
  let message = '';
  if (health?.llm && health.llm !== 'configured') message = bilingual('AI 解讀服務尚未設定，目前無法送出。你仍可閱讀資料庫中的白話、典故與英文轉譯。', 'The AI reading service is not configured, so nothing can be sent. You can still read the plain-language meaning, story and English translation from the database.');
  else if (health?.aiBudget === 'reached') message = bilingual('本網站的 AI 示範額度已用完，目前無法送出。你仍可閱讀資料庫中的全部內容。', 'This site’s shared AI budget has been used up, so nothing can be sent. Everything in the database remains available.');
  notice.hidden = !message;
  notice.classList.toggle('with-action', !!message);
  notice.replaceChildren(...(message ? [make('span', { text: message }), dbModeButton()] : []));
  if (!state.inflight) el('interpret').disabled = !!message;
}
function showReflectStatus(message, { error = false, loading = false, fallback = false } = {}) {
  const box = el('reflect-status');
  box.hidden = !message;
  box.classList.toggle('error', error);
  box.replaceChildren(...(message ? [make('p', { class: loading ? 'loader' : '', text: message })] : []), ...(fallback ? [dbModeButton()] : []));
}
function requestKey(body) { return JSON.stringify(body); }

el('reflect-form').addEventListener('submit', async event => {
  event.preventDefault();
  const record = state.current;
  if (!record || state.inflight) return;
  if (!el('consent').checked) {
    showReflectStatus(bilingual('請先勾選「我了解以上內容，同意送出」。', 'Please tick “I understand and agree to send” first.'), { error: true });
    el('consent').focus();
    return;
  }
  const wait = Math.ceil((state.cooldownUntil - Date.now()) / 1000);
  if (wait > 0) {
    showReflectStatus(bilingual('請稍候 ' + wait + ' 秒再送出。', 'Please wait ' + wait + ' s before sending again.'), { error: true });
    return;
  }
  const language = isEn() ? 'en' : 'zh';
  const body = {
    systemId, poemNumber: record.number, question: el('question').value.trim(), topic: formValue('topic') || 'general',
    language, visitorType: formValue('depth') || 'local',
    situation: formValue('situation') || undefined, feeling: formValue('feeling') || undefined,
  };
  const key = requestKey(body);
  if (state.results.has(key)) {
    state.reading = { key, poemNumber: record.number, language, data: state.results.get(key), reused: true };
    showReflectStatus('');
    go('result', record.number);
    return;
  }
  state.inflight = true;
  const button = el('interpret');
  button.disabled = true;
  button.setAttribute('aria-busy', 'true');
  setInterpretLabel();
  const started = Date.now();
  const progress = () => showReflectStatus(bilingual(
    '處理中（' + Math.round((Date.now() - started) / 1000) + ' 秒）：檢索本籤資料 → 評估依據 → 必要時再檢索一次 → 撰寫反思。通常需要數十秒，請勿重複送出。',
    'Working (' + Math.round((Date.now() - started) / 1000) + ' s): retrieve this poem’s sources → check the evidence → search again if needed → write. This usually takes under a minute; please don’t resend.'), { loading: true });
  progress();
  const ticker = setInterval(progress, 1000);
  try {
    const response = await fetch('/api/interpret', {
      method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body), signal: AbortSignal.timeout(150000),
    });
    let data = {};
    try { data = await response.json(); } catch { data = {}; }
    if (!response.ok) throw Object.assign(new Error(data.error || 'HTTP_' + response.status), { retryAfter: data.retryAfter });
    state.results.set(key, data);
    state.reading = { key, poemNumber: record.number, language, data, reused: false };
    showReflectStatus('');
    if (state.stage === 'reflect' && state.current?.number === record.number) go('result', record.number);
    else { setText('app-status', bilingual('第 ' + record.number + ' 首的 AI 反思已完成。', 'The AI reflection for lot ' + record.number + ' is ready.')); updateSteps(); }
  } catch (error) {
    reportFailure(error);
  } finally {
    clearInterval(ticker);
    state.inflight = false;
    state.cooldownUntil = Date.now() + 5000;
    button.removeAttribute('aria-busy');
    setInterpretLabel();
    button.disabled = false;
    if (state.stage === 'reflect') checkAvailability();
  }
});
function reportFailure(error) {
  const code = error.name === 'TimeoutError' || error.name === 'AbortError' ? 'TIMEOUT' : error.message;
  const messages = {
    MODEL_NOT_CONFIGURED: bilingual('AI 解讀服務尚未設定。以下可改用資料庫閱讀模式。', 'The AI reading service is not configured. You can use the database reading instead.'),
    DEMO_BUDGET_REACHED: bilingual('本網站的 AI 示範額度已達上限。你仍可閱讀全部籤詩的白話、典故與英文轉譯。', 'This site has reached its shared AI budget. Every poem’s meaning, story and English translation remains available.'),
    BUDGET_UNAVAILABLE: bilingual('暫時無法確認 AI 額度，為避免超支已暫停送出。請稍後再試，或改用資料庫閱讀模式。', 'The AI budget could not be confirmed, so sending is paused to avoid overspending. Try later or use the database reading.'),
    RATE_LIMITED: bilingual('送出太頻繁了，請 ' + (error.retryAfter || 60) + ' 秒後再試。', 'Too many requests. Please try again in ' + (error.retryAfter || 60) + ' s.'),
    DUPLICATE_REQUEST: bilingual('相同的請求正在處理中，請等待結果，不需重複送出。', 'An identical request is already being processed. Please wait for it.'),
    EVIDENCE_CHECK_UNAVAILABLE: bilingual('資料評估暫時無法完成，請稍後再試。', 'The evidence check could not finish. Please try again later.'),
    TIMEOUT: bilingual('等待太久仍未完成。請稍後再試，或改用資料庫閱讀模式。', 'This took too long. Please try again later or use the database reading.'),
  };
  const offline = error instanceof TypeError;
  const message = messages[code] || (offline
    ? bilingual('連線失敗，請確認網路後再試。資料庫內容仍可閱讀。', 'Connection failed. Check your network and try again. The database reading is still available.')
    : bilingual('目前無法產生 AI 反思，請稍後再試。', 'The AI reflection is unavailable right now. Please try again later.'));
  if (code === 'RATE_LIMITED' && error.retryAfter) state.cooldownUntil = Date.now() + error.retryAfter * 1000;
  showReflectStatus(message, { error: true, fallback: !['RATE_LIMITED', 'DUPLICATE_REQUEST'].includes(code) });
  if (['MODEL_NOT_CONFIGURED', 'DEMO_BUDGET_REACHED'].includes(code)) state.healthAt = 0;
}

/* ---------- Page 05 · Result ---------- */
function renderResult() {
  const reading = state.reading;
  if (!reading) return;
  const { data } = reading;
  const record = state.current;
  setText('result-title', bilingual('第 ' + record.number + ' 首 · ', 'Lot ' + record.number + ' · ') + record.title_zh);
  const ai = data.contentOrigin ? data.contentOrigin === 'ai_generated' : data.agentic?.status === 'supported';
  const time = data.generatedAt ? new Date(data.generatedAt).toLocaleTimeString(isEn() ? 'en' : 'zh-TW', { hour: '2-digit', minute: '2-digit' }) : '';
  const origin = el('result-origin');
  origin.classList.toggle('ai', ai);
  origin.textContent = ai
    ? bilingual('AI 即時生成內容 · OpenAI API' + (data.model ? '（' + data.model + '）' : '') + (time ? ' · ' + time : '') + ' · 依本籤資料檢索',
      'AI-generated live · OpenAI API' + (data.model ? ' (' + data.model + ')' : '') + (time ? ' · ' + time : '') + ' · grounded in this poem’s sources')
    : bilingual('系統固定說明（依據不足，未產生 AI 解讀）', 'Fixed system notice (evidence insufficient; no AI reading generated)');
  const notes = [];
  if (reading.language !== (isEn() ? 'en' : 'zh')) notes.push(bilingual(
    '此結果以英文產生。切換語言不會重新呼叫 AI；如需中文版本，可回上一步以中文重新送出（會使用一次 AI 額度）。',
    'This result was generated in Chinese. Switching language does not call AI again; for an English version, go back and send in English (uses one AI request).'));
  if (reading.reused) notes.push(bilingual('與先前相同的請求：顯示已產生的結果，未再次呼叫 AI。', 'Same request as before: showing the existing result without calling AI again.'));
  el('result-lang-note').hidden = !notes.length;
  setText('result-lang-note', notes.join(' '));
  const limited = data.agentic?.status === 'insufficient_evidence';
  el('limit-notice').hidden = !limited;
  setText('limit-notice', limited ? bilingual('兩輪檢索後，本籤資料仍不足以支持你要求的解讀。以下是系統預先寫好的限制說明，不是 AI 針對你的問題所寫；你仍可回到資料庫解讀閱讀籤文與註解。',
    'After two searches, this poem’s sources still do not support the requested reading. The text below is a pre-written limit notice, not an AI response to your question. The database reading remains available.') : '');
  for (const field of ['summary', 'allusion', 'story']) {
    setText(field, data[field]);
    el(field).lang = reading.language === 'en' ? 'en' : 'zh-Hant';
  }
  el('prompts').replaceChildren(...data.reflections.map(text => make('li', { text, lang: reading.language === 'en' ? 'en' : 'zh-Hant' })));
  el('sources').replaceChildren(...(data.sources || []).map(source => make('li', {}, link(source.url, bilingual(source.title, source.title_en || source.title) + ' ↗'))));
  const agent = data.agentic;
  el('retrieval-details').hidden = !agent;
  if (agent) {
    setText('retrieval-overview', bilingual('已完成 ' + agent.retrievalRounds + ' 輪檢索與評估（上限兩輪）。檢索只在本籤資料內進行。',
      'Completed ' + agent.retrievalRounds + ' retrieval and evaluation round(s), with a maximum of two. Retrieval stays within this poem’s records.'));
    const missingLabels = {
      meaning: bilingual('詩意脈絡', 'meaning in context'), allusion: bilingual('典故依據', 'allusion evidence'),
      translation: bilingual('翻譯依據', 'translation evidence'), source: bilingual('來源確認', 'source verification'),
      practitioner: bilingual('對應的解籤者原話或訪談', 'matching practitioner quotations or interviews'),
      outside_scope: bilingual('超出籤詩可支持的範圍', 'beyond what the poem can support'),
    };
    el('retrieval-rounds').replaceChildren(...agent.rounds.map(round => make('li', {
      text: bilingual('第 ' + round.round + ' 輪：', 'Round ' + round.round + ': ') + (round.sufficient
        ? bilingual('資料足夠，可進行解讀。', 'Enough evidence to prepare the reading.')
        : bilingual('需要補充', 'Missing evidence') + '（' + round.missing.map(value => missingLabels[value] || value).join(bilingual('、', ', ')) + '）' +
          (round.round < 2 ? bilingual('，已改寫查詢再檢索。', '; query rewritten for a second search.') : '。')) +
        ' ' + bilingual('取用片段：', 'Passages: ') + round.retrieved.map(item => item.id.replace(/^lungshan-guanyin-100-/, '#') + ' (' + item.score + ')').join(', '),
    })));
  }
}
el('clear-session').addEventListener('click', () => {
  state.reading = null;
  state.results.clear();
  clearPersonalInput();
  go('reflect');
  showReflectStatus(bilingual('已清除本次問題與 AI 結果（只存在本分頁記憶體中）。', 'This question and the AI result have been cleared from this tab’s memory.'));
});

/* ---------- Free digital poem card (Canvas, no image API) ---------- */
const CARD = { width: 1080, height: 1620 };
const CARD_STYLES = {
  ink: { art: 'bamboo', paper: '#F6F0E3', ink: '#24372D', accent: '#244D3F', muted: '#56625A', tint: null },
  woodcut: { art: 'temple', paper: '#ECDDBF', ink: '#2A2118', accent: '#8F442D', muted: '#5E4B37', tint: '#8F442D' },
  vintage: { art: 'mooncups', paper: '#F2E2C2', ink: '#3A2C1C', accent: '#8F442D', muted: '#6B5A41', tint: '#B89B62' },
};
const imageCache = new Map();
function loadImage(name) {
  if (!imageCache.has(name)) {
    imageCache.set(name, new Promise((resolve, reject) => {
      const image = new Image();
      image.onload = () => resolve(image);
      image.onerror = () => { imageCache.delete(name); reject(new Error('artwork')); };
      image.src = '/art/' + name + '.webp';
    }));
  }
  return imageCache.get(name);
}
function seeded(seed) { let value = seed * 9301 + 49297; return () => ((value = (value * 9301 + 49297) % 233280) / 233280); }
function wrapText(context, text, maxWidth) {
  const tokens = text.match(/[⺀-鿿豈-﫿＀-￯　-〿]|[^\s⺀-鿿豈-﫿＀-￯　-〿]+|\s+/g) || [];
  const closing = /^[，。、；：！？」』）》,.;:!?)]$/;
  const lines = [];
  let line = '';
  for (const token of tokens) {
    const candidate = line + token;
    if (line && context.measureText(candidate.trimEnd()).width > maxWidth && !closing.test(token)) {
      lines.push(line.trimEnd());
      line = /^\s+$/.test(token) ? '' : token;
    } else line = candidate;
  }
  if (line.trim()) lines.push(line.trimEnd());
  // Prevent a 1-2 character CJK widow on the final line.
  if (lines.length >= 2) {
    const last = lines[lines.length - 1];
    const prev = lines[lines.length - 2];
    if (last.length <= 2 && /[\u4E00-\u9FFF]/.test(last) && prev.length >= 6) {
      lines[lines.length - 2] = prev.slice(0, -2);
      lines[lines.length - 1] = prev.slice(-2) + last;
    }
  }
  return lines;
}
function drawArtBand(context, image, style, box) {
  const off = document.createElement('canvas');
  off.width = box.w; off.height = box.h;
  const c = off.getContext('2d');
  const scale = Math.max(box.w / image.naturalWidth, box.h / image.naturalHeight);
  const w = image.naturalWidth * scale, h = image.naturalHeight * scale;
  c.drawImage(image, (box.w - w) / 2, (box.h - h) / 2, w, h);
  if (style === 'ink') {
    c.globalCompositeOperation = 'saturation'; c.fillStyle = '#808080'; c.fillRect(0, 0, box.w, box.h);
    c.globalCompositeOperation = 'screen'; c.fillStyle = 'rgba(246,240,227,.38)'; c.fillRect(0, 0, box.w, box.h);
    c.globalCompositeOperation = 'multiply'; c.fillStyle = 'rgba(36,77,63,.10)'; c.fillRect(0, 0, box.w, box.h);
    // Soft ink-wash edge fading into the paper.
    c.globalCompositeOperation = 'destination-in';
    const fade = c.createRadialGradient(box.w / 2, box.h / 2, box.h * .35, box.w / 2, box.h / 2, box.w * .62);
    fade.addColorStop(0, 'rgba(0,0,0,1)'); fade.addColorStop(1, 'rgba(0,0,0,0)');
    c.fillStyle = fade; c.fillRect(0, 0, box.w, box.h);
  } else if (style === 'woodcut') {
    c.globalCompositeOperation = 'saturation'; c.fillStyle = '#808080'; c.fillRect(0, 0, box.w, box.h);
    c.globalCompositeOperation = 'multiply'; c.drawImage(off, 0, 0);
    c.globalCompositeOperation = 'color'; c.fillStyle = CARD_STYLES.woodcut.tint; c.fillRect(0, 0, box.w, box.h);
    c.globalCompositeOperation = 'source-over'; c.fillStyle = 'rgba(42,33,24,.16)';
    for (let y = 0; y < box.h; y += 7) c.fillRect(0, y, box.w, 2);
  } else {
    c.globalCompositeOperation = 'color'; c.fillStyle = CARD_STYLES.vintage.tint; c.fillRect(0, 0, box.w, box.h);
    c.globalCompositeOperation = 'screen'; c.fillStyle = 'rgba(242,226,194,.28)'; c.fillRect(0, 0, box.w, box.h);
    c.globalCompositeOperation = 'multiply';
    const vignette = c.createRadialGradient(box.w / 2, box.h / 2, box.h * .3, box.w / 2, box.h / 2, box.w * .7);
    vignette.addColorStop(0, 'rgba(255,255,255,1)'); vignette.addColorStop(1, 'rgba(120,90,50,.85)');
    c.fillStyle = vignette; c.fillRect(0, 0, box.w, box.h);
  }
  context.drawImage(off, box.x, box.y);
}
function drawFrame(context, style, palette, random) {
  const { width, height } = CARD;
  context.fillStyle = palette.paper;
  context.fillRect(0, 0, width, height);
  if (style === 'ink') {
    for (let i = 0; i < 900; i++) { context.fillStyle = 'rgba(36,55,45,' + (random() * .05).toFixed(3) + ')'; context.fillRect(random() * width, random() * height, 1.5, 1.5); }
    context.strokeStyle = palette.ink; context.lineWidth = 2; context.strokeRect(40, 40, width - 80, height - 80);
  } else if (style === 'woodcut') {
    context.strokeStyle = palette.accent; context.lineWidth = 16; context.strokeRect(32, 32, width - 64, height - 64);
    context.lineWidth = 2; context.strokeRect(54, 54, width - 108, height - 108);
    context.fillStyle = palette.accent;
    for (const [x, y] of [[32, 32], [width - 72, 32], [32, height - 72], [width - 72, height - 72]]) context.fillRect(x, y, 40, 40);
  } else {
    for (let i = 0; i < 6; i++) {
      const x = random() * width, y = random() * height, r = 120 + random() * 260;
      const stain = context.createRadialGradient(x, y, 0, x, y, r);
      stain.addColorStop(0, 'rgba(184,155,98,.16)'); stain.addColorStop(1, 'rgba(184,155,98,0)');
      context.fillStyle = stain; context.fillRect(0, 0, width, height);
    }
    context.strokeStyle = '#B89B62'; context.lineWidth = 3; context.strokeRect(36, 36, width - 72, height - 72);
    context.lineWidth = 1.5; context.strokeRect(50, 50, width - 100, height - 100);
    context.fillStyle = '#B89B62';
    for (const [x, y] of [[43, 43], [width - 43, 43], [43, height - 43], [width - 43, height - 43]]) {
      context.beginPath(); context.moveTo(x, y - 12); context.lineTo(x + 12, y); context.lineTo(x, y + 12); context.lineTo(x - 12, y); context.closePath(); context.fill();
    }
  }
}
function personalAiFor(record) {
  const reading = state.reading;
  if (!reading || reading.poemNumber !== record.number) return null;
  if (!reading.data?.summary || reading.data.contentOrigin === 'fixed_evidence_limit_notice') return null;
  return reading;
}
async function drawCard(record, style, language, aiReading = null) {
  const palette = CARD_STYLES[style];
  const canvas = document.createElement('canvas');
  canvas.width = CARD.width; canvas.height = CARD.height;
  const context = canvas.getContext('2d');
  const serifZh = '"Noto Serif TC", "Songti TC", "PMingLiU", serif';
  const latin = 'Lora, Georgia, serif';
  const sans = '"DM Sans", system-ui, "PingFang TC", "Microsoft JhengHei", sans-serif';
  const noteLang = aiReading ? aiReading.language : language;
  const summary = aiReading
    ? aiReading.data.summary.trim()
    : (language === 'en' ? record.cultural_note_en : record.allusion_summary_zh);
  await Promise.all([
    document.fonts.load('600 52px "Noto Serif TC"', record.title_zh + record.original_zh.join('') + summary + '艋舺龍山寺觀音一百籤第首反思摘要'),
    document.fonts.load('italic 500 28px Lora'), document.fonts.load('500 24px "DM Sans"'),
  ]).catch(() => {});
  const image = await loadImage(palette.art);
  const random = seeded(record.number * 31 + style.length);
  drawFrame(context, style, palette, random);
  drawArtBand(context, image, style, { x: 76, y: 76, w: CARD.width - 152, h: 400 });
  // Seal-style lot number on the artwork.
  context.fillStyle = '#8F442D';
  context.fillRect(CARD.width - 196, 392, 96, 96);
  context.fillStyle = '#FFF5DF'; context.textAlign = 'center';
  context.font = '600 22px ' + serifZh; context.fillText('第', CARD.width - 148, 422);
  context.font = '600 40px ' + latin; context.fillText(String(record.number), CARD.width - 148, 470);
  const center = CARD.width / 2;
  context.fillStyle = palette.accent;
  context.font = '600 20px ' + sans;
  context.fillText('BANGKA LUNGSHAN TEMPLE · GUANYIN 100 FORTUNE POEMS', center, 540, 900);
  context.font = '600 30px ' + serifZh;
  context.fillText('艋舺龍山寺 · 觀音一百籤 · 第 ' + record.number + ' 首', center, 588, 900);
  context.fillStyle = palette.ink;
  context.font = '600 50px ' + serifZh;
  context.fillText(record.title_zh, center, 660, 900);
  context.font = '600 44px ' + serifZh;
  record.original_zh.forEach((line, index) => context.fillText(line, center, 742 + index * 64, 900));
  let y = 1010;
  context.fillStyle = palette.ink;
  context.font = 'italic 500 27px ' + latin;
  for (const verseLine of record.translation_en) {
    for (const line of wrapText(context, verseLine, 880)) { context.fillText(line, center, y, 900); y += 36; }
    y += 4;
  }
  y += 14;
  context.strokeStyle = palette.accent; context.lineWidth = 1.5;
  context.beginPath(); context.moveTo(center - 60, y); context.lineTo(center + 60, y); context.stroke();
  y += 42;
  const bottom = 1465;
  const noteFont = noteLang === 'en' ? latin : serifZh;
  let size = noteLang === 'en' ? 24 : 26, lines;
  for (; size >= 16; size--) {
    context.font = '500 ' + size + 'px ' + noteFont;
    lines = wrapText(context, summary, 860);
    if (y + size * 1.4 + lines.length * size * 1.5 <= bottom) break;
  }
  const maxLines = Math.max(1, Math.floor((bottom - (y + size * 1.4)) / (size * 1.5)));
  if (lines.length > maxLines) {
    lines = lines.slice(0, maxLines);
    lines[lines.length - 1] = lines[lines.length - 1].replace(/[，。、；：,. ]+$/, '') + '…';
  }
  context.fillStyle = aiReading ? palette.accent : palette.muted;
  context.font = '600 20px ' + (language === 'en' ? sans : serifZh);
  context.fillText(aiReading
    ? (language === 'en' ? 'PERSONAL AI REFLECTION' : '個人 AI 反思摘要')
    : (language === 'en' ? 'CULTURAL NOTE' : '典故摘要'), center, y - 4);
  y += size * 1.4;
  context.fillStyle = palette.ink;
  context.font = '500 ' + size + 'px ' + noteFont;
  for (const line of lines) { context.fillText(line, center, y, 900); y += size * 1.5; }
  const edit = record.grounded_translation?.payload.editorial_revision || record.editorial_revision;
  context.fillStyle = palette.muted;
  context.font = '500 19px ' + sans;
  const footerLine1 = aiReading
    ? (language === 'en'
      ? 'Includes personal AI reflection · Composed locally in your browser · For reflection, not prediction'
      : '含個人 AI 反思摘要 · 僅於本機瀏覽器合成 · 僅供個人反思，非未來預測')
    : (language === 'en'
      ? (edit?.provisional ? 'Provisional English · ' : 'Editorial English draft · ') + 'Not an official temple translation · For cultural learning, not prediction'
      : (edit?.provisional ? '英文暫譯 · ' : '英文編輯初稿 · ') + '非廟方官方英譯 · 僅供文化學習與反思，非未來預測');
  const footerLine2 = language === 'en'
    ? (record.verification.evidence_tier === 'official_journal'
      ? 'Verse checked against Lungshan Temple journal' + (record.source.issue ? ', issue ' + record.source.issue : '')
      : 'Verse from compared transcriptions; temple-original review pending')
    : (record.verification.evidence_tier === 'official_journal'
      ? '籤文已核對龍山寺官方季刊' + (record.source.issue ? '第 ' + record.source.issue + ' 期' : '')
      : '籤文依民間轉錄比對，待廟方原件覆核');
  context.fillText(footerLine1, center, 1512, 920);
  context.fillText(footerLine2, center, 1540, 920);
  return new Promise((resolve, reject) => canvas.toBlob(blob => blob ? resolve(blob) : reject(new Error('png')), 'image/png'));
}
let lastCardAutoKey = null;
async function renderCard() {
  const record = state.current;
  if (!record) return;
  const aiAvailable = personalAiFor(record);
  const toggle = el('card-include-ai');
  toggle.disabled = !aiAvailable;
  if (!aiAvailable) {
    toggle.checked = false;
  } else if (state.previousStage === 'result' && lastCardAutoKey !== aiAvailable.key) {
    toggle.checked = true;
    lastCardAutoKey = aiAvailable.key;
  }
  el('card-go-reflect').hidden = !!aiAvailable;
  setText('card-ai-hint', aiAvailable
    ? bilingual('勾選後會將本次 AI 反思主旨印在卡片下方（僅在本機合成，不含原始提問，不額外呼叫 AI）。',
      'When checked, your AI reflection summary appears on the card (composed locally, no raw question, no extra AI call).')
    : bilingual('本籤尚未產生 AI 反思。若想製作個人化籤詩卡，可先進行 AI 反思。',
      'No AI reflection for this lot yet. Generate one first to personalize your card.'));
  const aiReading = aiAvailable && toggle.checked ? aiAvailable : null;
  const style = formValue('card-style') || 'ink';
  const language = isEn() ? 'en' : 'zh';
  const token = ++state.cardToken;
  const figure = el('card-preview').closest('.card-preview');
  figure?.classList.add('is-rendering');
  el('download-card').hidden = true;
  setText('card-status', bilingual('正在合成籤卡…', 'Composing your card…'));
  try {
    const blob = await drawCard(record, style, language, aiReading);
    if (token !== state.cardToken) return;
    if (state.cardUrl) URL.revokeObjectURL(state.cardUrl);
    state.cardUrl = URL.createObjectURL(blob);
    const preview = el('card-preview');
    preview.src = state.cardUrl;
    preview.alt = bilingual('第 ' + record.number + ' 首「' + record.title_zh + '」' + (aiReading ? '個人化' : '') + '籤詩卡，' + { ink: '水墨', woodcut: '木刻', vintage: '復古籤紙' }[style] + '風格',
      (aiReading ? 'Personalized poem card' : 'Poem card') + ' for lot ' + record.number + ', ' + record.title_zh + ', in ' + { ink: 'ink wash', woodcut: 'woodcut', vintage: 'vintage slip' }[style] + ' style');
    const download = el('download-card');
    download.href = state.cardUrl;
    download.download = 'lungshan-lot-' + numberLabel(record.number) + '-' + style + (aiReading ? '-personal' : '') + '.png';
    download.hidden = false;
    setText('card-status', aiReading
      ? bilingual('個人化籤卡完成（僅於本機合成，未額外呼叫 AI）。', 'Personalized card ready (composed locally, no extra AI call).')
      : bilingual('籤卡完成。未呼叫任何 AI 服務。', 'Card ready. No AI service was used.'));
  } catch {
    if (token === state.cardToken) setText('card-status', bilingual('籤卡合成失敗，請重新整理後再試。', 'The card could not be composed. Refresh and try again.'));
  } finally {
    if (token === state.cardToken) figure?.classList.remove('is-rendering');
  }
}
el('card-form').addEventListener('change', renderCard);
el('card-form').addEventListener('submit', event => event.preventDefault());

/* ---------- Start ---------- */
setLanguage((navigator.language || '').toLowerCase().startsWith('zh') ? 'zh-Hant' : 'en', false);
// A fresh page load never restores a private question or result, so deep links to results fall back to reflection.
loadCatalog();
route();
