const VIDEO_ID = /^[\w-]{11}$/;

/** Zwraca identyfikator filmu z adresu zakładki albo null, gdy to nie jest strona filmu. */
export function getVideoId(address) {
  if (!URL.canParse(address)) return null;
  const url = new URL(address);
  if (!/(^|\.)youtube\.com$/.test(url.hostname)) return null;
  const [, section, pathId] = url.pathname.split('/');
  const id = section === 'watch' ? url.searchParams.get('v')
    : section === 'shorts' || section === 'live' ? pathId
    : null;
  return VIDEO_ID.test(id ?? '') ? id : null;
}

export function thumbnailUrl(videoId) {
  return `https://i.ytimg.com/vi/${videoId}/mqdefault.jpg`;
}

/** Usuwa z tytułu zakładki licznik powiadomień i dopisek „- YouTube”. */
export function cleanTitle(title = '') {
  return title.replace(/^\(\d+\+?\)\s*/, '').replace(/\s+- YouTube( Music)?$/, '').trim();
}

export function formatTime(seconds) {
  const h = Math.floor(seconds / 3600);
  const m = Math.floor(seconds / 60) % 60;
  const s = String(seconds % 60).padStart(2, '0');
  return h ? `${h}:${String(m).padStart(2, '0')}:${s}` : `${m}:${s}`;
}

/** Zwraca { seconds, live, channel } albo null, gdy długości nie udało się ustalić. */
export async function getDetails(tab, videoId) {
  // Uśpionej zakładki nie da się odpytać bez wczytania jej od nowa.
  const fromTab = tab.discarded || tab.status !== 'complete' ? null : await readFromTab(tab.id, videoId);
  return fromTab ?? fetchDetails(videoId);
}

async function readFromTab(tabId, videoId) {
  const injection = chrome.scripting.executeScript({
    target: { tabId },
    world: 'MAIN',
    args: [videoId],
    func: (id) => {
      // Dane odtwarzacza, a nie video.duration, bo w trakcie reklamy to długość reklamy.
      for (const player of document.querySelectorAll('#movie_player, #shorts-player')) {
        const details = player.getPlayerResponse?.()?.videoDetails;
        if (details?.videoId === id) {
          return {
            seconds: Number(details.lengthSeconds),
            live: Boolean(details.isLive || details.isUpcoming),
            channel: details.author ?? '',
          };
        }
      }
      return null;
    },
  }).then(([frame]) => frame?.result ?? null, () => null);
  // Zamrożona zakładka może nie odpowiedzieć nigdy.
  const timeout = new Promise((resolve) => setTimeout(resolve, 1500, null));
  return valid(await Promise.race([injection, timeout]));
}

async function fetchDetails(videoId) {
  try {
    const response = await fetch(`https://www.youtube.com/watch?v=${videoId}`, {
      signal: AbortSignal.timeout(15000),
    });
    return response.ok ? parseWatchPage(await response.text(), videoId) : null;
  } catch {
    return null;
  }
}

export function parseWatchPage(html, videoId) {
  const start = html.indexOf(`"videoDetails":{"videoId":"${videoId}"`);
  if (start < 0) return null;
  const end = html.indexOf('"isLiveContent":', start);
  const details = html.slice(start, end < 0 ? start + 20000 : end);
  return valid({
    seconds: Number(details.match(/"lengthSeconds":"(\d+)"/)?.[1]),
    live: /"(isLive|isUpcoming)":true/.test(details),
    channel: JSON.parse(details.match(/"author":("(?:[^"\\]|\\.)*")/)?.[1] ?? '""'),
  });
}

function valid(details) {
  return details && (details.live || details.seconds > 0) ? details : null;
}
