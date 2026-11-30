// src/components/CandlestickChart.tsx
// ─────────────────────────────────────────────────────────────
// Thin stateful wrapper over ChartEngine. Owns: chart style,
// crosshair toggle, OHLC hover toggle, active indicator list,
// fullscreen state, toolbars, and the live-candle hook.
//
// Same external props + ref API (CandlestickChartRef) as before,
// so AssetDetail compiles untouched.
// ─────────────────────────────────────────────────────────────

import { useCallback, useEffect, useMemo, useRef, useState, useImperativeHandle, forwardRef, type ReactNode, type CSSProperties } from 'react';
import { OhlcDataPoint, formatPrice, formatTime } from '@/lib/mockOhlcData';
import { ChartToolbar } from './ChartToolbar';
import { ChartVerticalToolbar } from './ChartVerticalToolbar';
import { ChartStyle } from './chart/ChartStyleSelector';
import { SavedBacktest } from './chart/SavedBacktestsDropdown';
import { Button } from '@/components/ui/button';
import { Maximize2, Minimize2 } from 'lucide-react';

import { ChartEngine, type ChartEngineRef } from './chart/ChartEngine';
import { useLiveCandle } from '@/hooks/use-live-candle';
import type { OverlayDescriptor } from '@/services/overlayBuilder';
import type { CalendarEvent } from '@/data/calendarEvents';
import { MOCK_CANDLES_ENABLED } from '@/lib/mockCandleGenerator';
import { loadSettings, saveSettings, type ChartSettings, resolveChartBackground } from '@/components/chart/ChartSettingsPopover';
import { useTheme } from '@/hooks/use-theme';

const PANEL_PREF_KEY = 'streambias.fullscreenPanel.v1';
const DRAWER_WIDTH = 340;

function readPanelPref(): boolean {
  try {
    const v = localStorage.getItem(PANEL_PREF_KEY);
    if (v !== null) return v === 'true';
  } catch { /* noop */ }
  return false;
}

function writePanelPref(open: boolean): void {
  try {
    localStorage.setItem(PANEL_PREF_KEY, String(open));
  } catch { /* noop */ }
}

interface CandlestickChartProps {
  data: OhlcDataPoint[];
  pair: string;
  timeframe: string;
  onTimeframeChange: (tf: string) => void;
  overlays?: OverlayDescriptor[];
  onEventMarkerClick?: (event: CalendarEvent) => void;
  savedBacktests?: SavedBacktest[];
  onSaveBacktest?: () => void;
  onLoadBacktest?: (id: string) => void;
  onCompareBacktests?: (ids: string[]) => void;
  /** Rendered inside the chart wrapper — stays visible in both normal and fullscreen mode. */
  children?: ReactNode;
  /** Rendered inside the chart wrapper ONLY while fullscreen is active.
   *  Called as a render prop so panel state (panelOpen, onTogglePanel) flows down. */
  fullscreenPanel?: (props: { panelOpen: boolean; onTogglePanel: () => void }) => ReactNode;
}

export interface CandlestickChartRef {
  zoomIn: () => void;
  zoomOut: () => void;
  resetView: () => void;
  toggleFullscreen: () => void;
}

export const CandlestickChart = forwardRef<CandlestickChartRef, CandlestickChartProps>(
  ({ data, pair, timeframe, onTimeframeChange, overlays, onEventMarkerClick, savedBacktests, onSaveBacktest, onLoadBacktest, onCompareBacktests, children, fullscreenPanel }, ref) => {
    const chartWrapperRef = useRef<HTMLDivElement>(null);
    const engineRef = useRef<ChartEngineRef>(null);

    const { theme: appTheme } = useTheme();

    const [crosshairEnabled, setCrosshairEnabled] = useState(true);
    const [ohlcEnabled, setOhlcEnabled] = useState(false);
    const [chartStyle, setChartStyle] = useState<ChartStyle>('candlestick');
    const [activeIndicators, setActiveIndicators] = useState<string[]>([]);
    const [isFullscreen, setIsFullscreen] = useState(false);
    const [chartSettings, setChartSettings] = useState<ChartSettings>(loadSettings);
    const [panelOpen, setPanelOpen] = useState<boolean>(readPanelPref);
    const [priceAxisWidth, setPriceAxisWidth] = useState(76);
    const [isDesktop, setIsDesktop] = useState<boolean>(() => {
      if (typeof window === 'undefined') return false;
      return window.matchMedia('(min-width: 1024px)').matches;
    });

    useEffect(() => {
      saveSettings(chartSettings);
    }, [chartSettings]);

    useEffect(() => {
      writePanelPref(panelOpen);
    }, [panelOpen]);

    useEffect(() => {
      const mql = window.matchMedia('(min-width: 1024px)');
      const handler = (e: MediaQueryListEvent) => setIsDesktop(e.matches);
      mql.addEventListener('change', handler);
      return () => mql.removeEventListener('change', handler);
    }, []);

    // Live candle: pair wrapper owns the symbol; pass canonical through.
    const lastBar = data.length > 0 ? data[data.length - 1] : null;
    const liveBar = useLiveCandle({ symbol: pair.toUpperCase(), timeframe, lastBar });

    const handleToggleIndicator = useCallback((id: string) => {
      setActiveIndicators((prev) =>
        prev.includes(id) ? prev.filter((i) => i !== id) : [...prev, id],
      );
    }, []);

    const handleRemoveIndicator = useCallback((id: string) => {
      setActiveIndicators((prev) => prev.filter((i) => i !== id));
    }, []);

    const handleZoomIn = useCallback(() => engineRef.current?.zoomIn(), []);
    const handleZoomOut = useCallback(() => engineRef.current?.zoomOut(), []);
    const handleReset = useCallback(() => engineRef.current?.resetView(), []);
    const handleToggleFullscreen = useCallback(() => setIsFullscreen((p) => !p), []);
    const handleTogglePanel = useCallback(() => setPanelOpen((p) => !p), []);

    // Keep --price-axis-width CSS var current so ChartOverlayController can position itself.
    // Threshold of 2px avoids spurious re-renders from sub-pixel LWC rounding.
    const handleAxisWidthChange = useCallback((w: number) => {
      setPriceAxisWidth((prev) => Math.abs(prev - w) > 2 ? w : prev);
    }, []);

    // Drawer is only real on desktop (lg+). Don't push or block ESC on mobile even
    // if the saved preference is true — the mobile panel handles itself separately.
    const drawerVisible = isFullscreen && panelOpen && isDesktop;

    // ESC: close drawer first (if visible at lg+), then exit fullscreen.
    // Skip if a Radix dialog/sheet is open — it handles ESC itself.
    useEffect(() => {
      const onKey = (e: KeyboardEvent) => {
        if (e.key !== 'Escape' || !isFullscreen) return;
        if (document.querySelector('[role="dialog"][data-state="open"]')) return;
        if (drawerVisible) {
          setPanelOpen(false);
        } else {
          setIsFullscreen(false);
        }
      };
      window.addEventListener('keydown', onKey);
      return () => window.removeEventListener('keydown', onKey);
    }, [isFullscreen, drawerVisible]);

    // Lock page scroll while fullscreen so the chart is the only scroll target.
    // Only touches body overflow while fullscreen and restores the previous value, so
    // it never clobbers scroll locks set by dialogs/sheets (e.g. the Support panel).
    useEffect(() => {
      if (!isFullscreen) return;
      const prev = document.body.style.overflow;
      document.body.style.overflow = 'hidden';
      return () => { document.body.style.overflow = prev; };
    }, [isFullscreen]);

    useImperativeHandle(ref, () => ({
      zoomIn: handleZoomIn,
      zoomOut: handleZoomOut,
      resetView: handleReset,
      toggleFullscreen: handleToggleFullscreen,
    }));

    const handleCrosshairToggle = useCallback((enabled: boolean) => {
      setCrosshairEnabled(enabled);
    }, []);

    // 32px on mobile (below lg) — saves ~8px of candle-plot width; 40px on lg+.
    const TOOLBAR_WIDTH = isDesktop ? 40 : 32;
    const TOOLBAR_HEIGHT = 44;

    // Right offset for chart engine + anchored overlays. Only push on lg+ where the
    // drawer actually exists; on mobile panelPushRight stays at TOOLBAR_WIDTH.
    const panelPushRight = drawerVisible ? TOOLBAR_WIDTH + DRAWER_WIDTH : TOOLBAR_WIDTH;

    const engineProps = useMemo(
      () => ({
        bars: data,
        liveBar,
        chartStyle,
        displayInterval: timeframe,
        pair,
        ohlcEnabled,
        crosshairEnabled,
        activeIndicators,
        overlays,
        onEventMarkerClick,
        formatPrice,
        formatTime,
        chartSettings,
        onAxisWidthChange: handleAxisWidthChange,
      }),
      [data, liveBar, chartStyle, timeframe, pair, ohlcEnabled, crosshairEnabled, activeIndicators, overlays, onEventMarkerClick, chartSettings, handleAxisWidthChange],
    );

    return (
      <div
        ref={chartWrapperRef}
        className={isFullscreen ? 'fixed inset-0 z-[100]' : 'relative w-full h-full'}
        style={{
          // CSS vars let ChartOverlayController position its toggle row accurately.
          '--toolbar-width': `${TOOLBAR_WIDTH}px`,
          '--price-axis-width': `${priceAxisWidth}px`,
          ...(isFullscreen ? {
            // 100dvh matches the visible viewport on iOS Safari (excludes browser toolbar).
            height: '100dvh',
            background: resolveChartBackground(chartSettings, appTheme),
            paddingBottom: 'env(safe-area-inset-bottom, 0px)',
            '--fs-panel-width': drawerVisible ? `${DRAWER_WIDTH}px` : '0px',
          } : {}),
        } as CSSProperties}
      >
        {/* Chart Toolbar - top bar */}
        <div
          className="absolute top-0 left-0 z-30"
          style={{ right: TOOLBAR_WIDTH, height: TOOLBAR_HEIGHT }}
        >
          <ChartToolbar
            timeframe={timeframe}
            onTimeframeChange={onTimeframeChange}
            crosshairEnabled={crosshairEnabled}
            onCrosshairToggle={handleCrosshairToggle}
            ohlcEnabled={ohlcEnabled}
            onOhlcToggle={setOhlcEnabled}
            chartStyle={chartStyle}
            onChartStyleChange={setChartStyle}
            activeIndicators={activeIndicators}
            onToggleIndicator={handleToggleIndicator}
            onRemoveIndicator={handleRemoveIndicator}
            savedBacktests={savedBacktests}
            onSaveBacktest={onSaveBacktest}
            onLoadBacktest={onLoadBacktest}
            onCompareBacktests={onCompareBacktests}
            chartSettings={chartSettings}
            onChartSettingsChange={setChartSettings}
          />
        </div>

        {/* Right-side Vertical Tools Panel */}
        <div
          className="absolute top-0 right-0 bottom-0 z-30"
          style={{ width: TOOLBAR_WIDTH }}
        >
          <div
            className="flex items-center justify-center border-b border-border/50 bg-background/95"
            style={{ height: TOOLBAR_HEIGHT }}
          >
            <Button
              variant="ghost"
              size="sm"
              className="h-10 w-8 lg:h-7 lg:w-7 p-0 text-muted-foreground hover:text-foreground hover:bg-muted transition-all"
              onClick={handleToggleFullscreen}
              aria-label={isFullscreen ? 'Exit fullscreen (Esc)' : 'Fullscreen chart'}
              title={isFullscreen ? 'Exit fullscreen (Esc)' : 'Fullscreen chart'}
            >
              {isFullscreen ? <Minimize2 className="h-5 w-5 lg:h-4 lg:w-4" /> : <Maximize2 className="h-5 w-5 lg:h-4 lg:w-4" />}
            </Button>
          </div>
          <div
            className={`absolute right-0 left-0 ${isFullscreen
              ? 'bottom-14 [@media_(orientation:landscape)_and_(max-height:500px)]:bottom-9 lg:bottom-0'
              : 'bottom-0'}`}
            style={{ top: TOOLBAR_HEIGHT }}
          >
            <ChartVerticalToolbar
              onZoomIn={handleZoomIn}
              onZoomOut={handleZoomOut}
              onReset={handleReset}
              showPanelButton={isFullscreen && fullscreenPanel != null}
              panelActive={drawerVisible}
              onTogglePanel={handleTogglePanel}
            />
          </div>
        </div>

        {/* Chart engine — in fullscreen, offset bottom for mobile collapsed bar and
            animate right offset so chart resizes smoothly as drawer opens/closes. */}
        <div
          className={`absolute left-0 ${
            isFullscreen
              ? 'bottom-14 [@media_(orientation:landscape)_and_(max-height:500px)]:bottom-9 lg:bottom-0 transition-[right] duration-200'
              : 'bottom-0'
          }`}
          style={{ top: TOOLBAR_HEIGHT, right: panelPushRight }}
        >
          <ChartEngine ref={engineRef} {...engineProps} />
        </div>

        {/* Data source label — inside plot area, left of price axis (axis ≈ 76px wide); hidden on mobile */}
        <div className="absolute bottom-[44px] z-20 hidden lg:block" style={{ right: panelPushRight + 76 + 8 }}>
          {MOCK_CANDLES_ENABLED ? (
            <span className="text-[10px] font-semibold text-amber-400 bg-amber-400/10 border border-amber-400/40 px-1.5 py-0.5 rounded">
              MOCK DATA
            </span>
          ) : (
            <span className="text-[10px] text-muted-foreground/70 bg-background/50 backdrop-blur-sm border border-border/40 px-1.5 py-0.5 rounded">
              Live Data
            </span>
          )}
        </div>

        {/* Fullscreen exit hint — desktop only; phones have a visible exit button */}
        {isFullscreen && (
          <div className="absolute bottom-[64px] z-20 hidden lg:block" style={{ right: panelPushRight + 8 }}>
            <span className="text-[10px] text-muted-foreground/40 bg-background/40 backdrop-blur-sm px-1.5 py-0.5 rounded">
              Press ESC to exit
            </span>
          </div>
        )}

        {/* Slot for overlay controls and other children. In fullscreen below lg, the
            wrapper mirrors the chart engine's bottom offset so ChartOverlayController's
            bottom-8 anchor resolves above the collapsed mobile bar, not behind it. */}
        <div
          className={isFullscreen
            ? 'absolute inset-x-0 top-0 bottom-14 [@media_(orientation:landscape)_and_(max-height:500px)]:bottom-9 lg:bottom-0 pointer-events-none'
            : 'absolute inset-0 pointer-events-none'}
        >
          {children}
        </div>

        {/* Fullscreen-only slot: status bar + market drawer + mobile bottom panel. */}
        {isFullscreen && fullscreenPanel && fullscreenPanel({ panelOpen, onTogglePanel: handleTogglePanel })}
      </div>
    );
  },
);
