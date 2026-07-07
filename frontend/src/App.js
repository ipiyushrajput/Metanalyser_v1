import React, { useState, useRef } from "react";
import Hls from "hls.js";
import MasterPlaylist from "./components/MasterPlaylist";
import ChildPlaylists from "./components/ChildPlaylists";
import { saveAs } from "file-saver";
import { getMsnSyncInfo, deviatesFromReference } from "./utils/msnSync";
import { HlsMonitor } from "./utils/hlsMonitor";

const STREAM_TYPES = ["ORIGIN", "CDN", "MEDIATAILOR", "PLAYBACK"];

const App = () => {
  const [urls, setUrls] = useState({
    ORIGIN: "",
    CDN: "",
    MEDIATAILOR: "",
    PLAYBACK: ""
  });

  const [isMonitoring, setIsMonitoring] = useState({
    ORIGIN: false,
    CDN: false,
    MEDIATAILOR: false,
    PLAYBACK: false
  });

  const [masterData, setMasterData] = useState({
    ORIGIN: "",
    CDN: "",
    MEDIATAILOR: "",
    PLAYBACK: ""
  });

  const [variants, setVariants] = useState({
    ORIGIN: [],
    CDN: [],
    MEDIATAILOR: [],
    PLAYBACK: []
  });

  const [variantData, setVariantData] = useState({
    ORIGIN: {},
    CDN: {},
    MEDIATAILOR: {},
    PLAYBACK: {}
  });

  const [reportData, setReportData] = useState({
    ORIGIN: {},
    CDN: {},
    MEDIATAILOR: {},
    PLAYBACK: {}
  });

  // Controls whether a channel card's body (controls + results) is shown.
  // Defaults to true so the URL field and buttons are visible right away —
  // no click needed to reach them.
  const [isExpanded, setIsExpanded] = useState({
    ORIGIN: true,
    CDN: true,
    MEDIATAILOR: true,
    PLAYBACK: true
  });

  const videoRefs = {
    ORIGIN: useRef(null),
    CDN: useRef(null),
    MEDIATAILOR: useRef(null),
    PLAYBACK: useRef(null)
  };

  const hlsRefs = {
    ORIGIN: useRef(null),
    CDN: useRef(null),
    MEDIATAILOR: useRef(null),
    PLAYBACK: useRef(null)
  };

  // One in-browser monitor per stream type — the frontend replacement for
  // the backend's per-session monitoring threads (see utils/hlsMonitor.js).
  const monitorsRef = useRef({});

  const toggleExpand = (type) => {
    setIsExpanded((prev) => ({ ...prev, [type]: !prev[type] }));
  };

  const startMonitoring = (type, url) => {
    setUrls((prev) => ({ ...prev, [type]: url }));
    setIsMonitoring((prev) => ({ ...prev, [type]: true }));

    // Replace any existing monitor for this type, exactly like the backend
    // stopped and replaced an already-running monitoring thread on restart.
    if (monitorsRef.current[type]) {
      monitorsRef.current[type].stop();
      delete monitorsRef.current[type];
    }

    const monitor = new HlsMonitor({
      onMasterData: (data) => {
        setMasterData((prev) => ({ ...prev, [type]: data }));
      },
      onVariantUrls: (variantList) => {
        setVariants((prev) => ({ ...prev, [type]: variantList }));
      },
      onVariantData: (data) => {
        setVariantData((prev) => ({
          ...prev,
          [type]: { ...prev[type], [data.index]: data }
        }));
        appendVariantToReport(type, data.index, data.data, data.url);
      },
      onError: (message) => {
        // The backend emitted error_{type} events that the UI never
        // rendered; keep the same behaviour by only logging them.
        console.error(`[${type}] ${message}`);
      }
    });
    monitorsRef.current[type] = monitor;
    monitor.start(url);

    if (Hls.isSupported() && videoRefs[type].current) {
      if (hlsRefs[type].current) {
        hlsRefs[type].current.destroy();
      }
      const hls = new Hls();
      hls.loadSource(url);
      hls.attachMedia(videoRefs[type].current);
      hls.on(Hls.Events.MANIFEST_PARSED, () => {
        videoRefs[type].current.play();
      });
      hlsRefs[type].current = hls;
    } else if (
      videoRefs[type].current &&
      videoRefs[type].current.canPlayType("application/vnd.apple.mpegurl")
    ) {
      videoRefs[type].current.src = url;
      videoRefs[type].current.addEventListener("loadedmetadata", () => {
        videoRefs[type].current.play();
      });
    }
  };

  const appendVariantToReport = (
    type,
    variantIndex,
    variantPlaylist,
    variantUrl
  ) => {
    setReportData((prev) => ({
      ...prev,
      [type]: {
        ...prev[type],
        [variantIndex]:
          (prev[type]?.[variantIndex] ||
            `\n\nVariant ${variantIndex} URL: ${variantUrl}\n`) +
          `\n\nVariant Playlist:\n${variantPlaylist}\n`
      }
    }));
  };

  const generateReportContent = (type) => {
    let reportContent = `Master Playlist:\n${masterData[type]}\n\n`;
    Object.keys(reportData[type] || {}).forEach((key) => {
      reportContent += `${reportData[type][key]}\n`;
    });
    return reportContent;
  };

  const stopMonitorInstance = (type) => {
    if (monitorsRef.current[type]) {
      monitorsRef.current[type].stop();
      delete monitorsRef.current[type];
    }
  };

  const stopMonitoringProcess = (type) => {
   // setIsStopped((prev) => ({ ...prev, [type]: true }));
    setIsMonitoring((prev) => ({ ...prev, [type]: false }));
    setMasterData((prev) => ({ ...prev, [type]: "" }));
    setVariants((prev) => ({ ...prev, [type]: [] }));
    setVariantData((prev) => ({ ...prev, [type]: {} }));

    stopMonitorInstance(type);
    if (hlsRefs[type].current) {
      hlsRefs[type].current.destroy();
      hlsRefs[type].current = null;
    }
    if (videoRefs[type].current) {
      videoRefs[type].current.pause();
      videoRefs[type].current.removeAttribute("src");
      videoRefs[type].current.load();
    }
  };

  const stopMonitoring = (type) => {
    setIsMonitoring((prev) => ({ ...prev, [type]: false }));
    setMasterData((prev) => ({ ...prev, [type]: "" }));
    setVariants((prev) => ({ ...prev, [type]: [] }));
    setVariantData((prev) => ({ ...prev, [type]: {} }));
    setReportData((prev) => ({ ...prev, [type]: {} })); // Clear report data

    stopMonitorInstance(type);
    if (hlsRefs[type].current) {
      hlsRefs[type].current.destroy();
      hlsRefs[type].current = null;
    }
    if (videoRefs[type].current) {
      videoRefs[type].current.pause();
      videoRefs[type].current.removeAttribute("src");
      videoRefs[type].current.load();
    }
    const reportContent = generateReportContent(type);
    const blob = new Blob([reportContent], {
      type: "text/plain;charset=utf-8"
    });
    saveAs(blob, `hls_metanalyzer_report_${type}.txt`);

      // Reset input field
    setUrls((prev) => ({ ...prev, [type]: '' }));

    // Remove all child nodes from the video player container
    const videoContainer = document.querySelector(`.video-player-${type}`);
    if (videoContainer) {
      while (videoContainer.firstChild) {
        videoContainer.removeChild(videoContainer.firstChild);
      }
      const videoElement = document.createElement('video');
      videoElement.className = 'video-player';
      videoElement.controls = true;
      videoElement.width = 600;
      videoElement.height = 400;
      videoElement.style.backgroundColor = 'black';
      videoRefs[type].current = videoElement;
      videoContainer.appendChild(videoElement);
    }
  };

  // Pure, read-only diagnostic: compares the media sequence number reported by
  // each variant of a given stream type. It does not touch any monitor/data
  // flow — it only reads the existing variants/variantData state to flag
  // when renditions of the same stream have drifted out of sequence by
  // more than the acceptable tolerance (see utils/msnSync.js).
  const computeMsnSync = (type) => {
    const entries = variants[type].map((variant, index) => ({
      index,
      label: variant.filename || `Variant ${index + 1}`,
      msn: variantData[type][index]?.media_sequence
    }));

    const { reference, hasGap, gapSize } = getMsnSyncInfo(entries.map((e) => e.msn));

    return { entries, reference, hasGap, gapSize };
  };

  const gapAlerts = STREAM_TYPES.filter(
    (type) => isMonitoring[type] && computeMsnSync(type).hasGap
  );

  const scrollToChannel = (type) => {
    const el = document.getElementById(`channel-${type}`);
    if (el) el.scrollIntoView({ behavior: "smooth", block: "start" });
  };

  return (
    <div className="app">
      <header className="app-header">
        <div className="app-header__mark">
          <img
            src="https://images.samsung.com/is/image/samsung/assets/in/tvs/smart-tv/samsung-tv-plus/samsung-tv-plus-icon.jpg"
            alt="Samsung TV Plus"
            style={{ height: '56px', width: '56px', borderRadius: '8px' }}
          />
        </div>
        <div className="app-header__text">
          <h1>HLS <span>Metanalyser</span></h1>
          <p className="app-header__sub">
            #EXT-X-MEDIA-SEQUENCE Comparison
          </p>
        </div>
      </header>

      {gapAlerts.length > 0 && (
        <div className="alert-banner" role="alert">
          <span className="alert-banner__icon">⚠</span>
          <span className="alert-banner__text">
            MSN desync detected on {gapAlerts.length} channel{gapAlerts.length > 1 ? "s" : ""}:
          </span>
          <span className="alert-banner__chips">
            {gapAlerts.map((type) => (
              <button
                key={type}
                type="button"
                className="alert-banner__chip"
                data-type={type}
                onClick={() => scrollToChannel(type)}
              >
                {type}
              </button>
            ))}
          </span>
        </div>
      )}

      <main className="channel-list">
        {STREAM_TYPES.map((type) => {
          const sync = computeMsnSync(type);
          const live = isMonitoring[type];
          const dotClass = live ? (sync.hasGap ? " live gap" : " live") : "";

          return (
            <section
              key={type}
              id={`channel-${type}`}
              className="channel-card"
              data-type={type}
            >
              <button
                type="button"
                className="channel-card__head"
                onClick={() => toggleExpand(type)}
                aria-expanded={isExpanded[type]}
              >
                <span className="channel-card__title">
                  <span className={`status-dot${dotClass}`}></span>
                  {type.charAt(0).toUpperCase() + type.slice(1).toLowerCase()} Monitoring
                </span>
                <span className="channel-card__meta">
                  {live && sync.reference !== null && sync.hasGap && (
                    <span className="pill pill--danger">⚠ Gap · Δ{sync.gapSize}</span>
                  )}
                  {live && sync.reference !== null && !sync.hasGap && (
                    <span className="pill pill--success">✓ Synced</span>
                  )}
                  {live && sync.reference === null && (
                    <span className="pill pill--idle">Connecting…</span>
                  )}
                  <span className="channel-card__toggle-label">
                    {isExpanded[type] ? "Hide" : "Show"}
                  </span>
                  <span className={`chev${isExpanded[type] ? " open" : ""}`}>▾</span>
                </span>
              </button>

              <div
                className="channel-card__body"
                style={{ display: isExpanded[type] ? "block" : "none" }}
              >
                <div className="control-row">
                  <div className="input-wrap">
                    <span className="input-wrap__tag">URL</span>
                    <input
                      type="text"
                      placeholder={`Enter ${type} HLS URL`}
                      value={urls[type]}
                      onChange={(e) =>
                        setUrls((prev) => ({ ...prev, [type]: e.target.value }))
                      }
                      disabled={isMonitoring[type]}
                    />
                  </div>
                  <div className="control-row__actions">
                    <button
                      className="btn btn--start"
                      onClick={() => startMonitoring(type, urls[type])}
                      disabled={isMonitoring[type]}
                      title="Begin monitoring this URL"
                    >
                      ▶ Start
                    </button>

                    <button
                      className="btn btn--stop"
                      onClick={() => stopMonitoringProcess(type)}
                      disabled={!isMonitoring[type]}
                      title="Stop monitoring (keeps collected report data)"
                    >
                      ■ Stop
                    </button>

                    <button
                      className="btn btn--export"
                      onClick={() => stopMonitoring(type)}
                      disabled={!isMonitoring[type]}
                      title="Stop monitoring and download the collected report"
                    >
                      ⇩ Export Report
                    </button>
                  </div>
                </div>

                <div className="stage" style={{ display: live ? "grid" : "none" }}>
                  <div className="video-player">
                    <div className="vdoWrap">
                      <video
                        ref={videoRefs[type]}
                        controls
                        width="600"
                        height="400"
                        style={{ backgroundColor: "black" }}
                      ></video>
                    </div>
                  </div>
                  <MasterPlaylist data={masterData[type]} />
                </div>

                <div className="vdoCont" style={{ display: live ? "block" : "none" }}>
                  <div className="playlists">
                    <ChildPlaylists
                      data={masterData[type]}
                      variants={variants[type]}
                      variantData={variantData[type]}
                    />
                  </div>
                </div>

                {!live && (
                  <div className="results-placeholder">
                    <p>
                      Enter URL and <strong>Start Analysing</strong> MSNs...
                    </p>
                  </div>
                )}
              </div>
            </section>
          );
        })}
      </main>

      {/* Sequence Ladder — replaces the plain MSN table with a visual
          comparison of media sequence numbers across variants, flagging
          any rendition that has drifted from the rest of the channel. */}
      <section className="ladder-section">
        <h2 className="ladder-section__title">
          Sequence Ladder
          <span>Media sequence numbers across channels</span>
        </h2>
        <div className="ladder">
          {STREAM_TYPES.map((type) => {
            const sync = computeMsnSync(type);
            return (
              <div className="ladder-row" key={type}>
                <span className="type-badge" data-type={type}>{type}</span>
                <div className="ladder-row__chips">
                  {sync.entries.length === 0 && (
                    <span className="empty-state empty-state--inline">No variants yet</span>
                  )}
                  {sync.entries.map((entry) => {
                    const hasValue =
                      entry.msn !== undefined && entry.msn !== null && entry.msn !== "" && !Number.isNaN(Number(entry.msn));
                    const deviates = deviatesFromReference(entry.msn, sync.reference);
                    const delta = deviates ? Number(entry.msn) - sync.reference : 0;
                    return (
                      <span key={entry.index} className={`chip${deviates ? " chip--danger" : ""}`}>
                        <span className="chip__label">{entry.label}</span>
                        <span className="chip__value">{hasValue ? entry.msn : "N/A"}</span>
                        {deviates && (
                          <span className="chip__delta">{delta > 0 ? `+${delta}` : delta}</span>
                        )}
                      </span>
                    );
                  })}
                </div>
                <span
                  className={`ladder-row__status ${
                    sync.hasGap ? "is-danger" : sync.reference !== null ? "is-success" : "is-idle"
                  }`}
                >
                  {sync.hasGap ? `⚠ Gap · Δ${sync.gapSize}` : sync.reference !== null ? "✓ Synced" : "—"}
                </span>
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
};

export default App;
