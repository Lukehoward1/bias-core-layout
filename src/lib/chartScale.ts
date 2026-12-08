// Shared chart-scale utility.
// Computes a data-fitted, padded Y-axis range with outlier detection and nice
// tick values. Used by both custom CSS charts (HistoricalTrendChart) and
// recharts components (ReportBarChart, inline report charts).

export interface ChartScale {
  lo: number;
  hi: number;
  dp: number;              // decimal places for axis labels
  ticks: number[];         // nice values to draw grid/axis lines at
  toPct: (v: number) => number; // maps v to 0–100 CSS % for hand-built charts
  hasZeroCross: boolean;
  zeroFromBottom: number;  // % from bottom where zero baseline sits
  outlierSet: Set<number>; // by value — for hand-built charts
}

// ── Internal helpers ──────────────────────────────────────────────────────────

function decimalPlaces(span: number): number {
  if (span < 1) return 3;
  if (span < 10) return 2;
  if (span < 100) return 1;
  return 0;
}

// Multiply these factors against the range's magnitude to get candidate steps.
// No 2.5 / 0.25 — avoids awkward axis labels.
const NICE_FACTORS = [10, 5, 2, 1, 0.5, 0.2, 0.1];

function niceTicks(lo: number, hi: number): number[] {
  const range = hi - lo;
  if (range <= 0) return [parseFloat(lo.toFixed(10))];

  const mag = Math.pow(10, Math.floor(Math.log10(range)));
  let fallback: number[] | null = null;

  for (const factor of NICE_FACTORS) {
    const step = factor * mag;
    const start = Math.ceil(lo / step) * step;
    const result: number[] = [];
    for (let v = start; v <= hi + step * 0.001; v += step) {
      result.push(parseFloat(v.toFixed(10)));
    }
    if (result.length >= 4 && result.length <= 7) return result;
    if (result.length >= 3 && !fallback) fallback = result;
  }

  return (
    fallback ??
    Array.from({ length: 5 }, (_, i) =>
      parseFloat((lo + (range * i) / 4).toFixed(10)),
    )
  );
}

// ── Public API ────────────────────────────────────────────────────────────────

/**
 * Compute a data-fitted scale for a set of values.
 *
 * @param values - Raw data values to scale.
 * @param opts.padPct - Padding fraction on each side of the data range (default 0.12).
 * @param opts.includeZero - Force 0 into the effective range; use for counts /
 *   part-of-whole charts where zero is the natural baseline (default false).
 * @param opts.outlierFactor - Values whose distance to the remaining cluster edge
 *   exceeds this multiple of the cluster span are flagged as outliers (default 3).
 *   Pass 0 to disable.
 */
export function getRelativeScale(
  values: number[],
  opts: {
    padPct?: number;
    includeZero?: boolean;
    outlierFactor?: number;
  } = {},
): ChartScale {
  const { padPct = 0.12, includeZero = false, outlierFactor = 3 } = opts;

  if (values.length === 0) {
    return {
      lo: 0, hi: 1, dp: 0,
      ticks: [0, 1],
      toPct: (v) => v * 100,
      hasZeroCross: false, zeroFromBottom: 0,
      outlierSet: new Set(),
    };
  }

  // ── Outlier detection ─────────────────────────────────────────────────────
  const outlierSet = new Set<number>();
  if (outlierFactor > 0 && values.length >= 3) {
    for (const v of values) {
      const others = values.filter((x) => x !== v);
      const oMin = Math.min(...others);
      const oMax = Math.max(...others);
      const oSpan = oMax - oMin;
      if (oSpan > 0) {
        const dist = Math.min(Math.abs(v - oMin), Math.abs(v - oMax));
        if (dist > outlierFactor * oSpan) outlierSet.add(v);
      }
    }
  }

  // ── Effective range (excluding outliers) ──────────────────────────────────
  const eff =
    outlierSet.size < values.length
      ? values.filter((v) => !outlierSet.has(v))
      : values;

  let eMin = Math.min(...eff);
  let eMax = Math.max(...eff);

  if (includeZero) {
    eMin = Math.min(eMin, 0);
    eMax = Math.max(eMax, 0);
  }

  const eSpan = eMax - eMin;
  const pad =
    eSpan > 0
      ? eSpan * padPct
      : Math.abs(eMin) > 0
        ? Math.abs(eMin) * 0.1
        : 1;

  const lo = includeZero && eMin === 0 ? 0 : eMin - pad;
  const hi = eMax + pad;
  const dispSpan = hi - lo;

  const hasZeroCross = lo < 0 && hi > 0;
  const zeroFromBottom = hasZeroCross ? (-lo / dispSpan) * 100 : 0;

  const dp = decimalPlaces(eSpan > 0 ? eSpan : 1);
  const ticks = niceTicks(lo, hi);
  const toPct = (v: number) => ((v - lo) / dispSpan) * 100;

  return { lo, hi, dp, ticks, toPct, hasZeroCross, zeroFromBottom, outlierSet };
}
