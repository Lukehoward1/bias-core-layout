// src/pages/Journal.tsx
import React, { useEffect, useMemo, useState } from "react";
import { AppHeader } from "@/components/AppHeader";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Plus,
  TrendingUp,
  TrendingDown,
  ChevronLeft,
  ChevronRight,
  ChevronDown,
  Star,
  Printer,
  Lock,
  Zap,
  Pencil,
  Trash2,
  FileText,
  Upload,
  Download,
} from "lucide-react";
import { useDashboardLayout } from "@/hooks/use-dashboard-layout";
import { useTapHandler } from "@/hooks/use-tap-handler";
import { useIsMobile } from "@/hooks/use-mobile";
import { useSubscription } from "@/contexts/SubscriptionContext";
import { AddToDashboardButton } from "@/components/dashboard/AddToDashboardButton";
import { LockedBadge } from "@/components/journal/FeatureGate";
import { toast } from "sonner";
import {
  format,
  startOfMonth,
  endOfMonth,
  endOfDay,
  startOfWeek,
  endOfWeek,
  addDays,
  subDays,
  isSameMonth,
  addMonths,
  subMonths,
  addWeeks,
  subWeeks,
  isWithinInterval,
  parseISO,
} from "date-fns";
import { AreaChart, Area, XAxis, YAxis, Tooltip as RechartsTooltip, ResponsiveContainer } from "recharts";
import { ReportsOverview } from "@/components/reports/ReportsOverview";
import { ReportPreview } from "@/components/reports/ReportPreview";
import { ImportTradesDialog } from "@/components/journal/ImportTradesDialog";
import { ReportsPerformance } from "@/components/reports/ReportsPerformance";
import { ReportsSessions } from "@/components/reports/ReportsSessions";
import { ReportsAssets } from "@/components/reports/ReportsAssets";
import { ReportsSetupQuality } from "@/components/reports/ReportsSetupQuality";
import { ReportsPsychology } from "@/components/reports/ReportsPsychology";
import { ReportsRiskManagement } from "@/components/reports/ReportsRiskManagement";
import { ReportsTradeLog } from "@/components/reports/ReportsTradeLog";
import { ReportDateRangeFilter, DateRange } from "@/components/reports/ReportDateRangeFilter";
import { usePdfExport } from "@/hooks/use-pdf-export";
import { Link } from "react-router-dom";
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Switch } from "@/components/ui/switch";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { StrategyManager } from "@/components/journal/StrategyManager";
import { TagManager } from "@/components/journal/TagManager";
import { SessionPlanningTab } from "@/components/journal/SessionPlanningTab";
import { CombineAccountsToggle } from "@/components/shared/CombineAccountsToggle";
import { useStrategies } from "@/hooks/use-strategies";
import { useTags } from "@/hooks/use-tags";

const CONFLUENCE_OPTIONS = [
  "HTF Bias Aligned",
  "Key Level",
  "Session Open",
  "News Catalyst",
  "Structure Break",
  "Order Block",
  "Fair Value Gap",
  "Liquidity Sweep",
  "Trend Aligned",
  "Higher Timeframe Pattern",
] as const;

// ✅ Trading data (active account scope + stats)
import { useTradingData } from "@/hooks/use-trading-data";
import { ACTIVE_ACCOUNT_ALL, useAccountCombineMode } from "@/hooks/use-active-trading-account";
import { useHomeCurrency } from "@/hooks/use-home-currency";
import { currencySymbol } from "@/lib/currency";
import { useAccountAwareStats } from "@/hooks/use-account-aware-stats";
import { AccountAwareEquityChart } from "@/components/shared/AccountAwareEquityChart";
import { AccountAwareStat } from "@/components/shared/AccountAwareStat";

// ✅ Canonical trade type
import { type Trade as JournalTrade } from "@/hooks/use-journal-trades";
import type { LinkedAccount } from "@/hooks/use-linked-accounts";

// ✅ Instrument-aware P&L
import { getInstrumentBySymbol, calculateTradePnl } from "@/data/tradingInstruments";
import { WHITELIST_SYMBOLS } from "@/services/candleData";

/* =======================
   TYPES
======================= */

type Trade = JournalTrade;

type ExportFormat = "pdf" | "csv";

const REPORT_SECTIONS = [
  { id: "reports-overview", title: "Overview" },
  { id: "reports-performance", title: "Performance" },
  { id: "reports-sessions", title: "Sessions" },
  { id: "reports-assets", title: "Assets" },
  { id: "reports-setup", title: "Setup Quality" },
  { id: "reports-psychology", title: "Psychology" },
  { id: "reports-risk", title: "Risk Management" },
  { id: "reports-tradelog", title: "Trade Log" },
] as const;

const escapeCsv = (v: unknown) => {
  const s = String(v ?? "");
  if (/[",\n\r]/.test(s)) return `"${s.replace(/"/g, '""')}"`;
  return s;
};

const downloadTextFile = (filename: string, content: string, mime = "text/plain;charset=utf-8") => {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
};

const UNASSIGNED_ACCOUNT_VALUE = "__unassigned__";

/**
 * Normalize symbol input so "EUR/USD" or "eurusd" becomes "EURUSD"
 */
const normalizeSymbol = (s: string) => s.trim().toUpperCase().replace("/", "");

/**
 * Backward-compatible fallback formula (only if instrument metadata missing).
 */
const legacyFallbackPnl = (type: "Long" | "Short", entry: number, exit: number, lots: number) => {
  const raw = type === "Long" ? (exit - entry) * lots * 10000 : (entry - exit) * lots * 10000;
  return Math.round(raw);
};

/* =======================
   UI HELPERS
======================= */

function StarRating({ rating, onRatingChange }: { rating: number; onRatingChange: (rating: number) => void }) {
  return (
    <div className="flex gap-0.5">
      {[1, 2, 3, 4, 5].map((star) => (
        <button
          key={star}
          type="button"
          onClick={() => onRatingChange(star === rating ? 0 : star)}
          className="p-0.5 hover:scale-110 transition-transform"
        >
          <Star
            className={`h-4 w-4 ${star <= rating ? "fill-warning text-warning" : "text-muted-foreground/40"}`}
          />
        </button>
      ))}
    </div>
  );
}

function EquityCurveTooltip({ active, payload, sym }: any) {
  if (active && payload && payload.length) {
    const data = payload[0].payload;
    return (
      <div className="bg-card border border-border rounded-lg p-3 shadow-lg">
        <p className="text-xs text-muted-foreground mb-1">{data.formattedDate}</p>
        <p className={`text-sm font-semibold ${data.equity >= 0 ? "text-success" : "text-destructive"}`}>
          {data.equity >= 0 ? "+" : ""}{sym}{Number(data.equity || 0).toLocaleString()}
        </p>
        <p className="text-xs text-muted-foreground mt-1">{data.tradeCount} trades total</p>
      </div>
    );
  }
  return null;
}

interface EquityCurveCardProps {
  trades: JournalTrade[];
  accounts: LinkedAccount[];
  activeAccountId: string;
  primaryAccountId: string | null;
  isAdded: boolean;
  onAdd: () => void;
  onRemove: () => void;
}

function EquityCurveCard({ trades, accounts, activeAccountId, primaryAccountId, isAdded, onAdd, onRemove }: EquityCurveCardProps) {
  const { perAccount } = useAccountAwareStats(trades, accounts);

  return (
    <Card>
      <CardHeader>
        <div className="flex items-center justify-between">
          <CardTitle>Equity Curve</CardTitle>
          <div className="flex items-center gap-2">
            <AddToDashboardButton isAdded={isAdded} onAdd={onAdd} onRemove={onRemove} />
            <Badge variant="outline" className="text-xs">
              MT5 - Live
            </Badge>
          </div>
        </div>
      </CardHeader>
      <CardContent>
        <AccountAwareEquityChart
          perAccount={perAccount}
          activeAccountId={activeAccountId}
          primaryAccountId={primaryAccountId}
          chartHeight="h-56"
          curveType="relative"
        />
      </CardContent>
    </Card>
  );
}

/* =======================
   PAGE
======================= */

// Compact PnL formatter for narrow mobile day cells. Preserves the sign,
// currency symbol, and 1-2 significant digits: +£1,900 → "+£1.9k",
// +£12,345 → "+£12k", +£1,234,567 → "+£1.2m", small values stay whole.
function formatPnLCompact(pnl: number, sym: string): string {
  const sign = pnl > 0 ? "+" : pnl < 0 ? "-" : "";
  const abs = Math.abs(pnl);
  if (abs < 1000) return `${sign}${sym}${Math.round(abs)}`;
  if (abs < 10_000) return `${sign}${sym}${(abs / 1000).toFixed(1)}k`;
  if (abs < 1_000_000) return `${sign}${sym}${Math.round(abs / 1000)}k`;
  return `${sign}${sym}${(abs / 1_000_000).toFixed(1)}m`;
}

interface JournalProps {
  embedded?: boolean;
  view?: "journal" | "reports" | "planner";
}

export default function Journal({ embedded = false, view }: JournalProps = {}) {
  const tap = useTapHandler();
  const isMobile = useIsMobile();
  const [reportsTab, setReportsTab] = useState<string>("overview");
  const [currentMonth, setCurrentMonth] = useState(new Date());
  // Separate state for the mobile week-view pager, so switching viewport size
  // doesn't lose the user's position. Initialised to the current real-life
  // week (Monday-start) which is usually the most useful anchor.
  const [mobileWeekStart, setMobileWeekStart] = useState(() =>
    startOfWeek(new Date(), { weekStartsOn: 1 }),
  );
  const [showWeekends, setShowWeekends] = useState<boolean>(() => {
    try { return JSON.parse(localStorage.getItem("cal_show_weekends") ?? "false"); }
    catch { return false; }
  });
  useEffect(() => { localStorage.setItem("cal_show_weekends", JSON.stringify(showWeekends)); }, [showWeekends]);
  const [selectedDay, setSelectedDay] = useState<Date | null>(null);
  const [isDialogOpen, setIsDialogOpen] = useState(false);
  const [isAddTradeOpen, setIsAddTradeOpen] = useState(false);

  const { homeCurrency } = useHomeCurrency();
  const sym = currencySymbol(homeCurrency);

  // ✅ Active account scope + canonical journal actions
  const { activeAccountId, setActiveAccountId, activeAccountLabel, accounts, primaryAccount, viewTrades, journal } = useTradingData();

  // In "single mode" (specific account selected, or All Accounts + combine OFF),
  // reports show one account's data. When All Accounts is selected, that's the
  // primary account — never a cross-account blend, since currencies and balance
  // scales differ. Reports use this balance for the 2% risk threshold etc.
  const singleModeAccount =
    activeAccountId === ACTIVE_ACCOUNT_ALL
      ? primaryAccount
      : accounts.find(a => a.id === activeAccountId);
  const accountBalance = singleModeAccount?.balance;

  const [combineMode] = useAccountCombineMode();


  const {
    trades: allTrades,
    addManualTrade,
    updateManualTrade,
    deleteManualTrade,
    setTradeNotes,
    setTradeRating,
  } = journal;

  const accountNameById = useMemo(() => {
    const map = new Map<string, string>();
    accounts.forEach((a) => map.set(a.id, a.name));
    return map;
  }, [accounts]);

  const { exportToPdf, exportAllReports } = usePdfExport();

  const { limits } = useSubscription();
  const canAccessReports = limits.journal.reports;
  const canExportReports = limits.journal.exportReports;
  const canUseAutoJournaling = limits.journal.autoJournaling;

  const { strategies } = useStrategies();
  const [isStrategyManagerOpen, setIsStrategyManagerOpen] = useState(false);
  const [filterSetup, setFilterSetup] = useState("__all__");

  const { tags } = useTags();
  const [isTagManagerOpen, setIsTagManagerOpen] = useState(false);
  const [filterTags, setFilterTags] = useState<string[]>([]);

  // Per-account stats for the KPI row, respecting setup/tag filters (mirrors topStats filter logic)
  const kpiTrades = useMemo(
    () =>
      viewTrades
        .filter((t) => filterSetup === "__all__" || t.setup === filterSetup)
        .filter((t) => filterTags.length === 0 || filterTags.some((tag) => (t.tags ?? []).includes(tag))),
    [viewTrades, filterSetup, filterTags],
  );
  const { perAccount: kpiPerAccount } = useAccountAwareStats(kpiTrades, accounts);

  const availableSetups = useMemo(() => {
    const fromStrategies = strategies.map((s) => s.name);
    const fromTrades = Array.from(
      new Set(viewTrades.map((t) => t.setup).filter((s): s is string => Boolean(s))),
    );
    return Array.from(new Set([...fromStrategies, ...fromTrades])).sort();
  }, [strategies, viewTrades]);

  const { isCardOnDashboard, addCard, removeCard } = useDashboardLayout();

  // Dashboard pins
  const equityCurveCardId = "pinned-journal-equity";
  const isEquityCurveAdded = isCardOnDashboard(equityCurveCardId);

  const handleAddEquityCurve = () => {
    addCard(equityCurveCardId, true, "journal-equity");
    toast.success("Added to Dashboard");
  };

  const handleRemoveEquityCurve = () => {
    removeCard(equityCurveCardId);
    toast.success("Removed from Dashboard");
  };

  const dailyPerformanceCardId = "daily-performance";
  const isDailyPerformanceAdded = isCardOnDashboard(dailyPerformanceCardId);

  const handleAddDailyPerformance = () => {
    addCard(dailyPerformanceCardId, true, "daily-performance");
    toast.success("Pinned to Dashboard");
  };

  const handleRemoveDailyPerformance = () => {
    removeCard(dailyPerformanceCardId);
    toast.success("Unpinned from Dashboard");
  };

  const overviewCardIds = {
    totalPnl: "reports-kpi-total-pnl",
    avgRR: "reports-kpi-avg-rr",
    winRate: "reports-kpi-win-rate",
    expectancy: "reports-kpi-expectancy",
    bestDay: "reports-overview-best-day",
    worstDay: "reports-overview-worst-day",
    equity: "reports-overview-equity",
    rolling30: "reports-overview-rolling30",
    edge: "reports-overview-edge",
  };

  const performanceCardIds = {
    byDay: "reports-performance-by-day",
    bySession: "reports-performance-by-session",
    distribution: "reports-performance-distribution",
  };

  const sessionsCardIds = {
    comparison: "reports-sessions-comparison",
    recommendations: "reports-sessions-recommendations",
  };

  const assetsCardIds = {
    pnlChart: "reports-assets-pnl",
    table: "reports-assets-table",
  };

  const setupCardIds = {
    bestWorst: "reports-setup-best-worst",
    patterns: "reports-setup-patterns",
  };

  const psychologyCardIds = {
    sentiment: "reports-psychology-sentiment",
    triggers: "reports-psychology-triggers",
    improvement: "reports-psychology-improvement",
  };

  const riskCardIds = {
    kpis: "reports-risk-kpis",
    distribution: "reports-risk-distribution",
    discipline: "reports-risk-discipline",
  };

  const getCardPinState = (cardId: string) => ({
    isAdded: isCardOnDashboard(cardId),
    onAdd: () => {
      addCard(cardId, true, cardId);
      toast.success("Pinned to Dashboard");
    },
    onRemove: () => {
      removeCard(cardId);
      toast.success("Unpinned from Dashboard");
    },
  });

  const overviewPinStates = {
    totalPnl: getCardPinState(overviewCardIds.totalPnl),
    avgRR: getCardPinState(overviewCardIds.avgRR),
    winRate: getCardPinState(overviewCardIds.winRate),
    expectancy: getCardPinState(overviewCardIds.expectancy),
    bestDay: getCardPinState(overviewCardIds.bestDay),
    worstDay: getCardPinState(overviewCardIds.worstDay),
    equity: getCardPinState(overviewCardIds.equity),
    rolling30: getCardPinState(overviewCardIds.rolling30),
    edge: getCardPinState(overviewCardIds.edge),
  };

  const performancePinStates = {
    byDay: getCardPinState(performanceCardIds.byDay),
    bySession: getCardPinState(performanceCardIds.bySession),
    distribution: getCardPinState(performanceCardIds.distribution),
  };

  const sessionsPinStates = {
    comparison: getCardPinState(sessionsCardIds.comparison),
    recommendations: getCardPinState(sessionsCardIds.recommendations),
  };

  const assetsPinStates = {
    pnlChart: getCardPinState(assetsCardIds.pnlChart),
    table: getCardPinState(assetsCardIds.table),
  };

  const setupPinStates = {
    bestWorst: getCardPinState(setupCardIds.bestWorst),
    patterns: getCardPinState(setupCardIds.patterns),
  };

  const psychologyPinStates = {
    sentiment: getCardPinState(psychologyCardIds.sentiment),
    triggers: getCardPinState(psychologyCardIds.triggers),
    improvement: getCardPinState(psychologyCardIds.improvement),
  };

  const riskPinStates = {
    kpis: getCardPinState(riskCardIds.kpis),
    distribution: getCardPinState(riskCardIds.distribution),
    discipline: getCardPinState(riskCardIds.discipline),
  };

  // Date range filter for reports
  const [dateRange, setDateRange] = useState<DateRange>({
    from: subMonths(new Date(), 3),
    to: endOfDay(new Date()),
    label: "Last 3 Months",
  });

  const { firstTradeDate, lastTradeDate } = useMemo(() => {
    if (viewTrades.length === 0) return { firstTradeDate: undefined, lastTradeDate: undefined };
    const sortedDates = viewTrades.map((t) => parseISO(t.date)).sort((a, b) => a.getTime() - b.getTime());
    return { firstTradeDate: sortedDates[0], lastTradeDate: sortedDates[sortedDates.length - 1] };
  }, [viewTrades]);

  const filteredTrades = useMemo(() => {
    if (dateRange.label === "All Time") return viewTrades;
    return viewTrades.filter((t) => {
      const tradeDate = parseISO(t.date);
      return isWithinInterval(tradeDate, { start: dateRange.from, end: dateRange.to });
    });
  }, [viewTrades, dateRange]);

  const dateRangeLabel = `${format(dateRange.from, "MMM d, yyyy")} - ${format(dateRange.to, "MMM d, yyyy")}`;

  const tradesByAccount = useMemo(
    () =>
      accounts
        .map(a => ({ account: a, trades: filteredTrades.filter(t => t.accountId === a.id) }))
        .filter(({ trades }) => trades.length > 0),
    [filteredTrades, accounts],
  );

  // Trades to display when a report is in single-account mode: the selected
  // account's trades when a specific account is chosen, otherwise the primary
  // account's trades when "All Accounts" is selected. Never blended.
  const singleModeTrades = useMemo(() => {
    if (activeAccountId !== ACTIVE_ACCOUNT_ALL) return filteredTrades;
    if (!primaryAccount) return undefined;
    return filteredTrades.filter(t => t.accountId === primaryAccount.id);
  }, [filteredTrades, activeAccountId, primaryAccount]);

  // ✅ Top cards use viewTrades scoped by account + optional setup/tag filters
  const topStats = useMemo(() => {
    const base = viewTrades
      .filter((t) => filterSetup === "__all__" || t.setup === filterSetup)
      .filter((t) => filterTags.length === 0 || filterTags.some((tag) => (t.tags ?? []).includes(tag)));
    const totalTrades = base.length;
    const wins = base.filter((t) => t.pnl > 0).length;
    const totalPnl = base.reduce((sum, t) => sum + (t.pnl || 0), 0);
    const winRate = totalTrades > 0 ? Math.round((wins / totalTrades) * 100) : 0;

    const winningTrades = base.filter((t) => t.pnl > 0);
    const losingTrades = base.filter((t) => t.pnl < 0);
    const avgWin = winningTrades.length > 0 ? winningTrades.reduce((s, t) => s + t.pnl, 0) / winningTrades.length : 0;
    const avgLoss =
      losingTrades.length > 0 ? Math.abs(losingTrades.reduce((s, t) => s + t.pnl, 0) / losingTrades.length) : 1;
    const avgRR = avgLoss > 0 ? avgWin / avgLoss : 0;

    const posSum = winningTrades.reduce((s, t) => s + t.pnl, 0);
    const negSum = Math.abs(losingTrades.reduce((s, t) => s + t.pnl, 0));
    const profitFactor = posSum === 0 ? "0.00" : negSum === 0 ? "∞" : (posSum / negSum).toFixed(2);

    const avgWinner = winningTrades.length > 0 ? posSum / winningTrades.length : 0;
    const avgLoser = losingTrades.length > 0 ? negSum / losingTrades.length : 0;

    const sorted = [...base].sort((a, b) => a.date.localeCompare(b.date));
    let maxConsecWins = 0, maxConsecLosses = 0, curW = 0, curL = 0;
    for (const t of sorted) {
      if (t.pnl > 0) { curW++; maxConsecWins = Math.max(maxConsecWins, curW); curL = 0; }
      else if (t.pnl < 0) { curL++; maxConsecLosses = Math.max(maxConsecLosses, curL); curW = 0; }
      else { curW = 0; curL = 0; }
    }

    return { totalTrades, winRate, totalPnl, avgRR, profitFactor, maxConsecWins, maxConsecLosses, avgWinner, avgLoser };
  }, [viewTrades, filterSetup, filterTags]);

  const tradeSummary = useMemo(() => {
    const totalPnl = filteredTrades.reduce((sum, t) => sum + (t.pnl || 0), 0);
    const winningTrades = filteredTrades.filter((t) => t.pnl > 0);
    const losingTrades = filteredTrades.filter((t) => t.pnl < 0);
    const winRate = filteredTrades.length > 0 ? (winningTrades.length / filteredTrades.length) * 100 : 0;

    const avgWin =
      winningTrades.length > 0 ? winningTrades.reduce((sum, t) => sum + t.pnl, 0) / winningTrades.length : 0;
    const avgLoss =
      losingTrades.length > 0 ? Math.abs(losingTrades.reduce((sum, t) => sum + t.pnl, 0) / losingTrades.length) : 1;
    const avgRR = avgLoss > 0 ? avgWin / avgLoss : 0;

    const dailyPnl = filteredTrades.reduce(
      (acc, t) => {
        acc[t.date] = (acc[t.date] || 0) + (t.pnl || 0);
        return acc;
      },
      {} as Record<string, number>,
    );

    const dailyEntries = Object.entries(dailyPnl);
    const bestDay = dailyEntries.reduce(
      (best, [date, pnl]) => (pnl > (best?.pnl ?? -Infinity) ? { date, pnl } : best),
      null as { date: string; pnl: number } | null,
    );
    const worstDay = dailyEntries.reduce(
      (worst, [date, pnl]) => (pnl < (worst?.pnl ?? Infinity) ? { date, pnl } : worst),
      null as { date: string; pnl: number } | null,
    );

    return { totalPnl, winRate, avgRR, tradeCount: filteredTrades.length, bestDay, worstDay };
  }, [filteredTrades]);

  // Add trade form
  const [newTrade, setNewTrade] = useState({
    accountId: UNASSIGNED_ACCOUNT_VALUE,
    pair: "",
    type: "Long" as "Long" | "Short",
    entry: "",
    exit: "",
    lots: "",
    stopLoss: "",
    takeProfit: "",
    date: "",
    entryTime: "",
    exitTime: "",
    notes: "",
    rating: 0,
    setup: "",
    confluence: [] as string[],
    tags: [] as string[],
    statusOverride: "auto" as "auto" | "win" | "loss" | "breakeven",
  });
  const [pairIsManual, setPairIsManual] = useState(false);

  const openAddTrade = () => {
    setNewTrade({
      accountId: UNASSIGNED_ACCOUNT_VALUE,
      pair: "",
      type: "Long",
      entry: "",
      exit: "",
      lots: "",
      stopLoss: "",
      takeProfit: "",
      date: selectedDay ? format(selectedDay, "yyyy-MM-dd") : format(new Date(), "yyyy-MM-dd"),
      entryTime: "",
      exitTime: "",
      notes: "",
      rating: 0,
      setup: "",
      confluence: [],
      tags: [],
      statusOverride: "auto",
    });
    setPairIsManual(false);
    setIsAddTradeOpen(true);
  };

  const [isImportOpen, setIsImportOpen] = useState<boolean>(() => {
    try {
      const step = JSON.parse(localStorage.getItem("import_step") ?? "1");
      return step > 1;
    } catch { return false; }
  });
  useEffect(() => { localStorage.setItem("import_open", JSON.stringify(isImportOpen)); }, [isImportOpen]);

  // Reports dialog
  const [isReportsDialogOpen, setIsReportsDialogOpen] = useState(false);
  useEffect(() => { localStorage.setItem("rb_open", JSON.stringify(isReportsDialogOpen)); }, [isReportsDialogOpen]);

  // Multi-select — one or more preset types combine into a single generated
  // document (each as its own page). Persisted as JSON; falls back to the
  // old single-value "rb_type" localStorage key so existing users don't lose
  // their last selection.
  const [reportTypes, setReportTypes] = useState<string[]>(() => {
    try {
      const raw = localStorage.getItem("rb_types");
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed) && parsed.every((v) => typeof v === "string")) return parsed;
      }
      const legacy = localStorage.getItem("rb_type");
      return legacy ? [legacy] : ["overview"];
    } catch {
      return ["overview"];
    }
  });
  useEffect(() => {
    localStorage.setItem("rb_types", JSON.stringify(reportTypes));
  }, [reportTypes]);

  const toggleReportType = (id: string) => {
    setReportTypes((prev) => (prev.includes(id) ? prev.filter((t) => t !== id) : [...prev, id]));
  };

  const [reportDatePreset, setReportDatePreset] = useState<string>(() => {
    try { return localStorage.getItem("rb_date_preset") ?? "last-30"; } catch { return "last-30"; }
  });
  useEffect(() => { localStorage.setItem("rb_date_preset", reportDatePreset); }, [reportDatePreset]);

  const [customFrom, setCustomFrom] = useState<string>(() => {
    try { return localStorage.getItem("rb_custom_from") ?? ""; } catch { return ""; }
  });
  useEffect(() => { localStorage.setItem("rb_custom_from", customFrom); }, [customFrom]);

  const [customTo, setCustomTo] = useState<string>(() => {
    try { return localStorage.getItem("rb_custom_to") ?? ""; } catch { return ""; }
  });
  useEffect(() => { localStorage.setItem("rb_custom_to", customTo); }, [customTo]);

  const [reportAccountId, setReportAccountId] = useState<string>(ACTIVE_ACCOUNT_ALL);
  const [reportPair, setReportPair] = useState("__all__");

  // Current balance for whichever account is selected in the Reports dialog
  // (independent of the page's global active-account balance above) — used
  // by the Trade Log report to show opening/closing balance for the period.
  // Sum across accounts only when all share a currency; otherwise undefined.
  const reportAccountsShareCurrency = accounts.length > 0 && accounts.every(a => a.currency === accounts[0].currency);
  const reportAccountBalance = reportAccountId === ACTIVE_ACCOUNT_ALL
    ? (reportAccountsShareCurrency ? accounts.reduce((sum, a) => sum + (a.balance ?? 0), 0) : undefined)
    : accounts.find(a => a.id === reportAccountId)?.balance;
  const [exportFormat, setExportFormat] = useState<ExportFormat>("pdf");
  const defaultSelectedSectionIds = useMemo(() => REPORT_SECTIONS.map((s) => s.id), []);

  const [selectedSectionIds, setSelectedSectionIds] = useState<string[]>(() => {
    try {
      const stored = localStorage.getItem("rb_sections");
      if (stored) return JSON.parse(stored) as string[];
    } catch { /* ignore */ }
    return REPORT_SECTIONS.map((s) => s.id);
  });
  useEffect(() => { localStorage.setItem("rb_sections", JSON.stringify(selectedSectionIds)); }, [selectedSectionIds]);

  const [previewVisible, setPreviewVisible] = useState<boolean>(() => {
    try { return JSON.parse(localStorage.getItem("rb_preview_visible") ?? "false"); } catch { return false; }
  });
  useEffect(() => { localStorage.setItem("rb_preview_visible", JSON.stringify(previewVisible)); }, [previewVisible]);

  const [previewKey, setPreviewKey] = useState(0);
  const [printOnMount, setPrintOnMount] = useState(false);

  const [activeJournalTab, setActiveJournalTab] = useState<string>(() => {
    try { return localStorage.getItem("journal_active_tab") ?? "journal"; } catch { return "journal"; }
  });
  useEffect(() => { localStorage.setItem("journal_active_tab", activeJournalTab); }, [activeJournalTab]);
  const resolvedTab = embedded && view ? view : activeJournalTab;

  const resetReportBuilder = () => {
    ["rb_open", "rb_type", "rb_types", "rb_sections", "rb_date_preset", "rb_custom_from", "rb_custom_to", "rb_preview_visible"]
      .forEach((k) => localStorage.removeItem(k));
    setIsReportsDialogOpen(false);
    setReportTypes(["overview"]);
    setSelectedSectionIds(REPORT_SECTIONS.map((s) => s.id));
    setReportDatePreset("last-30");
    setCustomFrom("");
    setCustomTo("");
    setPreviewVisible(false);
  };
  const reportPreviewDateRange = useMemo(() => {
    const today = new Date();
    switch (reportDatePreset) {
      case "this-week": return { from: startOfWeek(today, { weekStartsOn: 1 as const }), to: today };
      case "this-month": return { from: startOfMonth(today), to: today };
      case "last-90": return { from: subDays(today, 90), to: today };
      case "custom": return {
        from: customFrom ? new Date(customFrom) : subDays(today, 30),
        to: customTo ? new Date(customTo) : today,
      };
      default: return { from: subDays(today, 30), to: today };
    }
  }, [reportDatePreset, customFrom, customTo]);


  const toggleSection = (id: string) => {
    setSelectedSectionIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  const buildCsvExport = () => {
    const lines: string[] = [];
    const now = format(new Date(), "yyyy-MM-dd HH:mm");

    lines.push(["StreamBias Export", "", ""].map(escapeCsv).join(","));
    lines.push(["Generated", now, ""].map(escapeCsv).join(","));
    lines.push(["Date Range", dateRangeLabel, ""].map(escapeCsv).join(","));
    lines.push(["Account Scope", activeAccountLabel, ""].map(escapeCsv).join(","));
    lines.push(["", "", ""].map(escapeCsv).join(","));

    const include = new Set(selectedSectionIds);

    if (include.has("reports-overview")) {
      lines.push(["SECTION", "Overview", ""].map(escapeCsv).join(","));
      lines.push(["Total P&L", tradeSummary.totalPnl, ""].map(escapeCsv).join(","));
      lines.push(["Profit Rate (%)", tradeSummary.winRate.toFixed(2), ""].map(escapeCsv).join(","));
      lines.push(["Avg R:R", Number.isFinite(tradeSummary.avgRR) ? tradeSummary.avgRR.toFixed(2) : "—", ""].map(escapeCsv).join(","));
      lines.push(["Trade Count", tradeSummary.tradeCount, ""].map(escapeCsv).join(","));
      lines.push(
        ["Best Day", tradeSummary.bestDay ? `${tradeSummary.bestDay.date} (${tradeSummary.bestDay.pnl})` : "N/A", ""]
          .map(escapeCsv)
          .join(","),
      );
      lines.push(
        [
          "Worst Day",
          tradeSummary.worstDay ? `${tradeSummary.worstDay.date} (${tradeSummary.worstDay.pnl})` : "N/A",
          "",
        ]
          .map(escapeCsv)
          .join(","),
      );
      lines.push(["", "", ""].map(escapeCsv).join(","));
    }

    if (include.has("reports-tradelog")) {
      lines.push(["SECTION", "Trade Log", ""].map(escapeCsv).join(","));
      const header = ["Date", "Account", "Pair", "Type", "Entry", "Exit", "Lots", "P&L", "Status", "Notes", "Rating"];
      lines.push(header.map(escapeCsv).join(","));

      filteredTrades.forEach((t) => {
        const accountLabel = t.accountId ? accountNameById.get(t.accountId) || t.accountId : "Unknown";
        lines.push(
          [t.date, accountLabel, t.pair, t.type, t.entry, t.exit, t.lots, t.pnl, t.status, t.notes ?? "", t.rating ?? 0]
            .map(escapeCsv)
            .join(","),
        );
      });

      lines.push(["", "", ""].map(escapeCsv).join(","));
    }

    const otherSections = REPORT_SECTIONS.filter(
      (s) => include.has(s.id) && s.id !== "reports-overview" && s.id !== "reports-tradelog",
    );

    otherSections.forEach((s) => {
      lines.push(["SECTION", s.title, ""].map(escapeCsv).join(","));
      lines.push(
        [
          "Note",
          "This section is visual in-app. PDF export captures the full formatted report cards for this section.",
          "",
        ]
          .map(escapeCsv)
          .join(","),
      );
      lines.push(["", "", ""].map(escapeCsv).join(","));
    });

    return lines.join("\n");
  };

  const handleExportAllReports = () => {
    const sessionHighlights = [
      "London session: Best performing with highest profit rate",
      "Consider reducing exposure during Asian session",
    ];
    const assetHighlights = filteredTrades.length > 0 ? [`Top pair by P&L: ${filteredTrades[0]?.pair || "N/A"}`] : [];
    const psychologyHighlights = ["Track emotional patterns in your notes for better insights"];

    exportAllReports(
      [
        { id: "reports-overview", title: "Overview" },
        { id: "reports-performance", title: "Performance" },
        { id: "reports-sessions", title: "Sessions", highlights: sessionHighlights },
        { id: "reports-assets", title: "Assets", highlights: assetHighlights },
        { id: "reports-setup", title: "Setup Quality" },
        { id: "reports-psychology", title: "Psychology", highlights: psychologyHighlights },
        { id: "reports-risk", title: "Risk Management" },
      ],
      {
        filename: `StreamBias-Full-Report-${format(new Date(), "yyyy-MM-dd")}`,
        dateRange: dateRangeLabel,
        userName: "John Trader",
        trades: tradeSummary,
      },
    );
  };

  const handleExportSelected = () => {
    if (!canExportReports) return;

    if (selectedSectionIds.length === 0) {
      toast.error("Select at least one section to export.");
      return;
    }

    if (exportFormat === "csv") {
      const csv = buildCsvExport();
      downloadTextFile(
        `StreamBias-Selected-Export-${format(new Date(), "yyyy-MM-dd")}.csv`,
        csv,
        "text/csv;charset=utf-8",
      );
      toast.success("CSV exported");
      setIsReportsDialogOpen(false);
      return;
    }

    const include = new Set(selectedSectionIds);

    const sessionHighlights = [
      "London session: Best performing with highest profit rate",
      "Consider reducing exposure during Asian session",
    ];
    const assetHighlights = filteredTrades.length > 0 ? [`Top pair by P&L: ${filteredTrades[0]?.pair || "N/A"}`] : [];
    const psychologyHighlights = ["Track emotional patterns in your notes for better insights"];

    const selectedPayload = REPORT_SECTIONS.filter((s) => include.has(s.id)).map((s) => {
      if (s.id === "reports-sessions") return { id: s.id, title: s.title, highlights: sessionHighlights };
      if (s.id === "reports-assets") return { id: s.id, title: s.title, highlights: assetHighlights };
      if (s.id === "reports-psychology") return { id: s.id, title: s.title, highlights: psychologyHighlights };
      return { id: s.id, title: s.title };
    });

    exportAllReports(selectedPayload as any, {
      filename: `StreamBias-Selected-Report-${format(new Date(), "yyyy-MM-dd")}`,
      dateRange: dateRangeLabel,
      userName: "John Trader",
      trades: tradeSummary,
    });

    toast.success("PDF export started");
    setIsReportsDialogOpen(false);
  };

  // ✅ Calendar day summaries use viewTrades, respecting setup + tag filters
  function getDailySummary(date: Date) {
    const dateStr = format(date, "yyyy-MM-dd");
    const dayTrades = viewTrades.filter(
      (t) =>
        t.date === dateStr &&
        (filterSetup === "__all__" || t.setup === filterSetup) &&
        (filterTags.length === 0 || filterTags.some((tag) => (t.tags ?? []).includes(tag))),
    );
    const totalPnl = dayTrades.reduce((sum, t) => sum + (t.pnl || 0), 0);
    return { trades: dayTrades, totalPnl, tradeCount: dayTrades.length };
  }

  const monthStart = startOfMonth(currentMonth);
  const monthEnd = endOfMonth(currentMonth);
  const calendarStart = startOfWeek(monthStart, { weekStartsOn: 1 });
  const calendarEnd = endOfWeek(monthEnd, { weekStartsOn: 1 });

  const calendarDays: Date[] = [];
  let day = calendarStart;
  while (day <= calendarEnd) {
    calendarDays.push(day);
    day = addDays(day, 1);
  }

  const handleDayClick = (date: Date) => {
    setSelectedDay(date);
    setIsDialogOpen(true);
  };

  const selectedDayTrades = selectedDay ? getDailySummary(selectedDay).trades : [];

  // Notes/rating editing in table (uses overrides; works for manual + synced)
  const [editingNoteId, setEditingNoteId] = useState<string | null>(null);
  const [noteValue, setNoteValue] = useState("");

  const handleNoteClick = (tradeId: string, currentNote: string) => {
    setEditingNoteId(tradeId);
    setNoteValue(currentNote || "");
  };

  const handleNoteSave = (tradeId: string) => {
    setTradeNotes(tradeId, noteValue);
    setEditingNoteId(null);
    setNoteValue("");
  };

  const handleRatingChange = (tradeId: string, rating: number) => {
    setTradeRating(tradeId, rating);
  };

  // Add trade (writes to canonical store, with correct default account behavior)
  const handleAddTrade = () => {
    if (!selectedDay || !newTrade.pair || !newTrade.entry || !newTrade.exit || !newTrade.lots) {
      toast.error("Please fill in all trade fields.");
      return;
    }

    const entry = parseFloat(newTrade.entry);
    const exit = parseFloat(newTrade.exit);
    const lots = parseFloat(newTrade.lots);

    if (!Number.isFinite(entry) || !Number.isFinite(exit) || !Number.isFinite(lots) || lots <= 0) {
      toast.error("Please enter valid numbers.");
      return;
    }

    const symbol = normalizeSymbol(newTrade.pair);

    const instrument = getInstrumentBySymbol(symbol);
    const pnl = instrument
      ? calculateTradePnl(instrument, entry, exit, lots, newTrade.type)
      : legacyFallbackPnl(newTrade.type, entry, exit, lots);

    // ✅ Account resolution:
    // 1) explicit dropdown selection
    // 2) viewing account (if not ALL)
    // 3) primary account
    // 4) undefined
    const explicitAccountId =
      newTrade.accountId && newTrade.accountId !== UNASSIGNED_ACCOUNT_VALUE ? newTrade.accountId : undefined;

    const viewingAccountId = activeAccountId !== ACTIVE_ACCOUNT_ALL ? activeAccountId : undefined;

    const resolvedAccountId = explicitAccountId || viewingAccountId || primaryAccount?.id || undefined;

    const sl = parseFloat(newTrade.stopLoss);
    let actualR: number | null = null;
    if (Number.isFinite(sl) && sl !== entry) {
      const raw = newTrade.type === "Long"
        ? (exit - entry) / (entry - sl)
        : (entry - exit) / (sl - entry);
      actualR = Math.round(raw * 100) / 100;
    }

    const trade: Trade = {
      id: Date.now().toString(),
      date: newTrade.date || (selectedDay ? format(selectedDay, "yyyy-MM-dd") : format(new Date(), "yyyy-MM-dd")),
      pair: symbol,
      type: newTrade.type,
      entry,
      exit,
      lots,
      pnl,
      status:
        newTrade.statusOverride !== "auto"
          ? newTrade.statusOverride
          : pnl > 0 ? "win" : pnl < 0 ? "loss" : "breakeven",
      notes: newTrade.notes,
      rating: newTrade.rating,
      actualR,
      entryTime: newTrade.entryTime || undefined,
      exitTime: newTrade.exitTime || undefined,
      accountId: resolvedAccountId,
      source: "manual",
      setup: newTrade.setup || undefined,
      confluence: newTrade.confluence,
      tags: newTrade.tags,
    };

    addManualTrade(trade);

    setNewTrade({
      accountId: UNASSIGNED_ACCOUNT_VALUE,
      pair: "",
      type: "Long",
      entry: "",
      exit: "",
      lots: "",
      stopLoss: "",
      takeProfit: "",
      date: "",
      entryTime: "",
      exitTime: "",
      notes: "",
      rating: 0,
      setup: "",
      confluence: [],
      tags: [],
      statusOverride: "auto",
    });
    setPairIsManual(false);
    setIsAddTradeOpen(false);
    toast.success("Trade added");
  };

  /* =======================
     ✅ EDIT / DELETE
  ======================= */

  const [isEditTradeOpen, setIsEditTradeOpen] = useState(false);
  const [editingTrade, setEditingTrade] = useState<Trade | null>(null);

  const openEditTrade = (trade: Trade) => {
    setEditingTrade(trade);
    setIsEditTradeOpen(true);
  };

  const closeEditTrade = () => {
    setIsEditTradeOpen(false);
    setEditingTrade(null);
  };

  const isSyncedTrade = (t: Trade) => t.source === "synced";

  const handleDeleteTrade = (trade: Trade) => {
    if (isSyncedTrade(trade)) return;

    const ok = window.confirm("Delete this trade? This cannot be undone.");
    if (!ok) return;

    deleteManualTrade(trade.id);
    toast.success("Trade deleted");
  };

  const handleSaveEditTrade = () => {
    if (!editingTrade) return;

    if (isSyncedTrade(editingTrade)) {
      setTradeNotes(editingTrade.id, editingTrade.notes ?? "");
      setTradeRating(editingTrade.id, editingTrade.rating ?? 0);
      toast.success("Saved");
      closeEditTrade();
      return;
    }

    const symbol = normalizeSymbol(editingTrade.pair);

    const entry = Number(editingTrade.entry);
    const exit = Number(editingTrade.exit);
    const lots = Number(editingTrade.lots);

    if (!symbol || !Number.isFinite(entry) || !Number.isFinite(exit) || !Number.isFinite(lots) || lots <= 0) {
      toast.error("Please enter valid trade values.");
      return;
    }

    const instrument = getInstrumentBySymbol(symbol);
    const pnl = instrument
      ? calculateTradePnl(instrument, entry, exit, lots, editingTrade.type)
      : legacyFallbackPnl(editingTrade.type, entry, exit, lots);

    updateManualTrade(editingTrade.id, {
      date: editingTrade.date,
      pair: symbol,
      type: editingTrade.type,
      entry,
      exit,
      lots,
      pnl,
      status: editingTrade.status,
      accountId: editingTrade.accountId,
      setup: editingTrade.setup || undefined,
      confluence: editingTrade.confluence ?? [],
      tags: editingTrade.tags ?? [],
    });

    setTradeNotes(editingTrade.id, editingTrade.notes ?? "");
    setTradeRating(editingTrade.id, editingTrade.rating ?? 0);

    toast.success("Trade updated");
    closeEditTrade();
  };

  return (
    <div className={embedded ? "space-y-6" : "p-6 space-y-6"}>
      {!embedded && <AppHeader title="Journal" />}

      <div className="max-w-7xl mx-auto space-y-6">
        <Tabs value={resolvedTab} onValueChange={!embedded ? setActiveJournalTab : undefined} className="w-full">
          {!embedded && (
            <TabsList>
              <TabsTrigger value="journal" className="text-sm" {...tap(() => setActiveJournalTab("journal"))}>
                Journal
              </TabsTrigger>
              <TabsTrigger value="planner" className="text-sm" {...tap(() => setActiveJournalTab("planner"))}>
                Planner
              </TabsTrigger>
              <TabsTrigger value="reports" className="text-sm" {...tap(() => setActiveJournalTab("reports"))}>
                Analytics
              </TabsTrigger>
            </TabsList>
          )}

          <TabsContent value="journal" className="space-y-6 mt-5">
            <Card className={!canUseAutoJournaling ? "border-muted" : "border-primary/30 bg-primary/5"}>
              <CardContent className="py-4">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-3">
                    <div
                      className={`h-10 w-10 rounded-full flex items-center justify-center ${
                        canUseAutoJournaling ? "bg-primary/10" : "bg-muted"
                      }`}
                    >
                      {canUseAutoJournaling ? (
                        <Zap className="h-5 w-5 text-primary" />
                      ) : (
                        <Lock className="h-5 w-5 text-muted-foreground" />
                      )}
                    </div>
                    <div>
                      <div className="flex items-center gap-2">
                        <p className="text-sm font-medium">Auto-Journaling</p>
                        {!canUseAutoJournaling && <LockedBadge requiredPlan="standard" />}
                      </div>
                      <p className="text-xs text-muted-foreground">
                        {canUseAutoJournaling
                          ? "Trades sync automatically from linked accounts"
                          : "Automatically sync trades from your broker"}
                      </p>
                    </div>
                  </div>
                  {!canUseAutoJournaling && (
                    <Button variant="outline" size="sm" asChild>
                      <Link to="/settings">Upgrade</Link>
                    </Button>
                  )}
                </div>
              </CardContent>
            </Card>

            {/* Filter bar: setup + tags + account */}
            {/* Mobile (<lg): flex-col rows. Desktop (lg+): flex-row single line */}
            <div className="flex flex-col gap-2 lg:flex-row lg:flex-wrap lg:items-center lg:justify-end lg:gap-2">

              {/* Row 1 mobile: Setup + Tags side by side */}
              <div className="grid grid-cols-2 gap-2 lg:contents">
                <Select value={filterSetup} onValueChange={setFilterSetup}>
                  <SelectTrigger className="h-10 lg:h-9 w-full lg:w-auto lg:min-w-[160px] text-xs gap-1.5">
                    <span className="text-muted-foreground">Setup:</span>
                    <SelectValue placeholder="All setups" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="__all__">All setups</SelectItem>
                    {availableSetups.map((name) => (
                      <SelectItem key={name} value={name}>{name}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>

                {tags.length > 0 ? (
                  <Popover>
                    <PopoverTrigger asChild>
                      <button className="h-10 lg:h-9 w-full lg:w-auto lg:min-w-[120px] px-2.5 rounded-md border border-input bg-background text-xs flex items-center gap-1.5 hover:bg-accent transition-colors">
                        <span className="text-muted-foreground">Tags:</span>
                        <span>{filterTags.length === 0 ? "All" : `${filterTags.length} selected`}</span>
                      </button>
                    </PopoverTrigger>
                    <PopoverContent className="w-52 p-2" align="end">
                      <div className="space-y-1">
                        <button
                          className="w-full text-left text-xs px-2 py-1.5 rounded hover:bg-muted transition-colors text-muted-foreground"
                          onClick={() => setFilterTags([])}
                        >
                          Clear filter
                        </button>
                        {tags.map((tag) => {
                          const active = filterTags.includes(tag.name);
                          return (
                            <button
                              key={tag.id}
                              className="w-full text-left text-xs px-2 py-1.5 rounded hover:bg-muted transition-colors flex items-center gap-2"
                              onClick={() =>
                                setFilterTags((prev) =>
                                  active ? prev.filter((t) => t !== tag.name) : [...prev, tag.name],
                                )
                              }
                            >
                              <span
                                className="h-2.5 w-2.5 rounded-full shrink-0"
                                style={{ backgroundColor: tag.color }}
                              />
                              <span className="flex-1 truncate">{tag.name}</span>
                              {active && <span className="text-primary font-medium">✓</span>}
                            </button>
                          );
                        })}
                      </div>
                    </PopoverContent>
                  </Popover>
                ) : (
                  <div />
                )}
              </div>

              {/* Row 2 mobile: Viewing full-width */}
              <Select value={activeAccountId} onValueChange={setActiveAccountId}>
                <SelectTrigger className="h-10 lg:h-9 w-full lg:w-auto lg:min-w-[160px] text-xs gap-1.5">
                  <span className="text-muted-foreground">Viewing:</span>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value={ACTIVE_ACCOUNT_ALL}>All Accounts</SelectItem>
                  {accounts.map((a) => (
                    <SelectItem key={a.id} value={a.id}>{a.name}</SelectItem>
                  ))}
                </SelectContent>
              </Select>

              {/* Row 3 mobile: Combine + Import side by side (or just Import) */}
              {accounts.length >= 2 ? (
                <div className="grid grid-cols-2 gap-2 lg:contents">
                  <CombineAccountsToggle />
                  <div className="flex justify-end lg:block">
                    <Button variant="outline" size="sm" className="h-10 lg:h-9 text-xs" onClick={() => setIsImportOpen(true)}>
                      <Upload className="h-3.5 w-3.5 mr-1.5" />
                      Import
                    </Button>
                  </div>
                </div>
              ) : (
                <div className="flex justify-end lg:block">
                  <Button variant="outline" size="sm" className="h-10 lg:h-9 text-xs" onClick={() => setIsImportOpen(true)}>
                    <Upload className="h-3.5 w-3.5 mr-1.5" />
                    Import
                  </Button>
                </div>
              )}
            </div>

            {/* Top stats (active scope) */}
            {isMobile ? (
              <Card>
                <CardContent className="p-0">
                  <div className="grid grid-cols-3">
                    {(
                      [
                        {
                          label: "Trades",
                          stat: (
                            <AccountAwareStat
                              perAccount={kpiPerAccount}
                              primaryAccountId={primaryAccount?.id ?? null}
                              activeAccountId={activeAccountId}
                              select={(s) => s.totalTrades}
                              format={(v) => String(v)}
                              sizeClass="text-xl font-bold whitespace-nowrap"
                            />
                          ),
                        },
                        {
                          label: "Win Rate",
                          stat: (
                            <AccountAwareStat
                              perAccount={kpiPerAccount}
                              primaryAccountId={primaryAccount?.id ?? null}
                              activeAccountId={activeAccountId}
                              select={(s) => s.winRate}
                              format={(v) => `${v}%`}
                              sizeClass="text-xl font-bold whitespace-nowrap"
                            />
                          ),
                        },
                        {
                          label: "Total P&L",
                          stat: (
                            <AccountAwareStat
                              perAccount={kpiPerAccount}
                              primaryAccountId={primaryAccount?.id ?? null}
                              activeAccountId={activeAccountId}
                              select={(s) => s.totalPnl}
                              format={(v) => formatPnLCompact(Number(v), sym)}
                              colorClass={(v) => (Number(v) >= 0 ? "text-success" : "text-destructive")}
                              sizeClass="text-xl font-bold whitespace-nowrap"
                            />
                          ),
                        },
                        {
                          label: "Avg R:R",
                          stat: (
                            <AccountAwareStat
                              perAccount={kpiPerAccount}
                              primaryAccountId={primaryAccount?.id ?? null}
                              activeAccountId={activeAccountId}
                              select={(s) => s.avgRR}
                              format={(v) => isNaN(Number(v)) ? "—" : Number(v).toFixed(1)}
                              subtitle={(v) => isNaN(Number(v)) ? "No R data" : null}
                              sizeClass="text-xl font-bold whitespace-nowrap"
                            />
                          ),
                        },
                        {
                          label: "Prof. Factor",
                          stat: (
                            <AccountAwareStat
                              perAccount={kpiPerAccount}
                              primaryAccountId={primaryAccount?.id ?? null}
                              activeAccountId={activeAccountId}
                              select={(s) => s.profitFactor}
                              format={(v) => String(v)}
                              sizeClass="text-xl font-bold whitespace-nowrap"
                            />
                          ),
                        },
                        {
                          label: "Breakevens",
                          stat: (
                            <AccountAwareStat
                              perAccount={kpiPerAccount}
                              primaryAccountId={primaryAccount?.id ?? null}
                              activeAccountId={activeAccountId}
                              select={(s) => `${s.breakevens} (${s.breakevenRate}%)`}
                              format={(v) => String(v)}
                              sizeClass="text-lg font-bold whitespace-nowrap"
                            />
                          ),
                        },
                      ] as { label: string; stat: React.ReactNode }[]
                    ).map(({ label, stat }, i) => (
                      <div
                        key={i}
                        className={`p-3 flex flex-col gap-1.5${i % 3 !== 2 ? " border-r border-border" : ""}${i < 3 ? " border-b border-border" : ""}`}
                      >
                        <span className="text-[10px] font-medium uppercase tracking-wide text-muted-foreground leading-none">
                          {label}
                        </span>
                        {stat}
                      </div>
                    ))}
                  </div>
                </CardContent>
              </Card>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-5">
                <Card>
                  <CardHeader className="pb-2">
                    <CardTitle className="text-sm font-medium text-muted-foreground">Total Trades</CardTitle>
                  </CardHeader>
                  <CardContent>
                    <AccountAwareStat
                      perAccount={kpiPerAccount}
                      primaryAccountId={primaryAccount?.id ?? null}
                      activeAccountId={activeAccountId}
                      select={(s) => s.totalTrades}
                      format={(v) => String(v)}
                    />
                  </CardContent>
                </Card>

                <Card>
                  <CardHeader className="pb-2">
                    <CardTitle className="text-sm font-medium text-muted-foreground">Profit Rate</CardTitle>
                  </CardHeader>
                  <CardContent>
                    <AccountAwareStat
                      perAccount={kpiPerAccount}
                      primaryAccountId={primaryAccount?.id ?? null}
                      activeAccountId={activeAccountId}
                      select={(s) => s.winRate}
                      format={(v) => `${v}%`}
                    />
                  </CardContent>
                </Card>

                <Card>
                  <CardHeader className="pb-2">
                    <CardTitle className="text-sm font-medium text-muted-foreground">Total P&amp;L</CardTitle>
                  </CardHeader>
                  <CardContent>
                    <AccountAwareStat
                      perAccount={kpiPerAccount}
                      primaryAccountId={primaryAccount?.id ?? null}
                      activeAccountId={activeAccountId}
                      select={(s) => s.totalPnl}
                      format={(v) => {
                        const n = Number(v);
                        return `${n >= 0 ? "+" : ""}${sym}${Number(Math.abs(n)).toLocaleString()}`;
                      }}
                      colorClass={(v) => (Number(v) >= 0 ? "text-success" : "text-destructive")}
                    />
                  </CardContent>
                </Card>

                <Card>
                  <CardHeader className="pb-2">
                    <CardTitle className="text-sm font-medium text-muted-foreground">Avg R:R</CardTitle>
                  </CardHeader>
                  <CardContent>
                    <AccountAwareStat
                      perAccount={kpiPerAccount}
                      primaryAccountId={primaryAccount?.id ?? null}
                      activeAccountId={activeAccountId}
                      select={(s) => s.avgRR}
                      format={(v) => isNaN(Number(v)) ? "—" : Number(v).toFixed(1)}
                      subtitle={(v) => isNaN(Number(v)) ? "No R data" : null}
                    />
                  </CardContent>
                </Card>

                <Card>
                  <CardHeader className="pb-2">
                    <CardTitle className="text-sm font-medium text-muted-foreground">Profit Factor</CardTitle>
                  </CardHeader>
                  <CardContent>
                    <AccountAwareStat
                      perAccount={kpiPerAccount}
                      primaryAccountId={primaryAccount?.id ?? null}
                      activeAccountId={activeAccountId}
                      select={(s) => s.profitFactor}
                      format={(v) => String(v)}
                    />
                  </CardContent>
                </Card>

                <Card>
                  <CardHeader className="pb-2">
                    <CardTitle className="text-sm font-medium text-muted-foreground">Breakevens</CardTitle>
                  </CardHeader>
                  <CardContent>
                    <AccountAwareStat
                      perAccount={kpiPerAccount}
                      primaryAccountId={primaryAccount?.id ?? null}
                      activeAccountId={activeAccountId}
                      select={(s) => `${s.breakevens} (${s.breakevenRate}%)`}
                      format={(v) => String(v)}
                    />
                  </CardContent>
                </Card>
              </div>
            )}

            {/* ✅ Equity curve uses active scope */}
            <EquityCurveCard
              trades={viewTrades}
              accounts={accounts}
              activeAccountId={activeAccountId}
              primaryAccountId={primaryAccount?.id ?? null}
              isAdded={isEquityCurveAdded}
              onAdd={handleAddEquityCurve}
              onRemove={handleRemoveEquityCurve}
            />

            {/* Daily Performance calendar (active scope) */}
            <Card>
              <CardHeader>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <CardTitle>Daily Performance</CardTitle>
                  <div className="flex flex-wrap items-center gap-2 sm:gap-3">
                    <label className="flex items-center gap-1.5 cursor-pointer select-none">
                      <span className="text-xs text-muted-foreground">Weekends</span>
                      <Switch
                        checked={showWeekends}
                        onCheckedChange={setShowWeekends}
                        className="scale-75 origin-right"
                      />
                    </label>
                    <AddToDashboardButton
                      isAdded={isDailyPerformanceAdded}
                      onAdd={handleAddDailyPerformance}
                      onRemove={handleRemoveDailyPerformance}
                    />
                    <div className="flex items-center gap-1">
                      <Button
                        variant="ghost"
                        size="icon"
                        className="h-8 w-8"
                        onClick={() => {
                          if (isMobile) setMobileWeekStart(subWeeks(mobileWeekStart, 1));
                          else setCurrentMonth(subMonths(currentMonth, 1));
                        }}
                      >
                        <ChevronLeft className="h-4 w-4" />
                      </Button>
                      <span className="text-sm font-medium min-w-[110px] text-center">
                        {isMobile
                          ? (() => {
                              const weekEnd = addDays(mobileWeekStart, 6);
                              return isSameMonth(mobileWeekStart, weekEnd)
                                ? `${format(mobileWeekStart, "MMM d")} – ${format(weekEnd, "d")}`
                                : `${format(mobileWeekStart, "MMM d")} – ${format(weekEnd, "MMM d")}`;
                            })()
                          : format(currentMonth, "MMMM yyyy")}
                      </span>
                      <Button
                        variant="ghost"
                        size="icon"
                        className="h-8 w-8"
                        onClick={() => {
                          if (isMobile) setMobileWeekStart(addWeeks(mobileWeekStart, 1));
                          else setCurrentMonth(addMonths(currentMonth, 1));
                        }}
                      >
                        <ChevronRight className="h-4 w-4" />
                      </Button>
                    </div>
                  </div>
                </div>
              </CardHeader>
              <CardContent>
                {(() => {
                  const dayNames = showWeekends
                    ? ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"]
                    : ["Mon", "Tue", "Wed", "Thu", "Fri"];
                  const numDayCols = dayNames.length;

                  // Mobile: week-at-a-time view. A full month grid can't fit 5-7
                  // day columns + a weekly-total column on a ~350px screen
                  // without unreadable PnL truncation. Instead we page by week
                  // (via the same prev/next arrows above, which are already
                  // conditional on isMobile) and show the weekly summary as a
                  // full-width strip below the day row rather than a squeezed
                  // 7th column.
                  if (isMobile) {
                    const weekDays: Date[] = Array.from({ length: 7 }, (_, i) =>
                      addDays(mobileWeekStart, i),
                    );
                    const visibleDays = showWeekends ? weekDays : weekDays.slice(0, 5);

                    const weekSummary = visibleDays.reduce(
                      (acc, d) => {
                        const s = getDailySummary(d);
                        return { pnl: acc.pnl + s.totalPnl, trades: acc.trades + s.tradeCount };
                      },
                      { pnl: 0, trades: 0 },
                    );

                    let stripBg = "bg-muted/20";
                    let stripPnlClass = "text-muted-foreground";
                    if (weekSummary.trades > 0) {
                      if (weekSummary.pnl > 0) {
                        stripBg = "bg-success/15";
                        stripPnlClass = "text-success";
                      } else if (weekSummary.pnl < 0) {
                        stripBg = "bg-destructive/15";
                        stripPnlClass = "text-destructive";
                      }
                    }

                    const mobileGridTemplate = `repeat(${numDayCols}, minmax(0, 1fr))`;

                    return (
                      <>
                        {/* Day-name header row */}
                        <div
                          className="grid gap-1.5 mb-1.5"
                          style={{ gridTemplateColumns: mobileGridTemplate }}
                        >
                          {(showWeekends ? dayNames : dayNames.slice(0, 5)).map((dayName) => (
                            <div
                              key={dayName}
                              className="text-center text-[11px] font-medium text-muted-foreground py-1"
                            >
                              {dayName}
                            </div>
                          ))}
                        </div>

                        {/* Day cells row */}
                        <div className="grid gap-1.5" style={{ gridTemplateColumns: mobileGridTemplate }}>
                          {visibleDays.map((date, dIdx) => {
                            const summary = getDailySummary(date);
                            const hasTrades = summary.tradeCount > 0;
                            let bgClass = "bg-muted/20";
                            let pnlColorClass = "text-muted-foreground";
                            if (hasTrades) {
                              if (summary.totalPnl > 0) {
                                bgClass = "bg-success/10";
                                pnlColorClass = "text-success";
                              } else if (summary.totalPnl < 0) {
                                bgClass = "bg-destructive/10";
                                pnlColorClass = "text-destructive";
                              } else {
                                bgClass = "bg-muted/30";
                              }
                            }
                            return (
                              <div
                                key={dIdx}
                                onClick={() => handleDayClick(date)}
                                {...tap(() => handleDayClick(date))}
                                className={`
                                  min-h-[72px] p-1.5 rounded-lg border border-border/50 flex flex-col
                                  min-w-0 overflow-hidden
                                  ${bgClass}
                                  cursor-pointer transition-colors
                                  select-none [-webkit-touch-callout:none]
                                `}
                              >
                                <span className="text-[11px] font-medium text-foreground leading-none mb-1">
                                  {format(date, "d")}
                                </span>
                                {hasTrades && (
                                  <>
                                    <span className={`text-xs font-bold mt-auto leading-tight ${pnlColorClass}`}>
                                      {formatPnLCompact(summary.totalPnl, sym)}
                                    </span>
                                    <span className="text-[10px] text-muted-foreground leading-none mt-0.5">
                                      {summary.tradeCount}t
                                    </span>
                                  </>
                                )}
                              </div>
                            );
                          })}
                        </div>

                        {/* Full-width weekly summary strip */}
                        <div
                          className={`mt-3 flex items-center justify-between px-3 py-2 rounded-md ${stripBg}`}
                        >
                          <span className="text-xs text-muted-foreground">This week</span>
                          <div className="flex items-center gap-3">
                            <span className={`text-sm font-semibold ${stripPnlClass}`}>
                              {weekSummary.trades > 0 ? formatPnLCompact(weekSummary.pnl, sym) : "—"}
                            </span>
                            <span className="text-xs text-muted-foreground">
                              {weekSummary.trades} trade{weekSummary.trades !== 1 ? "s" : ""}
                            </span>
                          </div>
                        </div>
                      </>
                    );
                  }

                  // Desktop: full month grid with the week-total column intact.
                  // minmax(0, 1fr) — cells share available width equally but
                  // never expand past their share if content is wider. Prevents
                  // long PnL strings ("+$12,345") from forcing the whole grid
                  // wider than the card on mobile.
                  const gridTemplate = `repeat(${numDayCols}, minmax(0, 1fr)) 0.5rem minmax(0, 0.8fr)`;

                  // Split calendarDays into weeks of 7 (Mon–Sun), then optionally drop Sat/Sun
                  const weeks: Date[][] = [];
                  for (let i = 0; i < calendarDays.length; i += 7) {
                    weeks.push(calendarDays.slice(i, i + 7));
                  }

                  return (
                    <>
                      {/* Header row */}
                      <div className="grid gap-2 mb-2" style={{ gridTemplateColumns: gridTemplate }}>
                        {dayNames.map((dayName) => (
                          <div key={dayName} className="text-center text-xs font-medium text-muted-foreground py-2">
                            {dayName}
                          </div>
                        ))}
                        {/* spacer */}
                        <div />
                        {/* Week header */}
                        <div className="text-center text-xs font-medium text-muted-foreground py-2">Week</div>
                      </div>

                      {/* Week rows */}
                      {weeks.map((week, weekIdx) => {
                        const visibleDays = showWeekends ? week : week.slice(0, 5);

                        // Weekly totals across visible days only (Mon–Fri or Mon–Sun)
                        const weekSummary = visibleDays.reduce(
                          (acc, d) => {
                            if (!isSameMonth(d, currentMonth)) return acc;
                            const s = getDailySummary(d);
                            return { pnl: acc.pnl + s.totalPnl, trades: acc.trades + s.tradeCount };
                          },
                          { pnl: 0, trades: 0 },
                        );

                        let weekBg = "";
                        let weekPnlClass = "text-muted-foreground";
                        if (weekSummary.trades > 0) {
                          if (weekSummary.pnl > 0) {
                            weekBg = "bg-success/15";
                            weekPnlClass = "text-success";
                          } else if (weekSummary.pnl < 0) {
                            weekBg = "bg-destructive/15";
                            weekPnlClass = "text-destructive";
                          } else {
                            weekBg = "bg-muted/20";
                          }
                        }

                        return (
                          <div
                            key={weekIdx}
                            className="grid gap-2 mb-2"
                            style={{ gridTemplateColumns: gridTemplate }}
                          >
                            {visibleDays.map((date, dIdx) => {
                              const summary = getDailySummary(date);
                              const isCurrentMonth = isSameMonth(date, currentMonth);
                              const hasTrades = summary.tradeCount > 0;

                              let bgClass = "bg-muted/20";
                              let pnlColorClass = "text-muted-foreground";
                              if (hasTrades) {
                                if (summary.totalPnl > 0) {
                                  bgClass = "bg-success/10 hover:bg-success/20";
                                  pnlColorClass = "text-success";
                                } else if (summary.totalPnl < 0) {
                                  bgClass = "bg-destructive/10 hover:bg-destructive/20";
                                  pnlColorClass = "text-destructive";
                                } else {
                                  bgClass = "bg-muted/30 hover:bg-muted/40";
                                }
                              }

                              return (
                                <div
                                  key={dIdx}
                                  onClick={() => isCurrentMonth && handleDayClick(date)}
                                  {...tap(() => { if (isCurrentMonth) handleDayClick(date); })}
                                  className={`
                                    min-h-[80px] p-2 rounded-lg border border-border/50 flex flex-col
                                    min-w-0 overflow-hidden
                                    ${bgClass}
                                    ${!isCurrentMonth ? "opacity-30" : "cursor-pointer"}
                                    transition-colors
                                    select-none [-webkit-touch-callout:none]
                                  `}
                                >
                                  <span className={`text-xs ${isCurrentMonth ? "text-foreground" : "text-muted-foreground"}`}>
                                    {format(date, "d")}
                                  </span>
                                  {hasTrades && isCurrentMonth && (
                                    <>
                                      <span className={`text-sm font-bold mt-auto ${pnlColorClass}`}>
                                        {summary.totalPnl >= 0 ? "+" : ""}{sym}{Number(summary.totalPnl || 0).toLocaleString()}
                                      </span>
                                      <span className="text-xs text-muted-foreground">
                                        {summary.tradeCount} trade{summary.tradeCount !== 1 ? "s" : ""}
                                      </span>
                                    </>
                                  )}
                                </div>
                              );
                            })}

                            {/* Spacer cell */}
                            <div />

                            {/* Weekly total cell */}
                            <div
                              className={`min-h-[80px] p-2 rounded-lg border border-border/30 flex flex-col justify-center items-center ${weekBg}`}
                            >
                              {weekSummary.trades > 0 && (
                                <>
                                  <span className={`text-xs font-semibold ${weekPnlClass}`}>
                                    {weekSummary.pnl >= 0 ? "+" : ""}{sym}{Number(weekSummary.pnl || 0).toLocaleString()}
                                  </span>
                                  <span className="text-xs text-muted-foreground mt-0.5">
                                    {weekSummary.trades} trade{weekSummary.trades !== 1 ? "s" : ""}
                                  </span>
                                </>
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </>
                  );
                })()}
              </CardContent>
            </Card>

            {/* Day modal */}
            <Dialog open={isDialogOpen} onOpenChange={setIsDialogOpen}>
              <DialogContent className="max-w-5xl max-h-[85vh] overflow-y-auto scrollbar-hidden flex flex-col">
                <DialogHeader>
                  <div className="flex items-center justify-between pr-8">
                    <DialogTitle>Trades for {selectedDay ? format(selectedDay, "EEEE, MMMM d, yyyy") : ""}</DialogTitle>
                    <div className="flex items-center gap-2">
                      <Button variant="outline" size="sm" className="h-8" onClick={() => setIsImportOpen(true)}>
                        <Upload className="h-4 w-4 mr-2" />
                        Import
                      </Button>
                      <Button size="sm" className="h-8" onClick={openAddTrade}>
                        <Plus className="h-4 w-4 mr-2" />
                        Add Trade
                      </Button>
                    </div>
                  </div>
                </DialogHeader>

                <div className="overflow-x-auto flex-1">
                  {selectedDayTrades.length > 0 ? (
                    <table className="w-full">
                      <thead>
                        <tr className="border-b border-border">
                          <th className="text-left py-3 px-3 text-xs font-medium text-muted-foreground">Date</th>
                          <th className="text-left py-3 px-3 text-xs font-medium text-muted-foreground">Account</th>
                          <th className="text-left py-3 px-3 text-xs font-medium text-muted-foreground">Pair</th>
                          <th className="text-left py-3 px-3 text-xs font-medium text-muted-foreground">Type</th>
                          <th className="text-left py-3 px-3 text-xs font-medium text-muted-foreground">Entry</th>
                          <th className="text-left py-3 px-3 text-xs font-medium text-muted-foreground">Exit</th>
                          <th className="text-left py-3 px-3 text-xs font-medium text-muted-foreground">Lots</th>
                          <th className="text-left py-3 px-3 text-xs font-medium text-muted-foreground">P&amp;L</th>
                          <th className="text-left py-3 px-3 text-xs font-medium text-muted-foreground">R</th>
                          <th className="text-left py-3 px-3 text-xs font-medium text-muted-foreground">Status</th>
                          <th className="text-left py-3 px-3 text-xs font-medium text-muted-foreground">Setup</th>
                          <th className="text-left py-3 px-3 text-xs font-medium text-muted-foreground">Confluence</th>
                          <th className="text-left py-3 px-3 text-xs font-medium text-muted-foreground">Tags</th>
                          <th className="text-left py-3 px-3 text-xs font-medium text-muted-foreground min-w-[140px]">
                            Notes
                          </th>
                          <th className="text-left py-3 px-3 text-xs font-medium text-muted-foreground">Rating</th>
                          <th className="text-left py-3 px-3 text-xs font-medium text-muted-foreground">Actions</th>
                        </tr>
                      </thead>

                      <tbody>
                        {selectedDayTrades.map((trade) => {
                          const accName = trade.accountId
                            ? accountNameById.get(trade.accountId) || "Account"
                            : "Unknown";
                          const synced = isSyncedTrade(trade);

                          return (
                            <tr key={trade.id} className="border-b border-border hover:bg-muted/50 transition-colors">
                              <td className="py-3 px-3 text-sm text-muted-foreground">{trade.date}</td>

                              <td className="py-3 px-3">
                                <Badge variant="secondary" className="text-xs">
                                  {accName}
                                  {primaryAccount?.id && trade.accountId === primaryAccount.id ? " (Primary)" : ""}
                                </Badge>
                              </td>

                              <td className="py-3 px-3">
                                <Badge variant="outline" className="text-xs">
                                  {trade.pair}
                                </Badge>
                              </td>

                              <td className="py-3 px-3">
                                <div className="flex items-center gap-1.5">
                                  {trade.type === "Long" ? (
                                    <TrendingUp className="h-3.5 w-3.5 text-success" />
                                  ) : (
                                    <TrendingDown className="h-3.5 w-3.5 text-destructive" />
                                  )}
                                  <span className="text-sm text-foreground">{trade.type}</span>
                                </div>
                              </td>

                              <td className="py-3 px-3 text-sm text-foreground">{trade.entry}</td>
                              <td className="py-3 px-3 text-sm text-foreground">{trade.exit}</td>
                              <td className="py-3 px-3 text-sm text-foreground">{trade.lots}</td>

                              <td className="py-3 px-3">
                                <span
                                  className={`text-sm font-medium ${trade.pnl >= 0 ? "text-success" : "text-destructive"}`}
                                >
                                  {trade.pnl >= 0 ? "+" : ""}{sym}{Number(trade.pnl || 0).toLocaleString()}
                                </span>
                              </td>

                              <td className="py-3 px-3">
                                {trade.actualR != null ? (
                                  <span className={`text-sm font-medium ${trade.actualR >= 0 ? "text-success" : "text-destructive"}`}>
                                    {trade.actualR >= 0 ? "+" : ""}{trade.actualR}R
                                  </span>
                                ) : (
                                  <span className="text-sm text-muted-foreground">—</span>
                                )}
                              </td>

                              <td className="py-3 px-3">
                                <Badge variant="secondary" className="text-xs">
                                  {trade.status === "win" ? "Profit" : trade.status === "loss" ? "Loss" : "Breakeven"}
                                </Badge>
                              </td>

                              <td className="py-2 px-3 whitespace-nowrap">
                                <Select
                                  value={trade.setup || "__none__"}
                                  onValueChange={(v) =>
                                    updateManualTrade(trade.id, { setup: v === "__none__" ? "" : v })
                                  }
                                >
                                  <SelectTrigger className="h-7 w-auto min-w-[110px] max-w-[180px] text-xs px-2 gap-1">
                                    <SelectValue />
                                  </SelectTrigger>
                                  <SelectContent>
                                    <SelectItem value="__none__" className="text-xs text-muted-foreground">No setup</SelectItem>
                                    {strategies.map((s) => (
                                      <SelectItem key={s.id} value={s.name} className="text-xs">{s.name}</SelectItem>
                                    ))}
                                  </SelectContent>
                                </Select>
                              </td>

                              <td className="py-3 px-3 whitespace-nowrap">
                                {(trade.confluence ?? []).length > 0 ? (
                                  <TooltipProvider>
                                    <Tooltip>
                                      <TooltipTrigger asChild>
                                        <Badge variant="secondary" className="text-xs cursor-default">
                                          {(trade.confluence ?? []).length} confluence{(trade.confluence ?? []).length !== 1 ? "s" : ""}
                                        </Badge>
                                      </TooltipTrigger>
                                      <TooltipContent className="max-w-[200px]">
                                        <ul className="space-y-0.5">
                                          {(trade.confluence ?? []).map((c) => (
                                            <li key={c} className="text-xs">{c}</li>
                                          ))}
                                        </ul>
                                      </TooltipContent>
                                    </Tooltip>
                                  </TooltipProvider>
                                ) : (
                                  <span className="text-sm text-muted-foreground">—</span>
                                )}
                              </td>

                              <td className="py-3 px-3 whitespace-nowrap">
                                {(trade.tags ?? []).length > 0 ? (
                                  <div className="flex flex-wrap gap-1">
                                    {(trade.tags ?? []).map((tagName) => {
                                      const tagDef = tags.find((t) => t.name === tagName);
                                      return (
                                        <span
                                          key={tagName}
                                          className="text-xs px-1.5 py-0.5 rounded-full"
                                          style={{
                                            backgroundColor: tagDef ? `${tagDef.color}22` : undefined,
                                            color: tagDef?.color,
                                            border: `1px solid ${tagDef?.color ?? "hsl(var(--border))"}`,
                                          }}
                                        >
                                          {tagName}
                                        </span>
                                      );
                                    })}
                                  </div>
                                ) : (
                                  <span className="text-sm text-muted-foreground">—</span>
                                )}
                              </td>

                              <td className="py-3 px-3">
                                {editingNoteId === trade.id ? (
                                  <div className="flex gap-1">
                                    <Input
                                      value={noteValue}
                                      onChange={(e) => setNoteValue(e.target.value)}
                                      className="h-7 text-xs w-24"
                                      placeholder="Add note..."
                                      onKeyDown={(e) => e.key === "Enter" && handleNoteSave(trade.id)}
                                      autoFocus
                                    />
                                    <Button
                                      size="sm"
                                      variant="ghost"
                                      className="h-7 px-2 text-xs"
                                      onClick={() => handleNoteSave(trade.id)}
                                    >
                                      Save
                                    </Button>
                                  </div>
                                ) : (
                                  <button
                                    type="button"
                                    onClick={() => handleNoteClick(trade.id, trade.notes || "")}
                                    {...tap(() => handleNoteClick(trade.id, trade.notes || ""))}
                                    className="text-xs text-left hover:text-foreground transition-colors max-w-[120px] truncate"
                                  >
                                    {trade.notes || <span className="text-muted-foreground/60 italic">Add note…</span>}
                                  </button>
                                )}
                              </td>

                              <td className="py-3 px-3">
                                <StarRating
                                  rating={trade.rating || 0}
                                  onRatingChange={(r) => handleRatingChange(trade.id, r)}
                                />
                              </td>

                              <td className="py-3 px-3">
                                <div className="flex items-center gap-2">
                                  <Button
                                    variant="ghost"
                                    size="icon"
                                    className="h-8 w-8"
                                    onClick={() => openEditTrade(trade)}
                                    title={synced ? "Edit notes/rating" : "Edit trade"}
                                  >
                                    <Pencil className="h-4 w-4" />
                                  </Button>

                                  <Button
                                    variant="ghost"
                                    size="icon"
                                    className={`h-8 w-8 ${synced ? "opacity-40 cursor-not-allowed" : ""}`}
                                    disabled={synced}
                                    onClick={() => handleDeleteTrade(trade)}
                                    title={synced ? "Synced trades cannot be deleted" : "Delete trade"}
                                  >
                                    <Trash2 className="h-4 w-4" />
                                  </Button>
                                </div>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  ) : (
                    <div className="text-center py-8">
                      <p className="text-sm text-muted-foreground">No trades for this day</p>
                    </div>
                  )}
                </div>
              </DialogContent>
            </Dialog>

            {/* Import trades */}
            <ImportTradesDialog open={isImportOpen} onOpenChange={setIsImportOpen} activeAccountId={activeAccountId} primaryAccount={primaryAccount} />

            {/* Add trade modal */}
            <Dialog open={isAddTradeOpen} onOpenChange={setIsAddTradeOpen}>
              <DialogContent className="max-w-md max-h-[90vh] flex flex-col">
                <DialogHeader>
                  <DialogTitle>Add New Trade</DialogTitle>
                </DialogHeader>

                <div className="overflow-y-auto flex-1">
                  <div className="space-y-4 pt-4">
                  {/* Account */}
                  <div className="space-y-2">
                    <Label htmlFor="account">Account</Label>
                    <Select
                      value={newTrade.accountId || UNASSIGNED_ACCOUNT_VALUE}
                      onValueChange={(value) => setNewTrade({ ...newTrade, accountId: value })}
                    >
                      <SelectTrigger id="account">
                        <SelectValue
                          placeholder={
                            activeAccountId !== ACTIVE_ACCOUNT_ALL
                              ? `Viewing Account (default): ${activeAccountLabel}`
                              : primaryAccount
                                ? "Primary Account (default)"
                                : "Select account (optional)"
                          }
                        />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value={UNASSIGNED_ACCOUNT_VALUE}>Use default</SelectItem>
                        {primaryAccount && (
                          <SelectItem value={primaryAccount.id}>{primaryAccount.name} (Primary)</SelectItem>
                        )}
                        {accounts
                          .filter((a) => a.id !== primaryAccount?.id)
                          .map((a) => (
                            <SelectItem key={a.id} value={a.id}>
                              {a.name}
                            </SelectItem>
                          ))}
                      </SelectContent>
                    </Select>
                    <p className="text-xs text-muted-foreground">
                      Default = Viewing Account (if selected), otherwise Primary.
                    </p>
                  </div>

                  {/* Pair + Direction */}
                  <div className="grid grid-cols-2 gap-4">
                    <div className="space-y-2">
                      <Label htmlFor="pair">Pair</Label>
                      <Select
                        value={pairIsManual ? "__manual__" : newTrade.pair}
                        onValueChange={(value) => {
                          if (value === "__manual__") {
                            setPairIsManual(true);
                            setNewTrade({ ...newTrade, pair: "" });
                          } else {
                            setPairIsManual(false);
                            setNewTrade({ ...newTrade, pair: value });
                          }
                        }}
                      >
                        <SelectTrigger id="pair">
                          <SelectValue placeholder="Select pair…" />
                        </SelectTrigger>
                        <SelectContent>
                          {WHITELIST_SYMBOLS.map((sym) => (
                            <SelectItem key={sym} value={sym}>{sym}</SelectItem>
                          ))}
                          <SelectItem value="__manual__">Enter manually…</SelectItem>
                        </SelectContent>
                      </Select>
                    </div>
                    <div className="space-y-2">
                      <Label>Direction</Label>
                      <div className="grid grid-cols-2 gap-2">
                        <Button
                          type="button"
                          size="sm"
                          variant={newTrade.type === "Long" ? "default" : "outline"}
                          className={newTrade.type === "Long" ? "bg-success hover:bg-success/90 border-success text-success-foreground" : ""}
                          onClick={() => setNewTrade({ ...newTrade, type: "Long" })}
                        >
                          Long
                        </Button>
                        <Button
                          type="button"
                          size="sm"
                          variant={newTrade.type === "Short" ? "default" : "outline"}
                          className={newTrade.type === "Short" ? "bg-destructive hover:bg-destructive/90 border-destructive text-destructive-foreground" : ""}
                          onClick={() => setNewTrade({ ...newTrade, type: "Short" })}
                        >
                          Short
                        </Button>
                      </div>
                    </div>
                  </div>

                  {/* Manual symbol input */}
                  {pairIsManual && (
                    <div className="space-y-2">
                      <Label htmlFor="pairManual">Symbol</Label>
                      <Input
                        id="pairManual"
                        placeholder="e.g. EURUSD"
                        value={newTrade.pair}
                        onChange={(e) => setNewTrade({ ...newTrade, pair: e.target.value })}
                      />
                    </div>
                  )}

                  {/* Entry / Exit / Lots */}
                  <div className="grid grid-cols-3 gap-4">
                    <div className="space-y-2">
                      <Label htmlFor="entry">Entry</Label>
                      <Input
                        id="entry"
                        type="number"
                        step="0.0001"
                        placeholder="1.0850"
                        value={newTrade.entry}
                        onChange={(e) => setNewTrade({ ...newTrade, entry: e.target.value })}
                      />
                    </div>
                    <div className="space-y-2">
                      <Label htmlFor="exit">Exit</Label>
                      <Input
                        id="exit"
                        type="number"
                        step="0.0001"
                        placeholder="1.0900"
                        value={newTrade.exit}
                        onChange={(e) => setNewTrade({ ...newTrade, exit: e.target.value })}
                      />
                    </div>
                    <div className="space-y-2">
                      <Label htmlFor="lots">Lots</Label>
                      <Input
                        id="lots"
                        type="number"
                        step="0.01"
                        placeholder="1.0"
                        value={newTrade.lots}
                        onChange={(e) => setNewTrade({ ...newTrade, lots: e.target.value })}
                      />
                    </div>
                  </div>

                  {/* Date */}
                  <div className="space-y-2">
                    <Label htmlFor="tradeDate">Date</Label>
                    <Input
                      id="tradeDate"
                      type="date"
                      value={newTrade.date}
                      onChange={(e) => setNewTrade({ ...newTrade, date: e.target.value })}
                    />
                  </div>

                  {/* Progressive disclosure — everything below is collapsed by default */}
                  <Collapsible>
                    <CollapsibleTrigger className="group flex items-center gap-1.5 text-xs font-medium text-muted-foreground hover:text-foreground pt-1">
                      <span>Add more details</span>
                      <ChevronDown className="h-3.5 w-3.5 transition-transform group-data-[state=open]:rotate-180" />
                    </CollapsibleTrigger>
                    <CollapsibleContent className="space-y-4 pt-4">

                  {/* Stop Loss / Take Profit */}
                  <div className="grid grid-cols-2 gap-4">
                    <div className="space-y-2">
                      <Label htmlFor="stopLoss">Stop Loss</Label>
                      <Input
                        id="stopLoss"
                        type="number"
                        step="0.0001"
                        placeholder="1.0800"
                        value={newTrade.stopLoss}
                        onChange={(e) => setNewTrade({ ...newTrade, stopLoss: e.target.value })}
                      />
                    </div>
                    <div className="space-y-2">
                      <Label htmlFor="takeProfit">Take Profit</Label>
                      <Input
                        id="takeProfit"
                        type="number"
                        step="0.0001"
                        placeholder="1.0950"
                        value={newTrade.takeProfit}
                        onChange={(e) => setNewTrade({ ...newTrade, takeProfit: e.target.value })}
                      />
                    </div>
                  </div>

                  {/* Status override */}
                  <div className="space-y-2">
                    <Label>Status</Label>
                    <Select
                      value={newTrade.statusOverride}
                      onValueChange={(v) =>
                        setNewTrade({
                          ...newTrade,
                          statusOverride: v as "auto" | "win" | "loss" | "breakeven",
                        })
                      }
                    >
                      <SelectTrigger>
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="auto">Auto (based on P&amp;L)</SelectItem>
                        <SelectItem value="win">Win</SelectItem>
                        <SelectItem value="loss">Loss</SelectItem>
                        <SelectItem value="breakeven">Breakeven</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>

                  {/* Entry / Exit Time */}
                  <div className="space-y-2">
                    <Label>Entry / Exit Time (UTC)</Label>
                    <div className="grid grid-cols-2 gap-3">
                      <div className="space-y-1">
                        <Label htmlFor="entryTime" className="text-xs text-muted-foreground">Entry Time</Label>
                        <Input
                          id="entryTime"
                          type="time"
                          value={newTrade.entryTime}
                          onChange={(e) => setNewTrade({ ...newTrade, entryTime: e.target.value })}
                        />
                      </div>
                      <div className="space-y-1">
                        <Label htmlFor="exitTime" className="text-xs text-muted-foreground">Exit Time</Label>
                        <Input
                          id="exitTime"
                          type="time"
                          value={newTrade.exitTime}
                          onChange={(e) => setNewTrade({ ...newTrade, exitTime: e.target.value })}
                        />
                      </div>
                    </div>
                    <p className="text-xs text-muted-foreground">Optional — used for session and hold-time analysis.</p>
                  </div>

                  {/* Setup / Strategy */}
                  <div className="space-y-2">
                    <div className="flex items-center justify-between">
                      <Label htmlFor="setup">Setup / Strategy</Label>
                      <button
                        type="button"
                        className="text-xs text-primary hover:underline"
                        onClick={() => setIsStrategyManagerOpen(true)}
                      >
                        Manage strategies →
                      </button>
                    </div>
                    <Select
                      value={newTrade.setup || "__none__"}
                      onValueChange={(v) => setNewTrade({ ...newTrade, setup: v === "__none__" ? "" : v })}
                    >
                      <SelectTrigger id="setup">
                        <SelectValue placeholder="No setup" />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="__none__">No setup</SelectItem>
                        {strategies.map((s) => (
                          <SelectItem key={s.id} value={s.name}>{s.name}</SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>

                  {/* Confluence */}
                  <div className="space-y-2">
                    <Label>Confluence</Label>
                    <div className="flex flex-wrap gap-1.5">
                      {CONFLUENCE_OPTIONS.map((opt) => {
                        const selected = newTrade.confluence.includes(opt);
                        return (
                          <button
                            key={opt}
                            type="button"
                            onClick={() =>
                              setNewTrade({
                                ...newTrade,
                                confluence: selected
                                  ? newTrade.confluence.filter((c) => c !== opt)
                                  : [...newTrade.confluence, opt],
                              })
                            }
                            className={`text-xs px-2 py-1 rounded-full border transition-colors ${
                              selected
                                ? "bg-primary text-primary-foreground border-primary"
                                : "bg-muted/40 text-muted-foreground border-border hover:border-primary/50 hover:text-foreground"
                            }`}
                          >
                            {opt}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* Tags */}
                  {tags.length > 0 && (
                    <div className="space-y-2">
                      <div className="flex items-center justify-between">
                        <Label>Tags</Label>
                        <button
                          type="button"
                          className="text-xs text-primary hover:underline"
                          onClick={() => setIsTagManagerOpen(true)}
                        >
                          Manage tags →
                        </button>
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        {tags.map((tag) => {
                          const selected = newTrade.tags.includes(tag.name);
                          return (
                            <button
                              key={tag.id}
                              type="button"
                              onClick={() =>
                                setNewTrade({
                                  ...newTrade,
                                  tags: selected
                                    ? newTrade.tags.filter((t) => t !== tag.name)
                                    : [...newTrade.tags, tag.name],
                                })
                              }
                              className="text-xs px-2 py-1 rounded-full border transition-colors"
                              style={
                                selected
                                  ? { backgroundColor: tag.color, borderColor: tag.color, color: "#fff" }
                                  : { borderColor: "hsl(var(--border))" }
                              }
                            >
                              {tag.name}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}
                  {tags.length === 0 && (
                    <div className="space-y-1">
                      <Label>Tags</Label>
                      <p className="text-xs text-muted-foreground">
                        No tags yet.{" "}
                        <button
                          type="button"
                          className="text-primary hover:underline"
                          onClick={() => setIsTagManagerOpen(true)}
                        >
                          Create your first tag →
                        </button>
                      </p>
                    </div>
                  )}

                  {/* Notes */}
                  <div className="space-y-2">
                    <Label htmlFor="notes">Notes</Label>
                    <Input
                      id="notes"
                      placeholder="Optional notes…"
                      value={newTrade.notes}
                      onChange={(e) => setNewTrade({ ...newTrade, notes: e.target.value })}
                    />
                  </div>

                  {/* Rating */}
                  <div className="space-y-2">
                    <Label>Rating</Label>
                    <StarRating
                      rating={newTrade.rating}
                      onRatingChange={(rating) => setNewTrade({ ...newTrade, rating })}
                    />
                  </div>

                    </CollapsibleContent>
                  </Collapsible>

                  </div>
                </div>

                <div className="border-t border-border pt-4 mt-2 shrink-0">
                  <Button className="w-full" onClick={handleAddTrade}>
                    Add Trade
                  </Button>
                </div>
              </DialogContent>
            </Dialog>

            {/* Edit trade modal */}
            <Dialog open={isEditTradeOpen} onOpenChange={setIsEditTradeOpen}>
              <DialogContent className="max-w-md max-h-[90vh] flex flex-col">
                <DialogHeader>
                  <DialogTitle>Edit Trade</DialogTitle>
                </DialogHeader>

                {editingTrade && (
                  <>
                  <div className="overflow-y-auto flex-1">
                  <div className="space-y-4 pt-4">
                    {isSyncedTrade(editingTrade) && (
                      <div className="text-xs text-muted-foreground bg-muted/30 border border-border rounded-md p-3">
                        This trade is synced from your broker. You can only edit{" "}
                        <span className="font-medium">Notes</span> and <span className="font-medium">Rating</span>.
                      </div>
                    )}

                    <div className="space-y-2">
                      <Label>Account</Label>
                      <Select
                        value={editingTrade.accountId || UNASSIGNED_ACCOUNT_VALUE}
                        onValueChange={(v) =>
                          setEditingTrade((prev) =>
                            prev ? { ...prev, accountId: v === UNASSIGNED_ACCOUNT_VALUE ? undefined : v } : prev,
                          )
                        }
                        disabled={isSyncedTrade(editingTrade)}
                      >
                        <SelectTrigger>
                          <SelectValue placeholder="Select account" />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value={UNASSIGNED_ACCOUNT_VALUE}>Unassigned / Unknown</SelectItem>
                          {primaryAccount && (
                            <SelectItem value={primaryAccount.id}>{primaryAccount.name} (Primary)</SelectItem>
                          )}
                          {accounts
                            .filter((a) => a.id !== primaryAccount?.id)
                            .map((a) => (
                              <SelectItem key={a.id} value={a.id}>
                                {a.name}
                              </SelectItem>
                            ))}
                        </SelectContent>
                      </Select>
                    </div>

                    <div className="space-y-2">
                      <Label htmlFor="edit-date">Date</Label>
                      <input
                        id="edit-date"
                        type="date"
                        value={editingTrade.date}
                        onChange={(e) =>
                          setEditingTrade((p) => (p ? { ...p, date: e.target.value } : p))
                        }
                        disabled={isSyncedTrade(editingTrade)}
                        className="flex h-9 w-full rounded-md border border-input bg-background px-3 py-1 text-sm shadow-sm transition-colors focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-50"
                      />
                    </div>

                    <div className="grid grid-cols-2 gap-4">
                      <div className="space-y-2">
                        <Label>Pair</Label>
                        <Input
                          value={editingTrade.pair}
                          onChange={(e) => setEditingTrade((p) => (p ? { ...p, pair: e.target.value } : p))}
                          disabled={isSyncedTrade(editingTrade)}
                        />
                      </div>
                      <div className="space-y-2">
                        <Label>Type</Label>
                        <Select
                          value={editingTrade.type}
                          onValueChange={(v: "Long" | "Short") => setEditingTrade((p) => (p ? { ...p, type: v } : p))}
                          disabled={isSyncedTrade(editingTrade)}
                        >
                          <SelectTrigger>
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem value="Long">Long</SelectItem>
                            <SelectItem value="Short">Short</SelectItem>
                          </SelectContent>
                        </Select>
                      </div>
                    </div>

                    <div className="grid grid-cols-3 gap-4">
                      <div className="space-y-2">
                        <Label>Entry</Label>
                        <Input
                          type="number"
                          step="0.0001"
                          value={editingTrade.entry}
                          onChange={(e) => setEditingTrade((p) => (p ? { ...p, entry: Number(e.target.value) } : p))}
                          disabled={isSyncedTrade(editingTrade)}
                        />
                      </div>
                      <div className="space-y-2">
                        <Label>Exit</Label>
                        <Input
                          type="number"
                          step="0.0001"
                          value={editingTrade.exit}
                          onChange={(e) => setEditingTrade((p) => (p ? { ...p, exit: Number(e.target.value) } : p))}
                          disabled={isSyncedTrade(editingTrade)}
                        />
                      </div>
                      <div className="space-y-2">
                        <Label>Lots</Label>
                        <Input
                          type="number"
                          step="0.01"
                          value={editingTrade.lots}
                          onChange={(e) => setEditingTrade((p) => (p ? { ...p, lots: Number(e.target.value) } : p))}
                          disabled={isSyncedTrade(editingTrade)}
                        />
                      </div>
                    </div>

                    {/* Progressive disclosure — everything below is collapsed by default */}
                    <Collapsible>
                      <CollapsibleTrigger className="group flex items-center gap-1.5 text-xs font-medium text-muted-foreground hover:text-foreground pt-1">
                        <span>Add more details</span>
                        <ChevronDown className="h-3.5 w-3.5 transition-transform group-data-[state=open]:rotate-180" />
                      </CollapsibleTrigger>
                      <CollapsibleContent className="space-y-4 pt-4">

                    <div className="space-y-2">
                      <Label>Status</Label>
                      <Select
                        value={editingTrade.status}
                        onValueChange={(v) =>
                          setEditingTrade((p) =>
                            p ? { ...p, status: v as "win" | "loss" | "breakeven" } : p,
                          )
                        }
                        disabled={isSyncedTrade(editingTrade)}
                      >
                        <SelectTrigger>
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="win">Win</SelectItem>
                          <SelectItem value="loss">Loss</SelectItem>
                          <SelectItem value="breakeven">Breakeven</SelectItem>
                        </SelectContent>
                      </Select>
                    </div>

                    <div className="space-y-2">
                      <Label>Setup / Strategy</Label>
                      <Select
                        value={editingTrade.setup || "__none__"}
                        onValueChange={(v) =>
                          setEditingTrade((p) => (p ? { ...p, setup: v === "__none__" ? undefined : v } : p))
                        }
                      >
                        <SelectTrigger>
                          <SelectValue placeholder="No setup" />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="__none__">No setup</SelectItem>
                          {strategies.map((s) => (
                            <SelectItem key={s.id} value={s.name}>{s.name}</SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>

                    <div className="space-y-2">
                      <Label>Confluence</Label>
                      <div className="flex flex-wrap gap-1.5">
                        {CONFLUENCE_OPTIONS.map((opt) => {
                          const selected = (editingTrade.confluence ?? []).includes(opt);
                          return (
                            <button
                              key={opt}
                              type="button"
                              onClick={() =>
                                setEditingTrade((p) =>
                                  p
                                    ? {
                                        ...p,
                                        confluence: selected
                                          ? (p.confluence ?? []).filter((c) => c !== opt)
                                          : [...(p.confluence ?? []), opt],
                                      }
                                    : p,
                                )
                              }
                              className={`text-xs px-2 py-1 rounded-full border transition-colors ${
                                selected
                                  ? "bg-primary text-primary-foreground border-primary"
                                  : "bg-muted/40 text-muted-foreground border-border hover:border-primary/50 hover:text-foreground"
                              }`}
                            >
                              {opt}
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    {tags.length > 0 && (
                      <div className="space-y-2">
                        <div className="flex items-center justify-between">
                          <Label>Tags</Label>
                          <button
                            type="button"
                            className="text-xs text-primary hover:underline"
                            onClick={() => setIsTagManagerOpen(true)}
                          >
                            Manage tags →
                          </button>
                        </div>
                        <div className="flex flex-wrap gap-1.5">
                          {tags.map((tag) => {
                            const selected = (editingTrade.tags ?? []).includes(tag.name);
                            return (
                              <button
                                key={tag.id}
                                type="button"
                                onClick={() =>
                                  setEditingTrade((p) =>
                                    p
                                      ? {
                                          ...p,
                                          tags: selected
                                            ? (p.tags ?? []).filter((t) => t !== tag.name)
                                            : [...(p.tags ?? []), tag.name],
                                        }
                                      : p,
                                  )
                                }
                                className="text-xs px-2 py-1 rounded-full border transition-colors"
                                style={
                                  selected
                                    ? { backgroundColor: tag.color, borderColor: tag.color, color: "#fff" }
                                    : { borderColor: "hsl(var(--border))" }
                                }
                              >
                                {tag.name}
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    )}

                    <div className="space-y-2">
                      <Label>Notes</Label>
                      <Input
                        value={editingTrade.notes || ""}
                        onChange={(e) => setEditingTrade((p) => (p ? { ...p, notes: e.target.value } : p))}
                      />
                    </div>

                    <div className="space-y-2">
                      <Label>Rating</Label>
                      <div>
                        <StarRating
                          rating={editingTrade.rating || 0}
                          onRatingChange={(r) => setEditingTrade((p) => (p ? { ...p, rating: r } : p))}
                        />
                      </div>
                    </div>

                      </CollapsibleContent>
                    </Collapsible>

                  </div>
                  </div>

                  <div className="flex items-center justify-end gap-2 border-t border-border pt-4 mt-2 shrink-0">
                    <Button variant="outline" onClick={closeEditTrade}>
                      Cancel
                    </Button>
                    <Button onClick={handleSaveEditTrade}>Save</Button>
                  </div>
                  </>
                )}
              </DialogContent>
            </Dialog>
          </TabsContent>

          {/* Strategy Manager Sheet */}
          <Sheet open={isStrategyManagerOpen} onOpenChange={setIsStrategyManagerOpen}>
            <SheetContent side="right" className="w-full sm:max-w-sm" zIndex={10000}>
              <SheetHeader className="mb-4">
                <SheetTitle>Manage Strategies</SheetTitle>
              </SheetHeader>
              <StrategyManager />
            </SheetContent>
          </Sheet>

          {/* Tag Manager Sheet */}
          <Sheet open={isTagManagerOpen} onOpenChange={setIsTagManagerOpen}>
            <SheetContent side="right" className="w-full sm:max-w-sm" zIndex={10000}>
              <SheetHeader className="mb-4">
                <SheetTitle>Manage Tags</SheetTitle>
              </SheetHeader>
              <TagManager />
            </SheetContent>
          </Sheet>

          {/* Pre-Session Planner */}
          <TabsContent value="planner" className="mt-5">
            <SessionPlanningTab />
          </TabsContent>

          {/* Reports */}
          <TabsContent value="reports" className="space-y-6 mt-5">
            {/* Reports Dialog */}
            <Dialog open={isReportsDialogOpen} onOpenChange={(open) => { if (!open) resetReportBuilder(); }}>
              <DialogContent
                className={`${previewVisible ? "max-w-6xl" : "max-w-3xl"} max-h-[90vh] flex flex-col print:max-h-none print:overflow-visible print:!static print:!transform-none print:!inset-auto print:!m-0 print:!border-0 print:!shadow-none print:!bg-transparent print:!p-0`}
              >
                <DialogHeader>
                  <DialogTitle>Reports</DialogTitle>
                </DialogHeader>

                <div className="overflow-y-auto flex-1 space-y-6 pt-2 pb-1">
                  {/* Step 1 — Report Type: fixed presets, one per Reports tab.
                      No "stats to include" step anymore — each preset is a
                      designed, fixed layout rather than a pick-your-own-stats
                      dashboard, so there's nothing to select there. */}
                  <div className="space-y-2">
                    <div className="flex items-center justify-between">
                      <p className="text-xs font-medium text-muted-foreground uppercase tracking-wide">
                        1 — Report Type
                      </p>
                      <p className="text-[11px] text-muted-foreground">
                        {reportTypes.length === 0
                          ? "Select one or more"
                          : `${reportTypes.length} selected — combined into one document`}
                      </p>
                    </div>
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                      {(
                        [
                          { id: "overview",    label: "Overview",       desc: "Key metrics at a glance" },
                          { id: "performance", label: "Performance",    desc: "Deeper performance breakdown" },
                          { id: "sessions",    label: "Sessions",       desc: "Performance by session" },
                          { id: "assets",      label: "Assets",         desc: "Performance by pair" },
                          { id: "setup",       label: "Setup Quality",  desc: "Performance by setup" },
                          { id: "psychology",  label: "Psychology",     desc: "Ratings & discipline" },
                          { id: "risk",        label: "Risk Mgmt",      desc: "Drawdown & risk" },
                          { id: "tradelog",    label: "Trade Log",      desc: "Full trade list" },
                        ] as const
                      ).map((rt) => {
                        const selected = reportTypes.includes(rt.id);
                        const order = reportTypes.indexOf(rt.id);
                        return (
                          <button
                            key={rt.id}
                            type="button"
                            onClick={() => toggleReportType(rt.id)}
                            aria-pressed={selected}
                            className={`relative flex flex-col items-start px-3 py-2 rounded-md border text-left transition-colors ${
                              selected
                                ? "bg-primary text-primary-foreground border-primary"
                                : "bg-muted/30 border-border hover:border-primary/50 hover:bg-muted/60"
                            }`}
                          >
                            {selected && (
                              <span className="absolute top-1.5 right-1.5 h-4 w-4 rounded-full bg-primary-foreground/20 text-[10px] font-semibold flex items-center justify-center">
                                {order + 1}
                              </span>
                            )}
                            <span className="text-xs font-medium pr-4">{rt.label}</span>
                            <span
                              className={`text-[10px] mt-0.5 leading-tight ${
                                selected ? "text-primary-foreground/70" : "text-muted-foreground"
                              }`}
                            >
                              {rt.desc}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* Step 2 — Date Range & Filters */}
                  <div className="space-y-2">
                    <p className="text-xs font-medium text-muted-foreground uppercase tracking-wide">
                      2 — Date Range &amp; Filters
                    </p>
                    <div className="flex flex-wrap gap-2">
                      {(
                        [
                          { id: "this-week",  label: "This Week" },
                          { id: "this-month", label: "This Month" },
                          { id: "last-30",    label: "Last 30 Days" },
                          { id: "last-90",    label: "Last 90 Days" },
                          { id: "custom",     label: "Custom Range" },
                        ] as const
                      ).map((p) => (
                        <button
                          key={p.id}
                          type="button"
                          onClick={() => setReportDatePreset(p.id)}
                          className={`text-xs px-3 py-1.5 rounded-md border transition-colors ${
                            reportDatePreset === p.id
                              ? "bg-primary text-primary-foreground border-primary"
                              : "bg-muted/30 border-border hover:border-primary/50 hover:text-foreground text-muted-foreground"
                          }`}
                        >
                          {p.label}
                        </button>
                      ))}
                    </div>
                    {reportDatePreset === "custom" && (
                      <div className="flex items-center gap-2 pt-1">
                        <div className="flex items-center gap-1.5">
                          <label className="text-xs text-muted-foreground shrink-0">From</label>
                          <input
                            type="date"
                            value={customFrom}
                            onChange={(e) => setCustomFrom(e.target.value)}
                            className="text-xs h-7 px-2 rounded-md border border-border bg-muted/30 text-foreground focus:outline-none focus:ring-1 focus:ring-primary"
                          />
                        </div>
                        <div className="flex items-center gap-1.5">
                          <label className="text-xs text-muted-foreground shrink-0">To</label>
                          <input
                            type="date"
                            value={customTo}
                            onChange={(e) => setCustomTo(e.target.value)}
                            className="text-xs h-7 px-2 rounded-md border border-border bg-muted/30 text-foreground focus:outline-none focus:ring-1 focus:ring-primary"
                          />
                        </div>
                      </div>
                    )}
                    <div className="flex flex-wrap gap-2 pt-1">
                      <Select value={reportAccountId} onValueChange={setReportAccountId}>
                        <SelectTrigger className="h-7 w-auto min-w-[150px] text-xs gap-1.5">
                          <span className="text-muted-foreground">Account:</span>
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value={ACTIVE_ACCOUNT_ALL}>All Accounts</SelectItem>
                          {accounts.map((a) => (
                            <SelectItem key={a.id} value={a.id}>{a.name}</SelectItem>
                          ))}
                        </SelectContent>
                      </Select>

                      <Select value={reportPair} onValueChange={setReportPair}>
                        <SelectTrigger className="h-7 w-auto min-w-[130px] text-xs gap-1.5">
                          <span className="text-muted-foreground">Pair:</span>
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="__all__">All Pairs</SelectItem>
                          {[...new Set(viewTrades.map((t) => t.pair).filter(Boolean))].sort().map((pair) => (
                            <SelectItem key={pair} value={pair}>{pair}</SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                  </div>

                  {previewVisible && (
                    <ReportPreview
                      key={previewKey}
                      reportTypes={reportTypes}
                      selectedStats={selectedSectionIds}
                      dateRange={reportPreviewDateRange}
                      trades={viewTrades}
                      accountId={reportAccountId}
                      pair={reportPair}
                      autoPrint={printOnMount}
                      accountBalance={reportAccountBalance}
                    />
                  )}
                </div>

                <div className="border-t border-border pt-4 mt-2 shrink-0 flex items-center justify-end gap-2" data-pdf-exclude>
                  <Button
                    variant="outline"
                    size="sm"
                    disabled={reportTypes.length === 0}
                    onClick={() => {
                      setPrintOnMount(false);
                      setPreviewVisible(true);
                      setPreviewKey((k) => k + 1);
                    }}
                  >
                    Preview
                  </Button>
                  <Button
                    size="sm"
                    disabled={!canExportReports || reportTypes.length === 0}
                    onClick={() => {
                      setPrintOnMount(true);
                      setPreviewVisible(true);
                      setPreviewKey((k) => k + 1);
                    }}
                  >
                    <Printer className="h-3.5 w-3.5 mr-1.5" />
                    Print
                    {!canExportReports && <Lock className="h-3 w-3 ml-1.5" />}
                  </Button>
                </div>
              </DialogContent>
            </Dialog>

            <Tabs value={reportsTab} onValueChange={setReportsTab} className="w-full">
              <div className="flex flex-col xl:flex-row xl:items-center xl:justify-between gap-3 mb-5">
                {/* Sub-tab switcher: auto-width items, horizontally scrollable with right-edge fade on mobile */}
                <div className="relative shrink-0">
                  <div className="overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
                    <TabsList className="inline-flex gap-0.5 p-1 h-auto">
                      <TabsTrigger value="overview" className="text-xs px-3 py-1.5 h-9" {...tap(() => setReportsTab("overview"))}>
                        Overview
                      </TabsTrigger>
                      <TabsTrigger value="performance" className="text-xs px-3 py-1.5 h-9" {...tap(() => setReportsTab("performance"))}>
                        Performance
                      </TabsTrigger>
                      <TabsTrigger value="sessions" className="text-xs px-3 py-1.5 h-9" {...tap(() => setReportsTab("sessions"))}>
                        Sessions
                      </TabsTrigger>
                      <TabsTrigger value="assets" className="text-xs px-3 py-1.5 h-9" {...tap(() => setReportsTab("assets"))}>
                        Assets
                      </TabsTrigger>
                      <TabsTrigger value="setup" className="text-xs px-3 py-1.5 h-9" {...tap(() => setReportsTab("setup"))}>
                        Setup Quality
                      </TabsTrigger>
                      <TabsTrigger value="psychology" className="text-xs px-3 py-1.5 h-9" {...tap(() => setReportsTab("psychology"))}>
                        Psychology
                      </TabsTrigger>
                      <TabsTrigger value="risk" className="text-xs px-3 py-1.5 h-9" {...tap(() => setReportsTab("risk"))}>
                        Risk Mgmt
                      </TabsTrigger>
                      <TabsTrigger value="tradelog" className="text-xs px-3 py-1.5 h-9" {...tap(() => setReportsTab("tradelog"))}>
                        Trade Log
                      </TabsTrigger>
                    </TabsList>
                  </div>
                  {/* Right-edge fade hint — only on mobile where tabs may be cut off */}
                  <div className="pointer-events-none absolute right-0 top-0 bottom-0 w-8 bg-gradient-to-l from-background to-transparent xl:hidden" />
                </div>

                {/* Control cluster: 2 rows on mobile (<sm), single row on sm+ */}
                <div className="flex flex-col sm:flex-row sm:flex-wrap sm:items-center sm:justify-end gap-2">
                  {/* Row 1 mobile: Date Range + Combine (Combine hidden when <2 accounts) */}
                  <div className="flex items-center gap-2 sm:contents">
                    <ReportDateRangeFilter
                      dateRange={dateRange}
                      onDateRangeChange={setDateRange}
                      firstTradeDate={firstTradeDate}
                      lastTradeDate={lastTradeDate}
                    />
                    {accounts.length >= 2 && <CombineAccountsToggle />}
                  </div>
                  {/* Row 2 mobile: Reports + PDF (PDF mobile-only; sm+ PDF lives inside tab content) */}
                  <div className="flex items-center justify-end gap-1.5 sm:contents">
                    <TooltipProvider>
                      <Tooltip>
                        <TooltipTrigger asChild>
                          <Button
                            variant="outline"
                            size="sm"
                            className="h-9 w-9 p-0 sm:w-auto sm:px-3 sm:gap-1.5 sm:text-xs"
                            aria-label="Reports"
                            onClick={() => setIsReportsDialogOpen(true)}
                          >
                            <FileText className="h-3.5 w-3.5" />
                            <span className="hidden sm:inline">Reports</span>
                          </Button>
                        </TooltipTrigger>
                        <TooltipContent side="bottom" className="sm:hidden">Reports</TooltipContent>
                      </Tooltip>
                    </TooltipProvider>
                    {reportsTab === "overview" && (
                      <TooltipProvider>
                        <Tooltip>
                          <TooltipTrigger asChild>
                            <Button
                              variant="outline"
                              size="sm"
                              className="h-9 w-9 p-0 sm:hidden"
                              aria-label="Export PDF"
                              onClick={() => exportToPdf('reports-overview', {
                                filename: `StreamBias-Overview-${new Date().toISOString().split('T')[0]}`,
                                title: 'Overview Report',
                                dateRange: dateRangeLabel,
                                userName: 'John Trader',
                                trades: {
                                  totalPnl: tradeSummary.totalPnl,
                                  winRate: tradeSummary.winRate,
                                  avgRR: tradeSummary.avgRR,
                                  tradeCount: tradeSummary.tradeCount,
                                  bestDay: tradeSummary.bestDay,
                                  worstDay: tradeSummary.worstDay,
                                },
                              })}
                            >
                              <Download className="h-3.5 w-3.5" />
                            </Button>
                          </TooltipTrigger>
                          <TooltipContent side="bottom">Export PDF</TooltipContent>
                        </Tooltip>
                      </TooltipProvider>
                    )}
                  </div>
                </div>
              </div>

              <TabsContent value="overview" className="mt-5">
                <ReportsOverview
                  trades={filteredTrades}
                  accounts={accounts}
                  activeAccountId={activeAccountId}
                  primaryAccountId={primaryAccount?.id ?? null}
                  dateRangeLabel={dateRangeLabel}
                  dateRange={dateRange}
                  pinStates={overviewPinStates}
                  isLocked={!canAccessReports}
                  sym={sym}
                />
              </TabsContent>
              <TabsContent value="performance" className="mt-5">
                <ReportsPerformance
                  trades={filteredTrades}
                  dateRangeLabel={dateRangeLabel}
                  pinStates={performancePinStates}
                  isLocked={!canAccessReports}
                  sym={sym}
                  tradesByAccount={tradesByAccount}
                  combineMode={combineMode}
                  primaryAccountId={primaryAccount?.id ?? null}
                  activeAccountId={activeAccountId}
                  singleModeTrades={singleModeTrades}
                />
              </TabsContent>
              <TabsContent value="sessions" className="mt-5">
                <ReportsSessions
                  trades={filteredTrades}
                  dateRangeLabel={dateRangeLabel}
                  pinStates={sessionsPinStates}
                  isLocked={!canAccessReports}
                  sym={sym}
                  tradesByAccount={tradesByAccount}
                  combineMode={combineMode}
                  primaryAccountId={primaryAccount?.id ?? null}
                  activeAccountId={activeAccountId}
                  singleModeTrades={singleModeTrades}
                />
              </TabsContent>
              <TabsContent value="assets" className="mt-5">
                <ReportsAssets
                  trades={filteredTrades}
                  dateRangeLabel={dateRangeLabel}
                  dateRange={dateRange}
                  pinStates={assetsPinStates}
                  isLocked={!canAccessReports}
                  sym={sym}
                  tradesByAccount={tradesByAccount}
                  combineMode={combineMode}
                  primaryAccountId={primaryAccount?.id ?? null}
                  activeAccountId={activeAccountId}
                  singleModeTrades={singleModeTrades}
                />
              </TabsContent>
              <TabsContent value="setup" className="mt-5">
                <ReportsSetupQuality
                  trades={filteredTrades}
                  dateRangeLabel={dateRangeLabel}
                  pinStates={setupPinStates}
                  isLocked={!canAccessReports}
                  sym={sym}
                  tradesByAccount={tradesByAccount}
                  combineMode={combineMode}
                  primaryAccountId={primaryAccount?.id ?? null}
                  activeAccountId={activeAccountId}
                  singleModeTrades={singleModeTrades}
                />
              </TabsContent>
              <TabsContent value="psychology" className="mt-5">
                <ReportsPsychology
                  trades={filteredTrades}
                  dateRangeLabel={dateRangeLabel}
                  pinStates={psychologyPinStates}
                  isLocked={!canAccessReports}
                  sym={sym}
                  tradesByAccount={tradesByAccount}
                  combineMode={combineMode}
                  primaryAccountId={primaryAccount?.id ?? null}
                  activeAccountId={activeAccountId}
                  singleModeTrades={singleModeTrades}
                />
              </TabsContent>
              <TabsContent value="risk" className="mt-5">
                <ReportsRiskManagement
                  trades={filteredTrades}
                  dateRangeLabel={dateRangeLabel}
                  pinStates={riskPinStates}
                  isLocked={!canAccessReports}
                  sym={sym}
                  accountBalance={accountBalance}
                  tradesByAccount={tradesByAccount}
                  combineMode={combineMode}
                  primaryAccountId={primaryAccount?.id ?? null}
                  activeAccountId={activeAccountId}
                  singleModeTrades={singleModeTrades}
                />
              </TabsContent>
              <TabsContent value="tradelog" className="mt-5">
                <ReportsTradeLog trades={filteredTrades} dateRangeLabel={dateRangeLabel} sym={sym} activeAccountId={activeAccountId} />
              </TabsContent>
            </Tabs>
          </TabsContent>
        </Tabs>
      </div>
    </div>
  );
}
