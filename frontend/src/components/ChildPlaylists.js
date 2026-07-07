import React, { useState, useEffect, useRef } from 'react';
import { getMsnSyncInfo, deviatesFromReference } from '../utils/msnSync';

const AUTO_RESUME_SECONDS = 120;

const formatCountdown = (totalSeconds) => {
  const m = Math.floor(totalSeconds / 60);
  const s = totalSeconds % 60;
  return `${m}:${s.toString().padStart(2, '0')}`;
};

const ChildPlaylists = ({ variants, variantData }) => {
  const [selectedTab, setSelectedTab] = useState(0);

  // Pausing freezes only the raw manifest text below so it can be read
  // without it scrolling/changing every poll cycle. It does NOT touch
  // variants/variantData themselves — those keep flowing in from the
  // parent exactly as before, so the MSN analysis stays live and accurate.
  const [isPaused, setIsPaused] = useState(false);
  const [frozenVariantData, setFrozenVariantData] = useState(null);
  const [remainingSeconds, setRemainingSeconds] = useState(AUTO_RESUME_SECONDS);

  const timeoutRef = useRef(null);
  const intervalRef = useRef(null);

  // Always derived from the live props — keeps working while paused.
  const reference = getMsnSyncInfo(
    variants.map((_, index) => variantData[index]?.media_sequence)
  ).reference;

  const clearTimers = () => {
    if (timeoutRef.current) {
      clearTimeout(timeoutRef.current);
      timeoutRef.current = null;
    }
    if (intervalRef.current) {
      clearInterval(intervalRef.current);
      intervalRef.current = null;
    }
  };

  const handleResume = () => {
    clearTimers();
    setIsPaused(false);
    setFrozenVariantData(null);
  };

  const handlePause = () => {
    setFrozenVariantData(variantData);
    setRemainingSeconds(AUTO_RESUME_SECONDS);
    setIsPaused(true);
  };

  useEffect(() => {
    if (!isPaused) return undefined;

    timeoutRef.current = setTimeout(() => {
      handleResume();
    }, AUTO_RESUME_SECONDS * 1000);

    intervalRef.current = setInterval(() => {
      setRemainingSeconds((prev) => (prev > 0 ? prev - 1 : 0));
    }, 1000);

    return clearTimers;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isPaused]);

  useEffect(() => clearTimers, []);

  // Only the manifest text reads from this — everything else (tabs'
  // alert dots, the MSN list) reads live `variantData` directly.
  const manifestSource = isPaused && frozenVariantData ? frozenVariantData : variantData;

  return (
    <div className='cpWraper'>
      <div className='cpCont'>
        <div className="panel-label">
          Child Playlists
          {isPaused && <span className="panel-label__meta panel-label__meta--paused">Paused</span>}
        </div>
        <div className="tabs">
          {variants.map((variant, index) => {
            const msn = variantData[index]?.media_sequence;
            const deviates = deviatesFromReference(msn, reference);

            return (
              <button
                key={index}
                className={`${selectedTab === index ? 'active' : ''}${deviates ? ' has-alert' : ''}`}
                onClick={() => setSelectedTab(index)}
                title={deviates ? 'MSN differs from the rest of this channel' : undefined}
              >
                {deviates && <span className="alert-dot" aria-hidden="true" />}
                {variant.filename || `Variant ${index + 1}`}
              </button>
            );
          })}
        </div>

        <div className="tab-content">
          {manifestSource[selectedTab]
            ? <pre className='childDta'>{manifestSource[selectedTab].data}</pre>
            : <div className="empty-state">Select a variant tab to view its playlist</div>
          }
        </div>

        <div className="pause-bar">
          {isPaused ? (
            <>
              <button type="button" className="btn btn--resume" onClick={handleResume}>
                ▶ Resume live updates
              </button>
              <span className="pause-bar__hint">
                Frozen view · auto-resumes in {formatCountdown(remainingSeconds)}
              </span>
            </>
          ) : (
            <button
              type="button"
              className="btn btn--pause"
              onClick={handlePause}
              disabled={variants.length === 0}
              title="Freeze this manifest view to inspect it — monitoring keeps running"
            >
              ⏸ Pause to inspect
            </button>
          )}
        </div>
      </div>

      <div className="msnCont">
        <div className="panel-label">MSN</div>
        <ul>
          {variants.map((variant, index) => {
            const msn = variantData[index]?.media_sequence;
            const numericMsn = Number(msn);
            const hasValue = msn !== undefined && msn !== null && msn !== '' && !Number.isNaN(numericMsn);
            const deviates = deviatesFromReference(msn, reference);
            const delta = deviates ? numericMsn - reference : 0;

            return (
              <li key={index} className={deviates ? 'is-gap' : ''}>
                <span>{variant.filename || `Variant ${index + 1}`}</span>
                <span className="msn-value">
                  {hasValue ? msn : 'N/A'}
                  {deviates && <span className="msn-delta">{delta > 0 ? `+${delta}` : delta}</span>}
                </span>
              </li>
            );
          })}
        </ul>
      </div>
    </div>
  );
};

export default ChildPlaylists;
