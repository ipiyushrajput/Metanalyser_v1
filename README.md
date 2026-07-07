# Metanalyser_v1 — HLS Metanalyser (frontend-only)

A tool that analyses the metadata of an HLS stream — its master playlist and
variant playlists — polls every variant once per second, compares the
`#EXT-X-MEDIA-SEQUENCE` (MSN) across variants and channels (ORIGIN, CDN,
MEDIATAILOR, PLAYBACK), and flags desyncs/gaps.

This version runs **entirely in the browser**. The old Python backend
(Flask + Socket.IO) has been removed: everything it did — resolving
redirects, fetching the master playlist, parsing variant URLs, and polling
each variant playlist for its media sequence number — is now handled by the
React frontend itself (see `frontend/src/utils/hlsMonitor.js`). There is no
backend server and no websocket dependency.

## Run

```bash
cd frontend
npm install
npm start
```

Then open http://localhost:3000, paste an HLS master playlist URL into a
channel card, and press **Start**.

## Build for production

```bash
cd frontend
npm run build
```

The output in `frontend/build/` is completely static and can be served from
any static file host.

## Note on CORS

Because playlists are now fetched by the browser instead of a server, the
stream origin/CDN must allow cross-origin requests (send
`Access-Control-Allow-Origin`). Streams that already play in the built-in
hls.js player meet this requirement — hls.js fetches the same manifests
from the browser too.
