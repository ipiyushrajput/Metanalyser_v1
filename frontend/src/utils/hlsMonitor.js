// Browser-side port of the old Python backend (backend/metanalyser.py).
// Everything the backend did — resolving redirects, fetching the master
// playlist, parsing variant URLs, and polling every variant once per
// second for its #EXT-X-MEDIA-SEQUENCE — now happens directly in the
// browser, so no backend server or websocket is needed.
//
// The handler callbacks mirror the old Socket.IO events one-to-one:
//   onMasterData(data)      <-  master_data_{type}   {data}
//   onVariantUrls(variants) <-  variant_urls_{type}  {variants}
//   onVariantData(payload)  <-  variant_data_{type}  {index, url, data, media_sequence}
//   onError(message)        <-  error_{type}         {message}
//   onStopped()             <-  monitor_stopped_{type}

const FETCH_TIMEOUT_MS = 10000; // same 10s timeout the backend used
const POLL_INTERVAL_MS = 1000; // 1-second cadence, matching the backend loop

// fetch() with the backend's 10-second timeout, cancellable from stop().
const fetchWithTimeout = async (url, stopSignal) => {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);
  const onStop = () => controller.abort();
  if (stopSignal) {
    if (stopSignal.aborted) controller.abort();
    else stopSignal.addEventListener('abort', onStop);
  }
  try {
    return await fetch(url, {
      signal: controller.signal,
      cache: 'no-store',
      redirect: 'follow'
    });
  } finally {
    clearTimeout(timer);
    if (stopSignal) stopSignal.removeEventListener('abort', onStop);
  }
};

// Port of backend fetch_playlist(): returns the playlist text and its
// #EXT-X-MEDIA-SEQUENCE (or null when the tag is absent). Also exposes
// response.url so the caller can learn the post-redirect URL — this
// replaces the backend's separate resolve_final_url() request.
export const fetchPlaylist = async (url, stopSignal) => {
  const response = await fetchWithTimeout(url, stopSignal);
  if (!response.ok) {
    throw new Error(`HTTP ${response.status} ${response.statusText} for ${url}`);
  }
  const playlistText = await response.text();
  const match = playlistText.match(/#EXT-X-MEDIA-SEQUENCE:(\d+)/);
  return {
    playlist: playlistText,
    mediaSequence: match ? parseInt(match[1], 10) : null,
    finalUrl: response.url
  };
};

const basenameOf = (fullUrl) => {
  const path = new URL(fullUrl).pathname;
  return path.substring(path.lastIndexOf('/') + 1);
};

// Port of backend parse_variant_urls(): pulls variant/rendition playlist
// URLs out of the master playlist, resolving relative paths against the
// master URL exactly like Python's urljoin did.
export const parseVariantUrls = (masterPlaylist, masterUrl) => {
  const variantUrls = [];
  masterPlaylist.split(/\r\n|\r|\n/).forEach((rawLine) => {
    const line = rawLine.trim();
    if (/^[^#].*\.m3u8/.test(line)) {
      const fullUrl = new URL(line, masterUrl).href;
      variantUrls.push({ url: fullUrl, filename: basenameOf(fullUrl) });
    } else if (line.includes('#EXT-X-MEDIA')) {
      const uriMatch = line.match(/URI="(.*?)"/);
      if (uriMatch) {
        const fullUrl = new URL(uriMatch[1], masterUrl).href;
        variantUrls.push({ url: fullUrl, filename: basenameOf(fullUrl) });
      }
    }
  });
  return variantUrls;
};

// Same validation handle_start_monitor() performed before spawning the
// monitoring thread.
const validateUrl = (rawUrl) => {
  const url = rawUrl.trim();
  let parsed;
  try {
    parsed = new URL(url);
  } catch (e) {
    throw new Error('Invalid URL format');
  }
  if (!parsed.protocol || !parsed.host) {
    throw new Error('Invalid URL format');
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new Error('Unsupported protocol');
  }
  return url;
};

const sleep = (ms, stopSignal) =>
  new Promise((resolve) => {
    const timer = setTimeout(done, ms);
    function done() {
      clearTimeout(timer);
      if (stopSignal) stopSignal.removeEventListener('abort', done);
      resolve();
    }
    if (stopSignal) {
      if (stopSignal.aborted) done();
      else stopSignal.addEventListener('abort', done);
    }
  });

// Port of backend monitor_hls(): one instance per stream type, exactly
// like the backend kept one monitoring thread per {session, type}.
export class HlsMonitor {
  constructor(handlers = {}) {
    this.handlers = handlers;
    this.stopController = new AbortController();
    this.stopped = false;
  }

  get stopSignal() {
    return this.stopController.signal;
  }

  start(rawUrl) {
    this.run(rawUrl).catch(() => {
      /* errors are already reported through onError */
    });
  }

  async run(rawUrl) {
    const { onMasterData, onVariantUrls, onVariantData, onError } = this.handlers;
    let url;
    try {
      url = validateUrl(rawUrl);
    } catch (e) {
      if (onError) onError(`Failed to start monitoring: ${e.message}`);
      return;
    }

    try {
      // fetch() follows redirects itself, so a single request both
      // resolves the final URL and retrieves the master playlist.
      const master = await fetchPlaylist(url, this.stopSignal);
      const finalUrl = master.finalUrl || url;
      if (this.stopped) return;
      if (onMasterData) onMasterData(master.playlist);

      const variantUrls = parseVariantUrls(master.playlist, finalUrl);
      if (onVariantUrls) onVariantUrls(variantUrls);

      // The backend's 1-second polling loop over every variant.
      while (!this.stopped) {
        const startTime = Date.now();
        for (let idx = 0; idx < variantUrls.length; idx += 1) {
          if (this.stopped) return;
          const variant = variantUrls[idx];
          try {
            const result = await fetchPlaylist(variant.url, this.stopSignal);
            if (this.stopped) return;
            if (onVariantData) {
              onVariantData({
                index: idx,
                url: variant.url,
                data: result.playlist,
                media_sequence: result.mediaSequence
              });
            }
          } catch (e) {
            if (this.stopped) return;
            if (onError) onError(`Error fetching variant: ${e.message}`);
          }
        }

        // Maintain the 1-second interval accounting for processing time.
        const elapsed = Date.now() - startTime;
        if (elapsed < POLL_INTERVAL_MS) {
          await sleep(POLL_INTERVAL_MS - elapsed, this.stopSignal);
        }
      }
    } catch (e) {
      if (this.stopped) return;
      if (onError) onError(`Monitoring failed: ${e.message}`);
    }
  }

  stop() {
    if (this.stopped) return;
    this.stopped = true;
    this.stopController.abort();
    if (this.handlers.onStopped) this.handlers.onStopped();
  }
}
