import { cleanTitle, formatTime, getDetails, getVideoId } from './youtube.js';

const PARALLEL_LOADS = 4;
const $ = (id) => document.getElementById(id);

const details = new Map(); // videoId -> { seconds, live }, null = nie udało się ustalić
const rows = new Map(); // tabId -> elementy wiersza
const queue = [];
const queued = new Set();
let entries = [];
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

/** Zapamiętuje długości tylko dla otwartych filmów, więc pamięć nie rośnie bez końca. */
function saveCache() {
  const lengths = {};
  for (const { videoId } of entries) {
    const known = details.get(videoId);
    if (known && !known.live) lengths[videoId] = known.seconds;
  }
  chrome.storage.local.set({ lengths });
}

function createRow(tabId) {
  const item = document.createElement('li');
  const open = document.createElement('button');
  const title = document.createElement('span');
  const length = document.createElement('span');
  const close = document.createElement('button');
  open.className = 'open';
  title.className = 'title';
  length.className = 'length';
  close.className = 'close';
  close.textContent = '×';
  close.title = 'Zamknij zakładkę';
  open.append(title, length);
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
  return { item, title, length, close };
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
  entries.forEach(({ tab, videoId }, index) => {
    if (!rows.has(tab.id)) rows.set(tab.id, createRow(tab.id));
    const row = rows.get(tab.id);
    const known = details.get(videoId);
    const title = cleanTitle(tab.title) || tab.url;
    row.title.textContent = title;
    row.title.title = title;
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
}

function countLabel(count) {
  const forms = { one: 'zakładka', few: 'zakładki' };
  return `${count} ${forms[new Intl.PluralRules('pl').select(count)] ?? 'zakładek'}`;
}

const { lengths = {} } = await chrome.storage.local.get('lengths');
for (const [videoId, seconds] of Object.entries(lengths)) details.set(videoId, { seconds, live: false });

for (const event of ['onUpdated', 'onRemoved', 'onMoved', 'onAttached', 'onReplaced']) {
  chrome.tabs[event].addListener(refresh);
}
refresh();
