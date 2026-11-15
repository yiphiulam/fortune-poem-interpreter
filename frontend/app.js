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
let cardBlob = null;
let previewUrl = null;

function resetCard() {
  if (previewUrl) URL.revokeObjectURL(previewUrl);
  previewUrl = null;
  cardBlob = null;
  el('card-preview').src = '/art/mirror.webp';
  el('card-preview').alt = '';
  setText('card-caption', bilingual('插畫示意', 'Sample illustration'));
  el('download-card').hidden = true;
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
    (current.fortune_level || bilingual('原圖未標示', 'Not printed')));
  setText('poem-text', current.original_zh.join('\n'));
  setText('translation', current.translation_en.join('\n'));
  el('poem-source').href = current.source.url;
  setText('source-citation', bilingual(
    '《艋舺龍山寺季刊》第 ' + current.source.issue + ' 期〈' + current.source.article_title + '〉，印刷頁 ' + current.source.printed_pages + '（PDF 第 ' + current.source.pdf_pages.join('、') + ' 頁）。',
    'Bangka Lungshan Temple Journal · Issue ' + current.source.issue + ' · “' + current.source.article_title + '” · Printed pages ' + current.source.printed_pages + ' (PDF pages ' + current.source.pdf_pages.join(', ') + ').'
  ));
  if (animate) {
    const label = el('lot-label');
    if (!matchMedia('(prefers-reduced-motion: reduce)').matches) {
      label.animate([{ transform: 'translateY(-5px)' }, { transform: 'translateY(0)' }], 260);
    }
  }
}

function choosePoem(number, animate = false) {
  const chosen = catalog.find(record => record.number === number);
  if (!chosen) return;
  if (chosen !== current) resetReading();
  current = chosen;
  showPoem(animate);
}

function setLanguage(language) {
  if (document.documentElement.lang === language) return;
  document.documentElement.lang = language;
  el('zhBtn').setAttribute('aria-pressed', String(language !== 'en'));
  el('enBtn').setAttribute('aria-pressed', String(language === 'en'));
  resetReading();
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
    for (const record of catalog) {
      const button = document.createElement('button');
      button.className = 'lot';
      button.type = 'button';
      button.dataset.lot = record.number;
      button.textContent = numberLabel(record.number);
      button.title = record.title_zh;
      button.onclick = () => choosePoem(record.number, true);
      el('lots').append(button);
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
    link.href = '#poem-reference';
    link.onclick = () => { el('poem-reference').open = true; };
    link.textContent = bilingual(source.title, 'Lungshan Temple journal · Issue ' + data.record.source.issue) + bilingual(' · 查看來源', ' · View source');
    return link;
  });
  el('sources').replaceChildren(...sources);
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
  setText('status', bilingual('正在檢索資料並整理解讀…', 'Retrieving sources and preparing your reading…'));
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
      const unavailable = error.message === 'MODEL_NOT_CONFIGURED';
      setText('status', unavailable
        ? bilingual('解讀服務等待啟用。', 'The reading service is awaiting activation.')
        : bilingual('目前無法產生解讀，請再試一次。', 'The reading is unavailable. Please try again.'));
    }
  } finally {
    el('interpret').disabled = false;
  }
};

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
    record.translation_en.forEach((line, index) => context.fillText(line, 480, 965 + index * 44, 850));
    context.fillStyle = '#695c4b';
    context.font = '21px "DM Sans", sans-serif';
    context.fillText('English draft · AI illustration · Temple journal, issue ' + record.source.issue, 480, 1191, 850);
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
    if (!response.ok || !response.headers.get('content-type')?.startsWith('image/webp')) {
      throw new Error('Illustration unavailable');
    }
    const image = await response.blob();
    if (requestedRevision !== revision) return;
    const card = await composeCard(image, record);
    if (requestedRevision !== revision) return;
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    cardBlob = card;
    previewUrl = URL.createObjectURL(cardBlob);
    el('card-preview').src = previewUrl;
    el('card-preview').alt = bilingual('你的專屬籤詩卡', 'Your illustrated fortune poem card');
    setText('card-caption', bilingual('第 ' + record.number + ' 首 · AI 生成插畫', 'Lot ' + record.number + ' · AI illustration'));
    setText('art-status', bilingual('籤詩卡完成，可以下載。', 'Your card is ready to download.'));
    el('download-card').hidden = false;
  } catch {
    if (requestedRevision === revision) {
      setText('art-status', bilingual('插畫暫時無法生成，請稍後再試。', 'The illustration is unavailable. Please try again later.'));
    }
  } finally {
    el('make-card').disabled = false;
    el('art-style').disabled = false;
  }
};

el('download-card').onclick = () => {
  if (!cardBlob || !reading) return;
  const link = document.createElement('a');
  link.href = previewUrl;
  link.download = 'lungshan-poem-' + numberLabel(reading.record.number) + '.png';
  link.click();
};

loadCatalog();
