// src/components/trade/MobileMarketPanel.tsx
// Fixed bottom sheet (mobile only, hidden lg:+). Collapsed handle bar shows
// bias state + confidence + readiness count. Expands to ~85vh on tap or
// swipe-up; swipe-down or tap collapses.
//
// When inFullscreen=true the collapsed bar shows three per-role chips
// (timeframe label + direction arrow + confidence score) alongside the
// combined bias word, giving the user at-a-glance multi-TF info without
// expanding. Short landscape hides the bias word to save horizontal space;
// only the chips + chevron are shown in that case.

import { useState, useRef } from 'react';
import { ChevronUp, ChevronDown, TrendingUp, TrendingDown, Minus } from 'lucide-react';
import { TF_BY_CODE } from '@/data/timeframes';
import { MarketAwarenessPanel } from '@/components/trade/MarketAwarenessPanel';
import { ReadinessChecklist } from '@/components/trade/ReadinessChecklist';
import { DynamicRiskCell } from '@/components/trade/DynamicRiskCell';
import type { MarketContext } from '@/services/contextEngine';
import type { MarketQuote } from '@/services/marketData';
import type { TraderTimeframes, TfRole } from '@/services/traderTimeframes';
import type { TradeInstrument } from '@/data/tradeInstruments';
import type { CalendarEvent } from '@/data/calendarEvents';
import type { OhlcDataPoint } from '@/lib/mockOhlcData';
import type { DraSessionName } from '@/components/risk/DynamicRiskAdvisor';
import type { TriTimeframeBiasRole } from '@/services/candleData';

export interface MobileMarketPanelProps {
  symbol: string;
  instrument: TradeInstrument | null;
  context: MarketContext | null;
  resolvedTimeframes: TraderTimeframes;
  traderStyleLabel: string;
  chartBars: OhlcDataPoint[] | null;
  quote: MarketQuote | null;
  sentiment: number | null;
  upcomingRelevantEvents: CalendarEvent[];
  onOpenEvent?: (event: CalendarEvent) => void;
  session: DraSessionName | null;
  onOpenSlideOver: () => void;
  /** Pre-computed count from Trade.tsx so collapsed header stays accurate. */
  conditionsMet?: number;
  /**
   * When true, uses absolute positioning (instead of fixed) so the panel
   * stays inside the fullscreen chart wrapper rather than escaping to the
   * viewport root. Z-index is also lowered to stay within the wrapper's
   * stacking context. The collapsed bar also shows per-role chips.
   */
  inFullscreen?: boolean;
}

function HandleBiasIcon({ biasState }: { biasState: string | undefined }) {
  if (!biasState) return <Minus className="h-3.5 w-3.5 text-muted-foreground" />;
  if (biasState.startsWith('Bullish')) return <TrendingUp className="h-3.5 w-3.5 text-success" />;
  if (biasState.startsWith('Bearish')) return <TrendingDown className="h-3.5 w-3.5 text-destructive" />;
  return <Minus className="h-3.5 w-3.5 text-muted-foreground" />;
}

function RoleChip({ tfLabel, roleData }: { tfLabel: string; roleData: TriTimeframeBiasRole | undefined }) {
  const dir = roleData?.direction ?? 'neutral';
  const Arrow = dir === 'bullish' ? TrendingUp : dir === 'bearish' ? TrendingDown : Minus;
  const arrowClass = dir === 'bullish' ? 'text-success' : dir === 'bearish' ? 'text-destructive' : 'text-muted-foreground';
  return (
    <div className="flex items-center gap-0.5 shrink-0 rounded px-1 py-0.5 bg-muted/40 border border-border/40 leading-none">
      <span className="text-[10px] font-medium text-foreground">{tfLabel}</span>
      <Arrow className={`h-2.5 w-2.5 ${arrowClass}`} />
      {dir !== 'neutral' && roleData && (
        <span className="text-[10px] text-muted-foreground tabular-nums">{Math.round(roleData.confidence)}</span>
      )}
    </div>
  );
}

const FS_ROLES: readonly TfRole[] = ['bias', 'structure', 'entry'] as const;

export function MobileMarketPanel({
  symbol,
  instrument,
  context,
  resolvedTimeframes,
  traderStyleLabel,
  chartBars,
  quote,
  sentiment,
  upcomingRelevantEvents,
  onOpenEvent,
  session,
  onOpenSlideOver,
  conditionsMet: externalConditionsMet,
  inFullscreen = false,
}: MobileMarketPanelProps) {
  const [expanded, setExpanded] = useState(false);
  const [blockingRoles, setBlockingRoles] = useState<TfRole[]>([]);
  const [conditionsMet, setConditionsMet] = useState(0);

  // Vertical swipe-down detection to collapse
  const dragRef = useRef<{ startY: number } | null>(null);

  const onPointerDown = (e: React.PointerEvent) => {
    if (e.pointerType === 'mouse') return;
    dragRef.current = { startY: e.clientY };
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
  };
  const onPointerMove = (e: React.PointerEvent) => {
    if (!dragRef.current || !expanded) return;
    if (e.clientY - dragRef.current.startY > 60) {
      dragRef.current = null;
      setExpanded(false);
    }
  };
  const onPointerUp = () => { dragRef.current = null; };
  const onPointerCancel = () => { dragRef.current = null; };

  return (
    <div
      className={`${inFullscreen ? 'absolute' : 'fixed'} bottom-0 inset-x-0 ${inFullscreen ? 'z-[32]' : 'z-30'} lg:hidden bg-background border-t border-border overflow-hidden transition-[max-height] duration-300 ease-in-out ${
        expanded
          ? inFullscreen ? 'max-h-[calc(100dvh-44px)]' : 'max-h-[85vh]'
          : 'max-h-14 [@media_(orientation:landscape)_and_(max-height:500px)]:max-h-9'
      } ${inFullscreen ? 'flex flex-col' : ''}`}
    >
      {/* Handle bar — tap to toggle, swipe-down to collapse */}
      <div
        className="flex items-center justify-between px-4 cursor-pointer select-none h-14 [@media_(orientation:landscape)_and_(max-height:500px)]:h-9 shrink-0"
        role="button"
        aria-expanded={expanded}
        aria-label={expanded ? 'Collapse market details' : 'Expand market details'}
        onClick={() => setExpanded((v) => !v)}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerCancel}
      >
        {inFullscreen ? (
          /* Fullscreen collapsed bar: combined bias word (truncates) + three role chips.
             In short landscape the bias text section is hidden; only chips + chevron show. */
          <div className="flex items-center gap-1.5 min-w-0 flex-1 mr-2">
            {/* Bias text — hidden in short landscape to free up horizontal space */}
            <div className="flex items-center gap-1 min-w-0 [@media_(orientation:landscape)_and_(max-height:500px)]:hidden">
              <HandleBiasIcon biasState={context?.biasState} />
              <span className="text-sm font-semibold text-foreground truncate leading-none">
                {context?.biasState ?? '—'}
              </span>
              {context && (
                <span className="text-xs text-muted-foreground shrink-0 leading-none">
                  {Math.round(context.biasConfidence)}%
                </span>
              )}
            </div>
            {/* Three role chips — always visible in fullscreen collapsed mode */}
            <div className="flex items-center gap-1 shrink-0">
              {FS_ROLES.map((role) => (
                <RoleChip
                  key={role}
                  tfLabel={TF_BY_CODE[resolvedTimeframes[role]].label}
                  roleData={context?.perRole[role]}
                />
              ))}
            </div>
          </div>
        ) : (
          /* Normal (non-fullscreen) collapsed bar: combined bias + conditions count */
          <div className="flex items-center gap-2">
            <HandleBiasIcon biasState={context?.biasState} />
            <span className="text-sm font-semibold text-foreground leading-none">
              {context?.biasState ?? '—'}
            </span>
            {context && (
              <span className="text-xs text-muted-foreground">
                {Math.round(context.biasConfidence)}%
              </span>
            )}
            {context !== null && (
              <>
                <span className="text-muted-foreground/40 text-xs">·</span>
                <span className="text-xs text-muted-foreground">
                  {externalConditionsMet ?? conditionsMet} of 3
                </span>
              </>
            )}
          </div>
        )}

        <div className="flex items-center gap-1 shrink-0">
          <span className="hidden min-[380px]:inline text-[11px] text-muted-foreground">Details</span>
          {expanded ? (
            <ChevronDown className="h-4 w-4 text-muted-foreground" />
          ) : (
            <ChevronUp className="h-4 w-4 text-muted-foreground" />
          )}
        </div>
      </div>

      {/* Expanded content */}
      {expanded && (
        <div
          className={`overflow-y-auto px-4 space-y-3 ${inFullscreen ? 'flex-1 min-h-0' : 'pb-6 max-h-[calc(85vh-56px)] [@media_(orientation:landscape)_and_(max-height:500px)]:max-h-[calc(85vh-36px)]'}`}
          style={inFullscreen ? { paddingBottom: 'max(1.5rem, env(safe-area-inset-bottom, 0px))' } : undefined}
        >
          <MarketAwarenessPanel
            symbol={symbol}
            instrument={instrument}
            context={context}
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
            context={context}
            resolvedTimeframes={resolvedTimeframes}
            symbol={symbol}
            upcomingRelevantEvents={upcomingRelevantEvents}
            onBlockingRolesChange={setBlockingRoles}
            onConditionsMetChange={setConditionsMet}
          />
          <DynamicRiskCell
            symbol={symbol}
            session={session}
            onOpenSlideOver={onOpenSlideOver}
          />
        </div>
      )}
    </div>
  );
}
