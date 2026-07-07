// Shared helpers for comparing media sequence numbers (MSN) across the
// variants of a single HLS stream. Centralised here so App.js and
// ChildPlaylists.js always agree on what counts as a "gap".

// Variants of the same rendition set can briefly disagree on their MSN
// just because the poller catches each variant's playlist refresh at a
// slightly different moment — a few segments' worth of drift is normal.
// Only treat it as a real desync once it exceeds this tolerance.
export const MSN_GAP_TOLERANCE = 5;

const toNumericList = (msnValues) =>
  msnValues
    .filter((msn) => msn !== undefined && msn !== null && msn !== '' && !Number.isNaN(Number(msn)))
    .map(Number);

// Given a list of raw MSN values (one per variant), returns the most
// common value (the "reference"), whether the spread between the
// highest and lowest value exceeds the tolerance, and the size of that
// spread.
export const getMsnSyncInfo = (msnValues, tolerance = MSN_GAP_TOLERANCE) => {
  const numeric = toNumericList(msnValues);

  if (numeric.length === 0) {
    return { reference: null, hasGap: false, gapSize: 0 };
  }

  const freq = {};
  numeric.forEach((value) => {
    freq[value] = (freq[value] || 0) + 1;
  });

  let reference = numeric[0];
  let bestCount = 0;
  Object.entries(freq).forEach(([value, count]) => {
    if (count > bestCount) {
      bestCount = count;
      reference = Number(value);
    }
  });

  const max = Math.max(...numeric);
  const min = Math.min(...numeric);
  const gapSize = max - min;

  return { reference, hasGap: gapSize > tolerance, gapSize };
};

// Whether a single variant's MSN has drifted from the reference value by
// more than the tolerance (used to decide whether to flag it red).
export const deviatesFromReference = (msn, reference, tolerance = MSN_GAP_TOLERANCE) => {
  if (reference === null || reference === undefined) return false;
  if (msn === undefined || msn === null || msn === '') return false;
  const numericMsn = Number(msn);
  if (Number.isNaN(numericMsn)) return false;
  return Math.abs(numericMsn - reference) > tolerance;
};
