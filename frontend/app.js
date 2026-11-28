const el = id => document.getElementById(id);
const systemId = 'lungshan-guanyin-100';
const bilingual = (zh, en) => document.documentElement.lang === 'en' ? en : zh;
const numberLabel = number => String(number).padStart(2, '0');
const setText = (id, text) => { el(id).textContent = text; };
let catalog = [];
let current = null;
let reading = null;
let mode = 'local';
let revision = 0;
let previewUrl = null;
const quoteRequests = new Map(); // Public quotations only; private questions never enter this cache.
const normalizeSearch = value => value.normalize('NFKC').toLowerCase().replace(/[\s，。、；：！？]/g, '');

function renderLots() {
  const query = normalizeSearch(el('lot-search').value);
  const start = Number(el('lot-range').value || 1);
  const matches = catalog.filter(record => query
    ? /^\d+$/.test(query) ? record.number === Number(query) : normalizeSearch(record.title_zh + (record.title_aliases || []).join('') + record.original_zh.join('') + record.translation_en.join(' ')).includes(query)
    : record.number >= start && record.number < start + 10);
  el('lots').replaceChildren(...matches.map(record => {
    const button = document.createElement('button');
    button.className = 'lot';
    button.type = 'button';
    button.dataset.lot = record.number;
    button.textContent = numberLabel(record.number);
    button.title = record.title_zh;
    button.setAttribute('aria-label', bilingual('第 ' + record.number + ' 首：', 'Lot ' + record.number + ': ') + record.title_zh);
    button.setAttribute('aria-pressed', String(current?.number === record.number));
    button.onclick = () => choosePoem(record.number, true, false);
    return button;
  }));
  setText('lot-count', query
    ? bilingual('找到 ' + matches.length + ' 首', matches.length + ' matching poems')
    : bilingual('第 ' + start + '–' + Math.min(start + 9, catalog.length) + ' 首 · 共 ' + catalog.length + ' 首', 'Lots ' + start + '–' + Math.min(start + 9, catalog.length) + ' of ' + catalog.length));
}

el('lot-search').oninput = renderLots;
el('lot-range').onchange = () => { el('lot-search').value = ''; renderLots(); };

function showGuide() {
  const en = document.documentElement.lang === 'en';
  setText('plain-meaning', en ? current.plain_meaning_en : current.plain_meaning_zh);
  setText('guide-allusion', en ? current.cultural_note_en : current.allusion_summary_zh);
  setText('traditional-explanation', current.traditional_explanation);
  setText('traditional-context', current.plain_meaning_en);
  setText('official-commentary', current.temple_commentary_summary_zh
    ? bilingual('官方季刊摘要：' + current.temple_commentary_summary_zh, 'Official journal: see the source link for the original Chinese commentary.') : '');
  el('guide-reflections').replaceChildren(...(en ? current.reflections_en : current.reflections_zh).map(text => {
    const li = document.createElement('li'); li.textContent = text; return li;
  }));
  el('line-meanings').replaceChildren(...current.original_zh.map((line, index) => {
    const row = document.createElement('div');
    const dt = document.createElement('dt'); dt.textContent = line;
    const dd = document.createElement('dd'); dd.textContent = en ? current.translation_en[index] : current.line_meanings_zh[index];
    row.append(dt, dd); return row;
  }));
  const official = current.verification.evidence_tier === 'official_journal';
  setText('evidence-label', official
    ? bilingual('籤文：已核對官方季刊', 'Verse: checked against official journal')
    : bilingual('籤文：民間轉錄比對 · 待廟方原件覆核', 'Verse: compared transcriptions · temple-original review pending'));
  setText('source-citation', bilingual(current.source.citation_zh, current.source.citation_en));
  el('source-links').replaceChildren(...current.sources.map(source => {
    const li = document.createElement('li'); const link = document.createElement('a');
    link.href = source.url; link.target = '_blank'; link.rel = 'noopener noreferrer';
    link.textContent = bilingual(source.title_zh, source.title_en) + ' ↗'; li.append(link); return li;
  }));
  setText('text-notes', bilingual(current.text_notes || '', current.text_notes_en || ''));
  el('poem-guide').hidden = false;
}

function resetCard() {
  if (previewUrl) URL.revokeObjectURL(previewUrl);
  previewUrl = null;
  el('card-preview').src = '/art/mirror.webp';
  el('card-preview').alt = '';
  setText('card-caption', bilingual('插畫示意', 'Sample illustration'));
  el('download-card').hidden = true;
  el('download-card').removeAttribute('href');
  el('save-hint').hidden = true;
  setText('art-status', '');
}

function resetReading() {
  revision++;
  reading = null;
  el('result').hidden = true;
  setText('status', '');
  resetCard();
}

function showPoem(animate = false) {
  if (!current) return;
  for (const button of el('lots').children) {
    button.setAttribute('aria-pressed', String(Number(button.dataset.lot) === current.number));
  }
  setText('lot-label', numberLabel(current.number));
  setText('poem-title', current.title_zh);
  setText('grade', bilingual('傳統等級：', 'Traditional grade: ') +
    (current.fortune_level || bilingual('來源未列等級', 'No grade listed in source')));
  setText('poem-text', current.original_zh.join('\n'));
  setText('translation', current.translation_en.join('\n'));
  setText('meaning-preview', current.plain_meaning_en);
  setText('close-translation', (current.close_translation_en || current.translation_en).join('\n'));
  showGuide();
  showPractitionerQuotes();
  if (animate) {
    const label = el('lot-label');
    if (!matchMedia('(prefers-reduced-motion: reduce)').matches) {
      label.animate([{ transform: 'translateY(-5px)' }, { transform: 'translateY(0)' }], 260);
    }
  }
}

async function showPractitionerQuotes() {
  const number = current.number;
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
    if (current.number !== number) return;
    const count = data.coverage.reduce((sum, row) => sum + row.quote_count, 0);
    const lots = data.coverage.map(row => row.poem_number).join('、');
    setText('quote-coverage', bilingual(
      '資料庫已收錄 ' + count + ' 則經原頁核對的公開著作短引述，對應第 ' + lots + ' 首。尚未收錄團隊訪談逐字稿。',
      'The database contains ' + count + ' source-checked published excerpts, covering lots ' + lots + '. No team interview transcripts have been collected.',
    ));
    setText('quote-status', data.quotes.length ? bilingual('第 ' + number + ' 首 · 已核對原文', 'Lot ' + number + ' · Original wording checked') : bilingual(
      '第 ' + number + ' 首尚未收錄可核對的解籤者原話；AI 不能據此聲稱有專家引述。',
      'No verified practitioner quotation is recorded for lot ' + number + '. AI cannot claim an expert quotation for this lot.',
    ));
    el('practitioner-quotes').replaceChildren(...data.quotes.map(row => {
      const article = document.createElement('article'); article.className = 'practitioner-quote';
      const kind = document.createElement('p'); kind.className = 'evidence-label';
      kind.textContent = row.source_kind === 'published_authored_excerpt'
        ? bilingual('公開著作原文摘錄 · 非訪談逐字稿', 'Published authored excerpt · Not an interview transcript')
        : bilingual('有來源的訪談摘錄', 'Sourced interview excerpt');
      const quote = document.createElement('blockquote'); quote.lang = 'zh-Hant'; quote.textContent = '「' + row.quote_zh + '」';
      const author = document.createElement('p'); author.textContent = row.author_zh + ' · ' + bilingual(row.role_zh, row.role_en);
      const translation = document.createElement('p'); translation.className = 'en'; translation.lang = 'en';
      translation.textContent = row.translation_en + ' (Editorial translation; bilingual review pending.)';
      const context = document.createElement('p'); context.textContent = bilingual(row.context_zh, row.context_en);
      const source = document.createElement('a'); source.href = row.source_url; source.target = '_blank'; source.rel = 'noopener noreferrer';
      source.textContent = row.source_title + bilingual(' · 紙本第 ', ' · Printed p.') + row.printed_page + ' / PDF p.' + row.pdf_page;
      const meta = document.createElement('p'); meta.className = 'hint';
      meta.textContent = bilingual('出版：', 'Published: ') + row.publication_month + bilingual(' · 原頁查核：', ' · Source checked: ') + row.verified_at;
      const identity = document.createElement('a'); identity.href = row.role_source_url; identity.target = '_blank'; identity.rel = 'noopener noreferrer';
      identity.textContent = bilingual('核對作者的解籤者身分（第 46 期，紙本第 10 頁）', 'Check the author’s practitioner role (issue 46, printed p.10)');
      const identifier = document.createElement('p'); identifier.className = 'hint quote-id'; identifier.textContent = 'ID: ' + row.id;
      article.append(kind, quote, author, translation, context, source, meta, identity, identifier);
      return article;
    }));
  } catch {
    if (current.number === number) {
      setText('quote-status', bilingual('原話資料庫暫時無法讀取，請重新整理再試。', 'The quotation database is temporarily unavailable. Refresh to retry.'));
      setText('quote-coverage', '');
    }
  }
}

for (const number of [29, 44]) {
  el('quote-lot-' + number).onclick = () => {
    choosePoem(number);
    el('practitioner-section').scrollIntoView({ block: 'start' });
  };
}

function choosePoem(number, animate = false, reveal = true) {
  const chosen = catalog.find(record => record.number === number);
  if (!chosen) return;
  if (chosen !== current) resetReading();
  current = chosen;
  if (reveal) {
    el('lot-search').value = '';
    el('lot-range').value = String(Math.floor((number - 1) / 10) * 10 + 1);
  }
  renderLots();
  showPoem(animate);
}

function setLanguage(language) {
  if (document.documentElement.lang === language) return;
  document.documentElement.lang = language;
  el('zhBtn').setAttribute('aria-pressed', String(language !== 'en'));
  el('enBtn').setAttribute('aria-pressed', String(language === 'en'));
  resetReading();
  renderLots();
  showPoem();
}

el('zhBtn').onclick = () => setLanguage('zh-Hant');
el('enBtn').onclick = () => setLanguage('en');
for (const name of ['local', 'tourist']) {
  el(name + 'Mode').onclick = () => {
    if (mode === name) return;
    mode = name;
    el('localMode').setAttribute('aria-pressed', String(mode === 'local'));
    el('touristMode').setAttribute('aria-pressed', String(mode === 'tourist'));
    resetReading();
  };
}
el('topic').onchange = resetReading;
el('question').oninput = resetReading;
el('draw').onclick = () => {
  const choices = catalog.filter(record => record !== current);
  if (choices.length) choosePoem(choices[Math.floor(Math.random() * choices.length)].number, true);
};
el('mirror-lot').onclick = () => {
  choosePoem(4, true);
  const button = el('lots').querySelector('[data-lot="4"]');
  if (button) button.focus({ preventScroll: true });
  el('reading').scrollIntoView({ block: 'start' });
};

async function loadCatalog() {
  try {
    const response = await fetch('/api/catalog');
    if (!response.ok) throw new Error();
    catalog = (await response.json()).records;
    for (let start = 1; start <= catalog.length; start += 10) {
      const option = document.createElement('option'); option.value = start;
      option.textContent = start + '–' + Math.min(start + 9, catalog.length);
      el('lot-range').append(option);
    }
    choosePoem(catalog[0].number);
    el('draw').disabled = false;
    el('interpret').disabled = false;
  } catch {
    setText('status', bilingual('籤詩載入失敗，請重新整理。', 'Could not load the poem library. Refresh to retry.'));
  }
}

function displayReading(data) {
  reading = data;
  setText('result-meta', '#' + numberLabel(data.record.number) + ' · ' + data.record.title_zh);
  for (const field of ['summary', 'allusion', 'story']) setText(field, data[field]);
  const prompts = data.reflections.map(prompt => {
    const item = document.createElement('li');
    item.textContent = prompt;
    return item;
  });
  el('prompts').replaceChildren(...prompts);
  el('story-details').open = mode === 'tourist';
  const sources = data.sources.map(source => {
    const link = document.createElement('a');
    link.href = source.url;
    link.target = '_blank'; link.rel = 'noopener noreferrer';
    link.textContent = bilingual(source.title, source.title_en || source.title) + bilingual(' · 查看來源', ' · View source');
    return link;
  });
  el('sources').replaceChildren(...sources);
  const agent = data.agentic;
  const limited = agent?.status === 'insufficient_evidence';
  el('evidence-status').hidden = !limited;
  setText('evidence-status', limited ? bilingual(
    '兩輪檢索後依據仍不足，以下說明資料限制。',
    'Two searches did not find enough evidence. This response explains the limits.',
  ) : '');
  el('retrieval-details').hidden = !agent;
  el('retrieval-details').open = limited;
  if (agent) {
    setText('retrieval-overview', bilingual(
      '已完成 ' + agent.retrievalRounds + ' 輪檢索與評估，最多兩輪。',
      'Completed ' + agent.retrievalRounds + ' retrieval and evaluation round(s), with a maximum of two.',
    ));
    const missingLabels = {
      meaning: bilingual('詩意脈絡', 'meaning in context'),
      allusion: bilingual('典故依據', 'allusion evidence'),
      translation: bilingual('翻譯依據', 'translation evidence'),
      source: bilingual('來源確認', 'source verification'),
      practitioner: bilingual('對應的解籤者原話或訪談', 'matching practitioner quotations or interviews'),
      outside_scope: bilingual('超出籤詩可支持的資料', 'evidence beyond the poem'),
    };
    el('retrieval-rounds').replaceChildren(...agent.rounds.map(round => {
      const item = document.createElement('li');
      const decision = round.sufficient
        ? bilingual('資料足夠，可進行解讀。', 'Enough evidence to prepare the reading.')
        : bilingual('需要補充', 'Missing evidence') + ' (' +
          round.missing.map(value => missingLabels[value] || value).join(', ') + ')' +
          (round.round < 2 ? bilingual('，已改寫查詢再檢索。', '; query rewritten for a second search.') : '.');
      item.textContent = bilingual('第 ' + round.round + ' 輪：', 'Round ' + round.round + ': ') + decision;
      return item;
    }));
  }
  el('result').hidden = false;
  el('result-title').focus({ preventScroll: true });
  el('result').scrollIntoView({ block: 'start' });
}

el('reading-form').onsubmit = async event => {
  event.preventDefault();
  if (!current || el('interpret').disabled) return;
  resetReading();
  const requestedRevision = revision;
  el('interpret').disabled = true;
  setText('status', bilingual('正在檢索並評估資料，必要時會再查一次…', 'Retrieving and evaluating sources; a second search may be needed…'));
  try {
    const response = await fetch('/api/interpret', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        systemId, poemNumber: current.number, question: el('question').value.trim(),
        topic: el('topic').value, language: bilingual('zh', 'en'), visitorType: mode,
      }),
    });
    const data = await response.json();
    if (requestedRevision !== revision) return;
    if (!response.ok) throw new Error(data.error);
    displayReading(data);
    setText('status', '');
  } catch (error) {
    if (requestedRevision === revision) {
      if (error.message === 'DEMO_BUDGET_REACHED') {
        setText('status', budgetMessage());
        return;
      }
      if (error.message === 'EVIDENCE_CHECK_UNAVAILABLE') {
        setText('status', bilingual('資料評估暫時無法完成，請稍後再試。', 'The evidence check could not finish. Please try again later.'));
        return;
      }
      const unavailable = error.message === 'MODEL_NOT_CONFIGURED';
      setText('status', unavailable
        ? bilingual('解讀服務等待啟用。', 'The reading service is awaiting activation.')
        : bilingual('目前無法產生解讀，請再試一次。', 'The reading is unavailable. Please try again.'));
    }
  } finally {
    el('interpret').disabled = false;
  }
};

function budgetMessage() {
  return bilingual(
    '本網站的 AI 示範額度已達上限。你仍可閱讀全部籤詩、白話解讀和典故。',
    'This site has reached its shared AI budget. You can still read every poem, its plain-language meaning, and its story.',
  );
}

async function composeCard(imageBlob, record) {
  const image = await createImageBitmap(imageBlob);
  const canvas = document.createElement('canvas');
  canvas.width = 960;
  canvas.height = 1320;
  const context = canvas.getContext('2d');
  try {
    await document.fonts.load('600 42px "Noto Serif TC"', record.title_zh + record.original_zh.join(''));
    await document.fonts.ready;
    context.fillStyle = '#fbf2df';
    context.fillRect(0, 0, 960, 1320);
    context.strokeStyle = '#b38a62';
    context.lineWidth = 2;
    context.strokeRect(22, 22, 916, 1276);
    const box = { x: 42, y: 42, width: 876, height: 510 };
    const factor = Math.max(box.width / image.width, box.height / image.height);
    const cropWidth = box.width / factor;
    const cropHeight = box.height / factor;
    context.drawImage(image, (image.width - cropWidth) / 2, (image.height - cropHeight) / 2,
      cropWidth, cropHeight, box.x, box.y, box.width, box.height);

    context.fillStyle = '#864732';
    context.textAlign = 'center';
    context.font = '600 22px "DM Sans", sans-serif';
    context.fillText('BANGKA LUNGSHAN TEMPLE · TAIPEI · LOT ' + numberLabel(record.number), 480, 595, 860);
    context.fillStyle = '#263f31';
    context.font = '600 43px "Noto Serif TC", "Microsoft JhengHei", serif';
    context.fillText(record.title_zh, 480, 660, 860);
    context.font = '600 38px "Noto Serif TC", "Microsoft JhengHei", serif';
    record.original_zh.forEach((line, index) => context.fillText(line, 480, 726 + index * 55, 860));
    context.font = '26px Georgia, serif';
    context.fillStyle = '#394d42';
    let lineY = 947;
    for (const verseLine of record.translation_en) {
      let wrapped = '';
      for (const word of verseLine.split(' ')) {
        const candidate = wrapped ? wrapped + ' ' + word : word;
        if (wrapped && context.measureText(candidate).width > 830) {
          context.fillText(wrapped, 480, lineY);
          lineY += 29;
          wrapped = word;
        } else {
          wrapped = candidate;
        }
      }
      context.fillText(wrapped, 480, lineY);
      lineY += 34;
    }
    context.fillStyle = '#695c4b';
    context.font = '21px "DM Sans", sans-serif';
    context.fillText('Contextual English draft · AI illustration · ' + (record.source.issue ? 'Journal issue ' + record.source.issue : 'Independent transcription'), 480, 1191, 850);
    context.font = '18px "DM Sans", sans-serif';
    context.fillText(record.source.url, 480, 1230, 850);
    return await new Promise((resolve, reject) => canvas.toBlob(blob => {
      if (blob) resolve(blob);
      else reject(new Error('Could not render PNG'));
    }, 'image/png'));
  } finally {
    image.close();
  }
}

el('make-card').onclick = async () => {
  if (!reading || el('make-card').disabled) return;
  const { record } = reading;
  const requestedRevision = revision;
  const style = el('art-style').value;
  el('make-card').disabled = true;
  el('art-style').disabled = true;
  setText('art-status', bilingual('正在繪製你的籤詩卡…', 'Illustrating your poem card…'));
  try {
    const response = await fetch('/api/card-art', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ systemId, poemNumber: record.number, style }),
    });
    if (!response.ok) throw new Error((await response.json()).error);
    if (!response.headers.get('content-type')?.startsWith('image/webp')) {
      throw new Error('Illustration unavailable');
    }
    const image = await response.blob();
    if (requestedRevision !== revision) return;
    const card = await composeCard(image, record);
    if (requestedRevision !== revision) return;
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    previewUrl = URL.createObjectURL(card);
    el('card-preview').src = previewUrl;
    el('card-preview').alt = bilingual('你的專屬籤詩卡', 'Your illustrated fortune poem card');
    setText('card-caption', bilingual('第 ' + record.number + ' 首 · AI 生成插畫', 'Lot ' + record.number + ' · AI illustration'));
    setText('art-status', bilingual('籤詩卡完成，可以下載。', 'Your card is ready to download.'));
    const download = el('download-card');
    download.href = previewUrl;
    download.download = 'lungshan-poem-' + numberLabel(record.number) + '.png';
    download.hidden = false;
    el('save-hint').hidden = false;
  } catch (error) {
    if (requestedRevision === revision) {
      setText('art-status', error.message === 'DEMO_BUDGET_REACHED'
        ? budgetMessage()
        : bilingual('插畫暫時無法生成，請稍後再試。', 'The illustration is unavailable. Please try again later.'));
    }
  } finally {
    el('make-card').disabled = false;
    el('art-style').disabled = false;
  }
};

loadCatalog();
