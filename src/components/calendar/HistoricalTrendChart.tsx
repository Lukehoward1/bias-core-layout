import { useRef, useEffect } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { TrendingUp, Info, RefreshCw } from "lucide-react";
import { getRelativeScale } from "@/lib/chartScale";

export interface ChartDataPoint {
  period: string;
  actual: number | null;
  forecast?: number;
}

const COL_W = 56;

function getYearToken(period: string): string {
  const apostIdx = period.indexOf("'");
  return apostIdx >= 0 ? period.slice(apostIdx) : period;
}

function fmtLabel(v: number, dp: number): string {
  const abs = Math.abs(v);
  if (abs >= 1_000_000) return `${(v / 1_000_000).toFixed(1)}M`;
  if (abs >= 1_000) return `${(v / 1_000).toFixed(0)}K`;
  return v.toFixed(dp);
}

function getBarGeom(
  v: number,
  lo: number,
  hi: number,
  hasZeroCross: boolean,
  zeroFromBottom: number,
  isOutlier: boolean,
): { bottom: number; height: number } {
  if (isOutlier) return { bottom: 0, height: 100 };
  const range = hi - lo;
  if (hasZeroCross) {
    if (v >= 0) return { bottom: zeroFromBottom, height: (v / range) * 100 };
    return { bottom: ((v - lo) / range) * 100, height: (-v / range) * 100 };
  }
  return { bottom: 0, height: ((v - lo) / range) * 100 };
}

interface BarSlotProps {
  v: number;
  dp: number;
  lo: number;
  hi: number;
  hasZeroCross: boolean;
  zeroFromBottom: number;
  outlierSet: Set<number>;
  period: string;
  isForecast: boolean;
}

function BarSlot({ v, dp, lo, hi, hasZeroCross, zeroFromBottom, outlierSet, period, isForecast }: BarSlotProps) {
  const isOut = outlierSet.has(v);
  const isNeg = v < 0;
  const { bottom, height } = getBarGeom(v, lo, hi, hasZeroCross, zeroFromBottom, isOut);

  // Label sits above the bar's visual top edge (the edge nearest to zero for negatives).
  // Forecast label is staggered 10px higher than the adjacent actual label to avoid overlap.
  const staggerPx = isForecast ? 10 : 0;
  const labelText = isOut ? `▲ ${fmtLabel(v, dp)}` : fmtLabel(v, dp);
  const labelColorClass = isOut
    ? "text-warning"
    : isForecast
      ? "text-muted-foreground"
      : "text-foreground/80";

  return (
    <div className="relative flex-1 h-full">
      <span
        className={`absolute left-1/2 -translate-x-1/2 text-[8px] leading-none whitespace-nowrap z-20 pointer-events-none tabular-nums ${labelColorClass}`}
        style={{ bottom: `calc(${bottom + height}% + ${2 + staggerPx}px)` }}
      >
        {labelText}
      </span>
      <div
        className={`absolute w-full transition-all duration-300 ${
          isForecast
            ? isNeg
              ? "border border-dashed border-primary/50 bg-primary/10 rounded-b"
              : "border border-dashed border-primary/50 bg-primary/10 rounded-t"
            : isOut
              ? "bg-warning/70 hover:bg-warning/90 rounded-t"
              : isNeg
                ? "bg-destructive/70 hover:bg-destructive/90 rounded-b"
                : "bg-primary hover:bg-primary/80 rounded-t"
        }`}
        style={{
          bottom: `${bottom}%`,
          height: `${Math.max(height, 0.5)}%`,
          minHeight: "4px",
        }}
        title={`${period} ${isForecast ? "Forecast" : "Actual"}: ${fmtLabel(v, dp)}`}
      />
    </div>
  );
}

// ── Chart body ────────────────────────────────────────────────────────────────

function ChartBody({ data }: { data: ChartDataPoint[] }) {
  const scrollRef = useRef<HTMLDivElement>(null);

  const all: number[] = [];
  for (const d of data) {
    if (d.actual !== null) all.push(d.actual);
    if (d.forecast !== undefined) all.push(d.forecast);
  }

  const { lo, hi, dp, ticks, toPct, hasZeroCross, zeroFromBottom, outlierSet } =
    getRelativeScale(all, { padPct: 0.12, outlierFactor: 3 });

  const totalWidth = Math.max(data.length * COL_W, 100);

  useEffect(() => {
    const el = scrollRef.current;
    if (el) el.scrollLeft = el.scrollWidth;
  }, [data]);

  return (
    <>
      <div className="flex gap-0">
        {/* Fixed y-axis panel — does not scroll */}
        <div className="relative w-8 shrink-0 pt-6">
          <div className="relative h-48">
            {ticks.map((tick) => (
              <div key={tick} className="absolute left-0 right-0" style={{ bottom: `${toPct(tick)}%` }}>
                <span className="absolute right-1 text-[9px] text-muted-foreground -translate-y-1/2 tabular-nums whitespace-nowrap">
                  {fmtLabel(tick, dp)}
                </span>
              </div>
            ))}
          </div>
          {/* Spacer matching x-axis height */}
          <div style={{ height: 32 }} />
        </div>

        {/* Scrollable plot area */}
        <div className="relative flex-1 overflow-hidden">
          {/* Left fade to hint scrollable content */}
          <div
            className="absolute left-0 top-0 bottom-0 w-6 pointer-events-none z-10"
            style={{ background: "linear-gradient(to right, hsl(var(--card)) 0%, transparent 100%)" }}
          />

          <div ref={scrollRef} className="overflow-x-auto overscroll-x-contain scrollbar-hidden">
            <div style={{ width: totalWidth, minWidth: "100%" }} className="pt-6">
              {/* Plot area */}
              <div className="relative h-48 border-l border-b border-border/50">
                {ticks.map((tick) => (
                  <div
                    key={tick}
                    className="absolute left-0 right-0 border-t border-border/30"
                    style={{ bottom: `${toPct(tick)}%` }}
                  />
                ))}
                {hasZeroCross && (
                  <div
                    className="absolute left-0 right-0 border-t-2 border-border/80 pointer-events-none"
                    style={{ bottom: `${zeroFromBottom}%` }}
                  />
                )}

                <div className="absolute inset-0 flex items-stretch">
                  {data.map((item, idx) => {
                    const prev = idx > 0 ? data[idx - 1] : null;
                    const isNewYear = prev != null && getYearToken(item.period) !== getYearToken(prev.period);
                    const beat =
                      item.actual !== null && item.forecast !== undefined
                        ? item.actual > item.forecast
                          ? "beat"
                          : item.actual < item.forecast
                            ? "miss"
                            : null
                        : null;

                    return (
                      <div key={idx} className="relative flex-none" style={{ width: COL_W }}>
                        {isNewYear && (
                          <div className="absolute left-0 top-0 bottom-0 w-px bg-primary/25 z-10" />
                        )}
                        <div className="absolute inset-0 flex items-stretch gap-0.5 px-1">
                          {item.actual !== null && (
                            <BarSlot
                              v={item.actual}
                              dp={dp}
                              lo={lo}
                              hi={hi}
                              hasZeroCross={hasZeroCross}
                              zeroFromBottom={zeroFromBottom}
                              outlierSet={outlierSet}
                              period={item.period}
                              isForecast={false}
                            />
                          )}
                          {item.forecast !== undefined && (
                            <BarSlot
                              v={item.forecast}
                              dp={dp}
                              lo={lo}
                              hi={hi}
                              hasZeroCross={hasZeroCross}
                              zeroFromBottom={zeroFromBottom}
                              outlierSet={outlierSet}
                              period={item.period}
                              isForecast={true}
                            />
                          )}
                        </div>
                        {beat && (
                          <span
                            className={`hidden sm:block absolute top-0.5 left-1/2 -translate-x-1/2 text-[8px] leading-none z-20 ${
                              beat === "beat" ? "text-success" : "text-destructive"
                            }`}
                          >
                            {beat === "beat" ? "▲" : "▼"}
                          </span>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* X-axis labels */}
              <div className="flex items-stretch" style={{ height: 32 }}>
                {data.map((item, idx) => {
                  const prev = idx > 0 ? data[idx - 1] : null;
                  const isNewYear = prev != null && getYearToken(item.period) !== getYearToken(prev.period);
                  const isForecastOnly = item.actual === null;
                  const apostIdx = item.period.indexOf("'");
                  const main = apostIdx > 0 ? item.period.slice(0, apostIdx).trim() : item.period;
                  const year = apostIdx > 0 ? item.period.slice(apostIdx) : null;

                  return (
                    <div
                      key={idx}
                      className="relative flex-none flex flex-col items-center justify-start pt-0.5"
                      style={{ width: COL_W }}
                    >
                      {isNewYear && year && (
                        <span className="absolute -left-0.5 top-0.5 text-[8px] text-primary/60 font-medium leading-none">
                          {year}
                        </span>
                      )}
                      <span
                        className={`text-[9px] leading-tight truncate ${
                          isForecastOnly ? "text-primary font-medium" : "text-muted-foreground"
                        }`}
                      >
                        {main}
                      </span>
                      {!isNewYear && year && (
                        <span className="text-[8px] text-muted-foreground/50 leading-tight">{year}</span>
                      )}
                      {isForecastOnly && (
                        <span className="text-[7px] text-primary/70 leading-tight">fcst</span>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        </div>
      </div>

      {data.length > 7 && (
        <p className="sm:hidden text-[10px] text-muted-foreground text-right mt-1 pr-1">
          ← scroll to see more
        </p>
      )}

      {/* Legend */}
      <div className="flex items-center gap-4 mt-4 pt-3 border-t border-border/50">
        <div className="flex items-center gap-2">
          <div className="w-3 h-3 rounded-sm bg-primary" />
          <span className="text-xs text-muted-foreground">Actual</span>
        </div>
        <div className="flex items-center gap-2">
          <div className="w-3 h-3 rounded-sm border border-dashed border-primary/50 bg-primary/10" />
          <span className="text-xs text-muted-foreground">Forecast</span>
        </div>
        <div className="hidden sm:flex items-center gap-2">
          <span className="text-[9px] text-success">▲</span>
          <span className="text-xs text-muted-foreground">beat</span>
          <span className="text-[9px] text-destructive ml-1">▼</span>
          <span className="text-xs text-muted-foreground">miss</span>
        </div>
      </div>

      {/* Interpretation bullets */}
      <div className="mt-4 pt-3 border-t border-border/50">
        <div className="flex items-center gap-1.5 mb-2">
          <Info className="h-3.5 w-3.5 text-muted-foreground" />
          <span className="text-xs font-medium text-muted-foreground">How to interpret</span>
        </div>
        <ul className="space-y-1.5">
          <li className="flex items-start gap-2 text-xs text-muted-foreground">
            <span className="w-1 h-1 rounded-full bg-primary mt-1.5 shrink-0" />
            <span>Rising trend indicates strengthening labour or economic performance</span>
          </li>
          <li className="flex items-start gap-2 text-xs text-muted-foreground">
            <span className="w-1 h-1 rounded-full bg-primary mt-1.5 shrink-0" />
            <span>Large deviations between releases may indicate market uncertainty</span>
          </li>
          <li className="flex items-start gap-2 text-xs text-muted-foreground">
            <span className="w-1 h-1 rounded-full bg-primary mt-1.5 shrink-0" />
            <span>Traders often compare last 6–12 months for seasonal bias</span>
          </li>
        </ul>
      </div>
    </>
  );
}

// ── Public component ──────────────────────────────────────────────────────────

interface HistoricalTrendChartProps {
  data: ChartDataPoint[];
  isLoading?: boolean;
}

export function HistoricalTrendChart({ data, isLoading = false }: HistoricalTrendChartProps) {
  const pastPoints = data.filter((d) => d.actual !== null);

  return (
    <Card>
      <CardHeader className="pb-2">
        <div className="flex items-center gap-2">
          <TrendingUp className="h-5 w-5 text-primary" />
          <CardTitle>Historical Trend</CardTitle>
        </div>
        <p className="text-sm text-muted-foreground mt-1">
          Performance trend — scroll left to view older releases
        </p>
      </CardHeader>
      <CardContent className="pt-4">
        {isLoading ? (
          <div className="flex items-center justify-center py-12 gap-3 text-muted-foreground">
            <RefreshCw className="h-4 w-4 animate-spin" />
            <span className="text-sm">Loading historical data…</span>
          </div>
        ) : pastPoints.length < 2 ? (
          <p className="text-sm text-muted-foreground text-center py-8">
            Not enough historical data to display a trend yet.
          </p>
        ) : (
          <ChartBody data={data} />
        )}
      </CardContent>
    </Card>
  );
}
