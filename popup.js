import { cleanTitle, formatTime, getDetails, getVideoId, thumbnailUrl } from './youtube.js';

const PARALLEL_LOADS = 4;
const $ = (id) => document.getElementById(id);

const details = new Map(); // videoId -> { seconds, live, channel }, null = nie udało się ustalić
const rows = new Map(); // tabId -> elementy wiersza
const queue = [];
const queued = new Set();
const collator = new Intl.Collator('pl', { numeric: true, sensitivity: 'base' });
let entries = [];
let sort = { key: 'tabs', descending: false };
let running = 0;

async function refresh() {
  const tabs = await chrome.tabs.query({ url: '*://*.youtube.com/*' });
  entries = tabs
    .map((tab) => ({ tab, videoId: getVideoId(tab.url) }))
    .filter((entry) => entry.videoId);
  for (const entry of entries) {
    if (details.has(entry.videoId) || queued.has(entry.videoId)) continue;
    queued.add(entry.videoId);
    queue.push(entry);
  }
  saveCache();
  render();
  loadNext();
}

function loadNext() {
  while (running < PARALLEL_LOADS && queue.length) {
    const { tab, videoId } = queue.shift();
    running++;
    getDetails(tab, videoId).then((result) => {
      details.set(videoId, result);
      queued.delete(videoId);
      running--;
      saveCache();
      render();
      loadNext();
    });
  }
}

/** Zapamiętuje dane tylko dla otwartych filmów, więc pamięć nie rośnie bez końca. */
function saveCache() {
  const videos = {};
  for (const { videoId } of entries) {
    const known = details.get(videoId);
    if (known && !known.live) videos[videoId] = known;
  }
  chrome.storage.local.set({ videos });
}

function createRow(tabId) {
  const item = document.createElement('li');
  const open = document.createElement('button');
  const thumbnail = document.createElement('span');
  const text = document.createElement('span');
  const title = document.createElement('span');
  const channel = document.createElement('span');
  const length = document.createElement('span');
  const close = document.createElement('button');
  open.className = 'open';
  thumbnail.className = 'thumbnail';
  text.className = 'text';
  title.className = 'title';
  channel.className = 'channel';
  length.className = 'length';
  close.className = 'close';
  close.textContent = '×';
  close.title = 'Zamknij zakładkę';
  text.append(title, channel);
  open.append(thumbnail, text, length);
  item.append(open, close);

  open.addEventListener('click', async () => {
    const tab = await chrome.tabs.update(tabId, { active: true });
    await chrome.windows.update(tab.windowId, { focused: true });
    window.close();
  });
  close.addEventListener('click', () => {
    const next = item.nextElementSibling ?? item.previousElementSibling;
    next?.querySelector('.close').focus();
    chrome.tabs.remove(tabId);
  });
  return { item, thumbnail, title, channel, length, close };
}

function titleOf(tab) {
  return cleanTitle(tab.title) || tab.url;
}

function sortedEntries() {
  const direction = sort.descending ? -1 : 1;
  if (sort.key === 'title') {
    return entries.toSorted((a, b) => direction * collator.compare(titleOf(a.tab), titleOf(b.tab)));
  }
  if (sort.key === 'length') {
    // Transmisje i filmy bez znanej długości zawsze na końcu, w obu kierunkach.
    const seconds = ({ videoId }) => details.get(videoId)?.live ? undefined : details.get(videoId)?.seconds;
    return entries.toSorted((a, b) => {
      const [x, y] = [seconds(a), seconds(b)];
      if (x === undefined || y === undefined) return (x === undefined) - (y === undefined);
      return direction * (x - y);
    });
  }
  return entries;
}

function renderSort() {
  for (const button of $('sort').children) {
    const active = button.dataset.key === sort.key;
    const label = button.textContent.replace(/ [↑↓]$/, '');
    const arrow = active && sort.key !== 'tabs' ? (sort.descending ? ' ↓' : ' ↑') : '';
    button.textContent = label + arrow;
    button.setAttribute('aria-pressed', active);
  }
}

function render() {
  const openIds = new Set(entries.map(({ tab }) => tab.id));
  for (const [tabId, row] of rows) {
    if (openIds.has(tabId)) continue;
    row.item.remove();
    rows.delete(tabId);
  }

  let total = 0;
  let live = 0;
  let unknown = 0;
  let loading = 0;
  sortedEntries().forEach(({ tab, videoId }, index) => {
    if (!rows.has(tab.id)) rows.set(tab.id, createRow(tab.id));
    const row = rows.get(tab.id);
    const known = details.get(videoId);
    const title = titleOf(tab);
    row.thumbnail.style.backgroundImage = `url(${thumbnailUrl(videoId)})`;
    row.title.textContent = title;
    row.title.title = title;
    row.channel.textContent = known?.channel ?? '';
    row.close.setAttribute('aria-label', `Zamknij zakładkę: ${title}`);

    if (known === undefined) {
      loading++;
      row.length.textContent = '…';
    } else if (known === null) {
      unknown++;
      row.length.textContent = 'brak danych';
    } else if (known.live) {
      live++;
      row.length.textContent = 'na żywo';
    } else {
      total += known.seconds;
      row.length.textContent = formatTime(known.seconds);
    }
    const current = $('list').children[index];
    if (current !== row.item) $('list').insertBefore(row.item, current ?? null);
  });

  $('total').textContent = formatTime(total);
  $('count').textContent = countLabel(entries.length) + (loading ? `, wczytuję ${loading}…` : '');
  const skipped = [live && `na żywo: ${live}`, unknown && `bez danych o długości: ${unknown}`].filter(Boolean);
  $('note').textContent = `Poza sumą: ${skipped.join(', ')}.`;
  $('note').hidden = !skipped.length;
  $('empty').hidden = entries.length > 0;
  $('sort').hidden = entries.length < 2;
}

function countLabel(count) {
  const forms = { one: 'zakładka', few: 'zakładki' };
  return `${count} ${forms[new Intl.PluralRules('pl').select(count)] ?? 'zakładek'}`;
}

$('sort').addEventListener('click', ({ target }) => {
  const { key } = target.dataset;
  if (!key) return;
  // Ponowne kliknięcie tego samego kryterium odwraca kolejność.
  sort = { key, descending: key !== 'tabs' && key === sort.key && !sort.descending };
  chrome.storage.local.set({ sort });
  renderSort();
  render();
});

/** Zasady Chrome Web Store wymagają zgody, zanim rozszerzenie odczyta dane zakładek. */
async function askConsent() {
  $('consent').hidden = false;
  await new Promise((resolve) => $('agree').addEventListener('click', resolve, { once: true }));
  await chrome.storage.local.set({ consent: true });
  $('consent').hidden = true;
}

const { videos = {}, sort: savedSort, consent } = await chrome.storage.local.get(['videos', 'sort', 'consent']);
if (!consent) await askConsent();
$('app').hidden = false;
if (savedSort) sort = savedSort;
renderSort();
for (const [videoId, known] of Object.entries(videos)) details.set(videoId, known);
chrome.storage.local.remove('lengths'); // zapis z wersji 1.1 i starszych

for (const event of ['onUpdated', 'onRemoved', 'onMoved', 'onAttached', 'onReplaced']) {
  chrome.tabs[event].addListener(refresh);
}
refresh();
