// src/components/trade/FullscreenMarketPanel.tsx
// ─────────────────────────────────────────────────────────────
// Rendered as the `fullscreenPanel` render prop of CandlestickChart
// when isFullscreen is true. Contains NO new data fetching — all data
// is passed in from Trade.tsx which already has everything.
//
// panelOpen / onTogglePanel are owned by CandlestickChart (lifted in
// Change 1 of the fullscreen rework) and passed down here as props.
//
// Desktop (lg+):
//   • Compact status bar at top-left of the plot area, clickable to
//     toggle the drawer. Shows bias, confidence, readiness count, and
//     a DRA one-liner from the user's journal history.
//   • Sliding right-hand drawer (340px) that pushes the chart when open.
//
// Mobile (<lg):
//   • Renders MobileMarketPanel with inFullscreen=true so it uses
//     absolute positioning and stays inside the fixed fullscreen layer.
// ─────────────────────────────────────────────────────────────

import { useCallback, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { TrendingUp, TrendingDown, Minus, X, ChevronDown } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { MarketAwarenessPanel } from '@/components/trade/MarketAwarenessPanel';
import { ReadinessChecklist } from '@/components/trade/ReadinessChecklist';
import { DynamicRiskCell } from '@/components/trade/DynamicRiskCell';
import { InATradeButton, type EntryIntent } from '@/components/trade/InATradeButton';
import { MobileMarketPanel } from '@/components/trade/MobileMarketPanel';
import type { MarketContext } from '@/services/contextEngine';
import type { SessionPlan } from '@/hooks/use-session-plans';
import type { MarketQuote } from '@/services/marketData';
import type { TraderTimeframes, TfRole } from '@/services/traderTimeframes';
import type { TradeInstrument } from '@/data/tradeInstruments';
import type { CalendarEvent } from '@/data/calendarEvents';
import type { OhlcDataPoint } from '@/lib/mockOhlcData';
import type { DraSessionName } from '@/components/risk/DynamicRiskAdvisor';

export interface FullscreenMarketPanelProps {
  symbol: string;
  instrument: TradeInstrument | null;
  marketContext: MarketContext | null;
  resolvedTimeframes: TraderTimeframes;
  traderStyleLabel: string;
  chartBars: OhlcDataPoint[] | null;
  quote: MarketQuote | null;
  liveMid: number | null;
  sentiment: number | null;
  upcomingRelevantEvents: CalendarEvent[];
  tradeEntry: EntryIntent | null;
  conditionsMet: number;
  currentSession: DraSessionName | null;
  onOpenEvent: (event: CalendarEvent) => void;
  onOpenSlideOver: () => void;
  onEnterTrade: (e: EntryIntent) => void;
  onExitTrade: () => void;
  displayDecimals: number;
  panelOpen: boolean;
  onTogglePanel: () => void;
  plan?: SessionPlan;
  planIsLoading?: boolean;
}

export function FullscreenMarketPanel({
  symbol,
  instrument,
  marketContext,
  resolvedTimeframes,
  traderStyleLabel,
  chartBars,
  quote,
  liveMid,
  sentiment,
  upcomingRelevantEvents,
  tradeEntry,
  conditionsMet,
  currentSession,
  onOpenEvent,
  onOpenSlideOver,
  onEnterTrade,
  onExitTrade,
  displayDecimals,
  panelOpen,
  onTogglePanel,
  plan,
  planIsLoading = false,
}: FullscreenMarketPanelProps) {
  const navigate = useNavigate();
  const [blockingRoles, setBlockingRoles] = useState<TfRole[]>([]);
  const [draOneLiner, setDraOneLiner] = useState<string | null>(null);
  const [planExpanded, setPlanExpanded] = useState(false);
  // Stable callback so DynamicRiskCell's useEffect doesn't re-fire on every parent render.
  const handleOneLiner = useCallback((s: string | null) => setDraOneLiner(s), []);

  const biasDir = marketContext?.biasState.startsWith('Bullish') ? 'bullish'
    : marketContext?.biasState.startsWith('Bearish') ? 'bearish'
    : null;

  const BiasIcon = biasDir === 'bullish' ? TrendingUp
    : biasDir === 'bearish' ? TrendingDown
    : Minus;
  const biasIconClass = biasDir === 'bullish' ? 'text-success'
    : biasDir === 'bearish' ? 'text-destructive'
    : 'text-muted-foreground';
  const statusBgClass = biasDir === 'bullish'
    ? 'bg-success/10 border-success/20'
    : biasDir === 'bearish'
    ? 'bg-destructive/10 border-destructive/20'
    : 'bg-background/80 border-border/30';

  return (
    <>
      {/* ── Desktop status bar ───────────────────────────────────
          top-[52px] sits 8px below the 44px chart toolbar so it's clear
          of the top bar. Clickable — toggles the right-hand drawer. */}
      <div
        role="button"
        tabIndex={0}
        aria-label={panelOpen ? 'Close market panel' : 'Open market panel'}
        onClick={onTogglePanel}
        onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') onTogglePanel(); }}
        className={`absolute top-[52px] left-3 z-[22] hidden lg:flex items-center gap-1.5 px-2 py-1 rounded border backdrop-blur-sm cursor-pointer ${statusBgClass}`}
      >
        <BiasIcon className={`h-3 w-3 shrink-0 ${biasIconClass}`} />
        <span className="text-[11px] font-semibold text-foreground leading-none whitespace-nowrap">
          {marketContext?.biasState ?? '—'}
        </span>
        {marketContext && (
          <span className="text-[10px] text-muted-foreground leading-none">
            {Math.round(marketContext.biasConfidence)}%
          </span>
        )}
        <span className="text-muted-foreground/30 text-[10px]">·</span>
        <span className="text-[10px] text-muted-foreground leading-none whitespace-nowrap">
          {conditionsMet} of 3
        </span>
        {draOneLiner && (
          <>
            <span className="text-muted-foreground/30 text-[10px]">·</span>
            <span className="text-[10px] text-muted-foreground leading-none whitespace-nowrap">
              {draOneLiner}
            </span>
          </>
        )}
      </div>

      {/* ── Desktop right-hand drawer ────────────────────────────
          Slides in from right; starts below the chart toolbar (top-[44px])
          and to the left of the vertical toolbar (right-[40px]).
          translate-x-full pushes it fully off-screen when closed.
          CandlestickChart pushes the chart container's right offset to match. */}
      <div
        className={`absolute top-[44px] right-[40px] bottom-0 z-[24] hidden lg:flex flex-col overflow-hidden bg-background border-l border-border shadow-xl transition-transform duration-200 ease-in-out ${
          panelOpen ? 'translate-x-0' : 'translate-x-full pointer-events-none'
        }`}
        style={{ width: 340 }}
        aria-hidden={!panelOpen}
      >
        {/* Drawer header */}
        <div className="flex items-center justify-between px-4 py-2 border-b border-border shrink-0 bg-background/95">
          <span className="text-sm font-semibold text-foreground">{symbol}</span>
          <Button
            variant="ghost"
            size="sm"
            className="h-6 w-6 p-0 text-muted-foreground hover:text-foreground"
            onClick={onTogglePanel}
            aria-label="Close panel"
          >
            <X className="h-4 w-4" />
          </Button>
        </div>

        {/* Drawer body — scrollable */}
        <div className="flex-1 overflow-y-auto px-3 py-3 space-y-3">
          <MarketAwarenessPanel
            symbol={symbol}
            instrument={instrument}
            context={marketContext}
            resolvedTimeframes={resolvedTimeframes}
            traderStyleLabel={traderStyleLabel}
            chartBars={chartBars}
            quote={quote}
            sentiment={sentiment}
            upcomingRelevantEvents={upcomingRelevantEvents}
            blockingRoles={blockingRoles}
            onOpenEvent={onOpenEvent}
            pickerAsSheet
          />
          <ReadinessChecklist
            context={marketContext}
            resolvedTimeframes={resolvedTimeframes}
            symbol={symbol}
            upcomingRelevantEvents={upcomingRelevantEvents}
            onBlockingRolesChange={setBlockingRoles}
          />
          <DynamicRiskCell
            symbol={symbol}
            session={currentSession}
            onOpenSlideOver={onOpenSlideOver}
            onOneLiner={handleOneLiner}
          />
          <InATradeButton
            symbol={symbol}
            liveMidPrice={liveMid}
            active={tradeEntry !== null}
            entry={tradeEntry}
            displayDecimals={displayDecimals}
            onEnter={onEnterTrade}
            onExit={onExitTrade}
          />

          {/* My plan — collapsible */}
          <div className="border border-border rounded-lg overflow-hidden">
            <button
              type="button"
              className="w-full flex items-center justify-between px-3 py-2.5 text-sm font-medium text-foreground hover:bg-muted/50 transition-colors"
              onClick={() => setPlanExpanded((v) => !v)}
            >
              My plan
              <ChevronDown className={`h-4 w-4 text-muted-foreground transition-transform duration-200 ${planExpanded ? 'rotate-180' : ''}`} />
            </button>
            {planExpanded && (
              <div className="px-3 pb-3 pt-1 border-t border-border space-y-2.5">
                {planIsLoading ? (
                  <p className="text-sm text-muted-foreground">Loading…</p>
                ) : !(plan?.marketBias || plan?.keyLevels || plan?.tradeIdeas) ? (
                  <div className="space-y-1.5">
                    <p className="text-sm text-muted-foreground">No plan for today.</p>
                    <button
                      type="button"
                      onClick={() => navigate('/review?tab=planner')}
                      className="text-xs text-primary hover:underline"
                    >
                      Create plan →
                    </button>
                  </div>
                ) : (
                  <>
                    {plan?.marketBias && (
                      <div>
                        <p className="text-[11px] text-muted-foreground uppercase tracking-wide">Bias</p>
                        <p className="text-sm text-foreground">{plan.marketBias}</p>
                      </div>
                    )}
                    {plan?.keyLevels && (
                      <div>
                        <p className="text-[11px] text-muted-foreground uppercase tracking-wide">Key levels</p>
                        <p className="text-sm text-foreground line-clamp-3">{plan.keyLevels}</p>
                      </div>
                    )}
                    {plan?.tradeIdeas && (
                      <div>
                        <p className="text-[11px] text-muted-foreground uppercase tracking-wide">Trade ideas</p>
                        <p className="text-sm text-foreground line-clamp-3">{plan.tradeIdeas}</p>
                      </div>
                    )}
                    <button
                      type="button"
                      onClick={() => navigate('/review?tab=planner')}
                      className="text-xs text-primary hover:underline"
                    >
                      Edit plan →
                    </button>
                  </>
                )}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* ── Mobile bottom panel ──────────────────────────────────
          inFullscreen=true switches MobileMarketPanel from fixed to
          absolute so it stays inside the fullscreen layer. */}
      <MobileMarketPanel
        symbol={symbol}
        instrument={instrument}
        context={marketContext}
        resolvedTimeframes={resolvedTimeframes}
        traderStyleLabel={traderStyleLabel}
        chartBars={chartBars}
        quote={quote}
        sentiment={sentiment}
        upcomingRelevantEvents={upcomingRelevantEvents}
        onOpenEvent={onOpenEvent}
        session={currentSession}
        onOpenSlideOver={onOpenSlideOver}
        conditionsMet={conditionsMet}
        inFullscreen
      />
    </>
  );
}
