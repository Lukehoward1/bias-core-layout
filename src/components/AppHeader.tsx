import React, { useState, useRef, useEffect, useMemo } from "react";
import { useNavigate } from "react-router-dom";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  ChevronDown, User, LogOut, Sparkles, Lock, Menu, Search, X,
  TrendingUp, TrendingDown, Minus,
  BookOpen, Zap, FileText, Bell, Shield, Pencil, LineChart, ClipboardList,
  LayoutDashboard, BarChart2, BookText, Calendar as CalendarIcon, Settings as SettingsIcon,
  Newspaper,
} from "lucide-react";
import { useSessionLock } from "@/hooks/use-session-lock";
import { useAuth } from "@/contexts/AuthContext";
import { useSubscription } from "@/contexts/SubscriptionContext";
import { useAppSidebar } from "@/hooks/use-app-sidebar";
import { Button } from "@/components/ui/button";
import { WHITELIST_SYMBOLS } from "@/services/candleData";
import { ASSET_BY_SYMBOL } from "@/data/asset-registry";
import { articles, tips } from "@/data/educationContent";
import { useMarketData } from "@/context/MarketDataProvider";
import type { MarketDirection } from "@/services/marketData";
import { getLiveCalendarHistoricalEvents } from "@/services/calendarService";
import type { CalendarEvent } from "@/data/calendarEvents";
import { getAllCalendarEvents } from "@/services/calendarData";

// ── Types ─────────────────────────────────────────────────────────────────────

type AssetResult = { kind: "asset"; symbol: string; name: string; category: string; direction?: MarketDirection };
type GuideResult = { kind: "article" | "tip"; id: string; title: string; description: string };
type PageResult  = { kind: "page"; label: string; path: string };
type EventResult = {
  kind: "event";
  id: string;              // navigation target (prefers next upcoming, else latest with actual)
  eventKey: string;
  name: string;
  currency: string;
  actual: string;          // most recent actual
  forecast: string;        // most recent forecast
  previous: string;        // most recent previous
  impact: CalendarEvent["impact"];
  occurrences: number;
  matchQuality: number;    // 2 = exact/alias, 1 = substring
  nextRelease?: { id: string; date: string; time: string };
  beatMiss?: "beat" | "miss";
};
type SearchResult = AssetResult | GuideResult | PageResult | EventResult;

// ── Event search cache (lazy, shared across SmartSearch and MobileSearchOverlay) ──

let _evCache: CalendarEvent[] | null = null;
let _evLoading = false;
let _evFailedAt: number | null = null;
const _evListeners = new Set<() => void>();
const EV_RETRY_MS = 30_000;

function triggerEventLoad() {
  if (_evCache !== null || _evLoading) return;
  if (_evFailedAt !== null && Date.now() - _evFailedAt < EV_RETRY_MS) return;
  _evLoading = true;
  getLiveCalendarHistoricalEvents()
    .then((events) => {
      _evCache = events;
      _evLoading = false;
      _evFailedAt = null;
      _evListeners.forEach((cb) => cb());
    })
    .catch(() => {
      _evLoading = false;
      _evFailedAt = Date.now();
      _evListeners.forEach((cb) => cb()); // notify so "Loading…" clears
    });
}

function useCalendarEventsForSearch(): { events: CalendarEvent[] | null; loading: boolean; failed: boolean } {
  const [, setTick] = useState(0);
  useEffect(() => {
    const cb = () => setTick((t) => t + 1);
    _evListeners.add(cb);
    return () => { _evListeners.delete(cb); };
  }, []);
  return { events: _evCache, loading: _evLoading, failed: _evFailedAt !== null && _evCache === null };
}

// Common abbreviations and partial expansions — query must match key OR any value substring.
const EVENT_ALIAS_TABLE: Record<string, string[]> = {
  cpi:   ["consumer price index", "cpi"],
  nfp:   ["non-farm payroll", "nonfarm payroll", "nfp", "payrolls"],
  fomc:  ["federal open market committee", "fomc", "fed meeting", "federal reserve"],
  gdp:   ["gross domestic product", "gdp"],
  ppi:   ["producer price index", "ppi"],
  pce:   ["personal consumption expenditure", "pce"],
  pmi:   ["purchasing managers", "pmi", "markit pmi"],
  ism:   ["ism manufacturing", "ism services", "ism"],
  jolts: ["jolts", "job openings"],
  retail: ["retail sales"],
  rba:   ["reserve bank of australia", "rba"],
  boe:   ["bank of england", "boe"],
  ecb:   ["european central bank", "ecb"],
};

const IMPACT_RANK: Record<CalendarEvent["impact"], number> = { high: 3, medium: 2, low: 1 };

// Short exact alias keys that bypass the 3-char minimum for expansion.
const ALIAS_KEYS = new Set(Object.keys(EVENT_ALIAS_TABLE));

function computeEventResults(
  query: string,
  history: CalendarEvent[],
  upcoming: CalendarEvent[],
): EventResult[] {
  const q = query.toLowerCase().trim();
  if (!q) return [];

  // Build expanded terms: start with the raw query; expand via alias table only
  // when query is an exact alias key OR >= 3 chars.
  const terms = new Set<string>([q]);
  if (q.length >= 3 || ALIAS_KEYS.has(q)) {
    for (const aliases of Object.values(EVENT_ALIAS_TABLE)) {
      if (aliases.some((a) => a.includes(q) || q.includes(a))) {
        aliases.forEach((a) => terms.add(a));
      }
    }
  }

  // Helper: score how well an event matches (2 = exact alias key match, 1 = substring)
  function matchScore(ev: CalendarEvent): number {
    const name = ev.event.toLowerCase();
    const key = ev.eventKey;
    if (ALIAS_KEYS.has(q)) {
      const aliasValues = EVENT_ALIAS_TABLE[q] ?? [];
      if (aliasValues.some((a) => name.includes(a) || key.includes(a))) return 2;
    }
    if (name.includes(q) || key.includes(q)) return 2;
    if ([...terms].some((t) => name.includes(t) || key.includes(t))) return 1;
    return 0;
  }

  const nowMs = Date.now();

  // Combine history + upcoming, dedupe by id
  const allIds = new Set<string>();
  const allEvents: CalendarEvent[] = [];
  for (const ev of [...history, ...upcoming]) {
    if (!allIds.has(ev.id)) { allIds.add(ev.id); allEvents.push(ev); }
  }

  // Group by eventKey
  type Group = { hist: CalendarEvent[]; up: CalendarEvent[]; score: number };
  const byKey = new Map<string, Group>();
  for (const ev of allEvents) {
    const score = matchScore(ev);
    if (score === 0) continue;
    const isUp = new Date(ev.scheduledAt).getTime() >= nowMs;
    const g = byKey.get(ev.eventKey) ?? { hist: [], up: [], score };
    if (isUp) g.up.push(ev); else g.hist.push(ev);
    if (score > g.score) g.score = score;
    byKey.set(ev.eventKey, g);
  }

  return [...byKey.entries()]
    .map(([, g]) => {
      const histSorted = [...g.hist].sort((a, b) => b.scheduledAt.localeCompare(a.scheduledAt));
      const upSorted   = [...g.up  ].sort((a, b) => a.scheduledAt.localeCompare(b.scheduledAt));

      // Representative for figures: most recent historical with actual value
      const rep = histSorted.find((e) => e.actual && e.actual !== "—") ?? histSorted[0] ?? upSorted[0];
      if (!rep) return null;

      const nextUp = upSorted[0] ?? null;

      // Beat/miss: compare actual vs forecast numerically
      let beatMiss: EventResult["beatMiss"];
      const a = parseFloat(rep.actual ?? "");
      const f = parseFloat(rep.forecast ?? "");
      if (!Number.isNaN(a) && !Number.isNaN(f) && f !== 0) {
        beatMiss = a > f ? "beat" : a < f ? "miss" : undefined;
      }

      return {
        kind: "event" as const,
        id: nextUp?.id ?? rep.id,
        eventKey: rep.eventKey,
        name: rep.event,
        currency: rep.currency,
        actual: rep.actual ?? "—",
        forecast: rep.forecast ?? "—",
        previous: rep.previous ?? "—",
        impact: rep.impact,
        occurrences: g.hist.length + g.up.length,
        matchQuality: g.score,
        nextRelease: nextUp
          ? { id: nextUp.id, date: nextUp.date, time: nextUp.time }
          : undefined,
        beatMiss,
      } as EventResult;
    })
    .filter((r): r is EventResult => r !== null)
    .sort((a, b) =>
      b.matchQuality - a.matchQuality ||
      IMPACT_RANK[b.impact] - IMPACT_RANK[a.impact] ||
      b.occurrences - a.occurrences,
    )
    .slice(0, 4);
}

// ── Constants ─────────────────────────────────────────────────────────────────

const PAGES: { label: string; path: string }[] = [
  { label: "Dashboard",    path: "/dashboard" },
  { label: "Trade",        path: "/trade" },
  { label: "Review",       path: "/review" },
  { label: "Journal",      path: "/review?tab=journal" },
  { label: "Analytics",    path: "/review?tab=analytics" },
  { label: "Planner",      path: "/review?tab=planner" },
  { label: "Risk",         path: "/review?tab=risk" },
  { label: "Calendar",     path: "/calendar" },
  { label: "Alerts",       path: "/alerts" },
  { label: "Guides",       path: "/education" },
  { label: "Trading Tips", path: "/education?view=tips" },
  { label: "Settings",     path: "/settings" },
];

function pageIcon(label: string) {
  switch (label) {
    case "Dashboard":    return <LayoutDashboard className="h-3.5 w-3.5" />;
    case "Trade":        return <BarChart2 className="h-3.5 w-3.5" />;
    case "Review":       return <BookText className="h-3.5 w-3.5" />;
    case "Journal":      return <Pencil className="h-3.5 w-3.5" />;
    case "Analytics":    return <LineChart className="h-3.5 w-3.5" />;
    case "Planner":      return <ClipboardList className="h-3.5 w-3.5" />;
    case "Risk":         return <Shield className="h-3.5 w-3.5" />;
    case "Calendar":     return <CalendarIcon className="h-3.5 w-3.5" />;
    case "Alerts":       return <Bell className="h-3.5 w-3.5" />;
    case "Guides":       return <BookOpen className="h-3.5 w-3.5" />;
    case "Trading Tips": return <Zap className="h-3.5 w-3.5" />;
    case "Settings":     return <SettingsIcon className="h-3.5 w-3.5" />;
    default:             return <FileText className="h-3.5 w-3.5" />;
  }
}

// ── Shared search logic ────────────────────────────────────────────────────────

function useSearchState() {
  const navigate = useNavigate();
  const { quotes, subscribeSymbols } = useMarketData();
  const { events: calEvents, loading: calLoading, failed: calFailed } = useCalendarEventsForSearch();

  const [query, setQuery]           = useState("");
  const [activeIdx, setActiveIdx]   = useState(0);

  useEffect(() => { subscribeSymbols(WHITELIST_SYMBOLS); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { setActiveIdx(0); }, [query]);

  const groups = useMemo(() => {
    const q = query.toLowerCase().trim();
    if (!q) return {
      assets: [] as AssetResult[], guides: [] as GuideResult[],
      pages: [] as PageResult[], events: [] as EventResult[], evLoading: false,
    };

    const assets: AssetResult[] = WHITELIST_SYMBOLS
      .filter(sym => {
        const asset = ASSET_BY_SYMBOL[sym];
        return sym.toLowerCase().includes(q) || (asset?.name ?? "").toLowerCase().includes(q);
      })
      .slice(0, 3)
      .map(sym => ({
        kind: "asset" as const,
        symbol: sym,
        name: ASSET_BY_SYMBOL[sym]?.name ?? sym,
        category: ASSET_BY_SYMBOL[sym]?.category ?? "",
        direction: quotes[sym]?.direction,
      }));

    const guides: GuideResult[] = [
      ...articles
        .filter(a =>
          a.title.toLowerCase().includes(q) ||
          a.description.toLowerCase().includes(q) ||
          a.tags.some(t => t.toLowerCase().includes(q))
        )
        .map(a => ({ kind: "article" as const, id: a.id, title: a.title, description: a.description })),
      ...tips
        .filter(t =>
          t.title.toLowerCase().includes(q) ||
          t.description.toLowerCase().includes(q) ||
          t.tags.some(tag => tag.toLowerCase().includes(q))
        )
        .map(t => ({ kind: "tip" as const, id: t.id, title: t.title, description: t.description })),
    ].slice(0, 3);

    const pages: PageResult[] = PAGES
      .filter(p => p.label.toLowerCase().includes(q))
      .slice(0, 3)
      .map(p => ({ kind: "page" as const, label: p.label, path: p.path }));

    const upcoming = getAllCalendarEvents();
    const events = computeEventResults(q, calEvents ?? [], upcoming);
    const evLoading = calEvents === null && calLoading && !calFailed;

    return { assets, guides, pages, events, evLoading };
  }, [query, quotes, calEvents, calLoading, calFailed]);

  const flatResults = useMemo(
    () => [...groups.assets, ...groups.guides, ...groups.pages, ...groups.events],
    [groups],
  );
  const hasResults = flatResults.length > 0 || groups.evLoading;

  function go(result: SearchResult, onDone?: () => void) {
    setQuery("");
    onDone?.();
    if (result.kind === "asset")   { navigate(`/trade/${result.symbol}`); return; }
    if (result.kind === "article") { navigate(`/education?article=${result.id}`); return; }
    if (result.kind === "tip")     { navigate(`/education?view=tips&tip=${result.id}`); return; }
    if (result.kind === "page")    { navigate(result.path); return; }
    if (result.kind === "event")   { navigate(`/calendar?eventId=${result.id}`, { state: { fromSearch: true } }); return; }
  }

  function directionBadge(direction?: MarketDirection) {
    if (direction === "up")   return <TrendingUp   className="h-3 w-3 text-success shrink-0" />;
    if (direction === "down") return <TrendingDown  className="h-3 w-3 text-destructive shrink-0" />;
    if (direction === "flat") return <Minus         className="h-3 w-3 text-muted-foreground shrink-0" />;
    return null;
  }

  return { query, setQuery, activeIdx, setActiveIdx, groups, flatResults, hasResults, go, directionBadge };
}

// ── Shared results list ────────────────────────────────────────────────────────

interface SearchResultItemsProps {
  groups: { assets: AssetResult[]; guides: GuideResult[]; pages: PageResult[]; events: EventResult[]; evLoading: boolean };
  flatResults: SearchResult[];
  activeIdx: number;
  setActiveIdx: (i: number) => void;
  go: (r: SearchResult, onDone?: () => void) => void;
  directionBadge: (d?: MarketDirection) => React.ReactNode;
  onDone?: () => void;
}

function SearchResultItems({ groups, flatResults, activeIdx, setActiveIdx, go, directionBadge, onDone }: SearchResultItemsProps) {
  return (
    <>
      {groups.assets.length > 0 && (
        <div>
          <p className="px-3 pt-2 pb-1 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
            Assets
          </p>
          {groups.assets.map((r, i) => (
            <button
              key={r.symbol}
              type="button"
              className={`w-full flex items-center gap-2.5 px-3 py-2 text-sm text-left transition-colors ${i === activeIdx ? "bg-accent text-accent-foreground" : "hover:bg-accent/50"}`}
              onMouseEnter={() => setActiveIdx(i)}
              onClick={() => go(r, onDone)}
            >
              <BarChart2 className="h-3.5 w-3.5 text-muted-foreground shrink-0" />
              <span className="font-medium">{r.symbol}</span>
              <span className="text-muted-foreground text-xs truncate">{r.name}</span>
              <span className="ml-auto">{directionBadge(r.direction)}</span>
            </button>
          ))}
        </div>
      )}

      {groups.guides.length > 0 && (
        <div>
          {groups.assets.length > 0 && <div className="border-t border-border/50 mx-3" />}
          <p className="px-3 pt-2 pb-1 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
            Guides & Tips
          </p>
          {groups.guides.map((r, i) => {
            const gi = groups.assets.length + i;
            return (
              <button
                key={r.id}
                type="button"
                className={`w-full flex items-center gap-2.5 px-3 py-2 text-sm text-left transition-colors ${gi === activeIdx ? "bg-accent text-accent-foreground" : "hover:bg-accent/50"}`}
                onMouseEnter={() => setActiveIdx(gi)}
                onClick={() => go(r, onDone)}
              >
                {r.kind === "article"
                  ? <BookOpen className="h-3.5 w-3.5 text-muted-foreground shrink-0" />
                  : <Zap      className="h-3.5 w-3.5 text-muted-foreground shrink-0" />}
                <span className="font-medium truncate">{r.title}</span>
                <Badge variant="outline" className="ml-auto text-[10px] shrink-0 capitalize">{r.kind}</Badge>
              </button>
            );
          })}
        </div>
      )}

      {groups.pages.length > 0 && (
        <div>
          {(groups.assets.length > 0 || groups.guides.length > 0) && (
            <div className="border-t border-border/50 mx-3" />
          )}
          <p className="px-3 pt-2 pb-1 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
            Pages
          </p>
          {groups.pages.map((r, i) => {
            const gi = groups.assets.length + groups.guides.length + i;
            return (
              <button
                key={r.path}
                type="button"
                className={`w-full flex items-center gap-2.5 px-3 py-2 text-sm text-left transition-colors ${gi === activeIdx ? "bg-accent text-accent-foreground" : "hover:bg-accent/50"}`}
                onMouseEnter={() => setActiveIdx(gi)}
                onClick={() => go(r, onDone)}
              >
                <span className="text-muted-foreground shrink-0">{pageIcon(r.label)}</span>
                <span className="font-medium">{r.label}</span>
              </button>
            );
          })}
        </div>
      )}

      {(groups.events.length > 0 || groups.evLoading) && (
        <div>
          {(groups.assets.length > 0 || groups.guides.length > 0 || groups.pages.length > 0) && (
            <div className="border-t border-border/50 mx-3" />
          )}
          <p className="px-3 pt-2 pb-1 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
            News Events
          </p>
          {groups.evLoading ? (
            <div className="px-3 py-2 text-xs text-muted-foreground">Loading events…</div>
          ) : (
            groups.events.map((r, i) => {
              const gi = groups.assets.length + groups.guides.length + groups.pages.length + i;
              const hasActual   = r.actual   && r.actual   !== "—";
              const hasForecast = r.forecast && r.forecast !== "—";
              return (
                <button
                  key={r.eventKey}
                  type="button"
                  className={`w-full flex flex-col gap-0.5 px-3 py-2 text-sm text-left transition-colors ${gi === activeIdx ? "bg-accent text-accent-foreground" : "hover:bg-accent/50"}`}
                  onMouseEnter={() => setActiveIdx(gi)}
                  onClick={() => go(r, onDone)}
                >
                  {/* Row 1: icon · name · currency · beat/miss · figures */}
                  <div className="flex items-center gap-2.5 w-full min-w-0">
                    <Newspaper className="h-3.5 w-3.5 text-muted-foreground shrink-0" />
                    <span className="font-medium truncate">{r.name}</span>
                    <span className="text-muted-foreground text-xs shrink-0">{r.currency}</span>
                    {r.beatMiss && (
                      <span className="text-muted-foreground text-xs shrink-0">
                        {r.beatMiss === "beat" ? "▲" : "▼"}
                      </span>
                    )}
                    {(hasActual || hasForecast) && (
                      <span className="ml-auto text-xs font-mono text-muted-foreground shrink-0">
                        {hasActual && `A:${r.actual}`}
                        {hasActual && hasForecast && " "}
                        {hasForecast && `F:${r.forecast}`}
                      </span>
                    )}
                  </div>
                  {/* Row 2: next release date/time (if any) */}
                  {r.nextRelease && (
                    <div className="flex items-center gap-1 pl-6 text-[11px] text-muted-foreground">
                      <CalendarIcon className="h-3 w-3 shrink-0" />
                      <span>Next: {r.nextRelease.date} {r.nextRelease.time}</span>
                    </div>
                  )}
                </button>
              );
            })
          )}
        </div>
      )}

      <div className="h-1.5" />
    </>
  );
}

// ── Desktop SmartSearch ────────────────────────────────────────────────────────

function SmartSearch() {
  const { query, setQuery, activeIdx, setActiveIdx, groups, flatResults, hasResults, go, directionBadge } = useSearchState();
  const [open, setOpen]       = useState(false);
  const containerRef          = useRef<HTMLDivElement>(null);
  const inputRef              = useRef<HTMLInputElement>(null);

  useEffect(() => {
    function onMouseDown(e: MouseEvent) {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    }
    document.addEventListener("mousedown", onMouseDown);
    return () => document.removeEventListener("mousedown", onMouseDown);
  }, []);

  function handleKeyDown(e: React.KeyboardEvent<HTMLInputElement>) {
    if (!open || !hasResults) return;
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setActiveIdx(Math.min(activeIdx + 1, flatResults.length - 1));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setActiveIdx(Math.max(activeIdx - 1, 0));
    } else if (e.key === "Enter") {
      const item = flatResults[activeIdx];
      if (item) go(item, () => setOpen(false));
    } else if (e.key === "Escape") {
      setOpen(false);
      inputRef.current?.blur();
    }
  }

  return (
    <div ref={containerRef} className="relative flex-1 max-w-xl hidden md:block">
      <Sparkles className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground pointer-events-none z-10" />
      <Input
        ref={inputRef}
        type="text"
        placeholder="Search assets, guides, news, pages…"
        value={query}
        onChange={e => {
          triggerEventLoad();
          setQuery(e.target.value);
          setOpen(e.target.value.length > 0);
        }}
        onFocus={() => { triggerEventLoad(); if (query.length > 0) setOpen(true); }}
        onKeyDown={handleKeyDown}
        className="pl-10 h-9 bg-muted/50 border-muted text-sm"
        autoComplete="off"
      />

      {open && hasResults && (
        <div
          className="absolute top-full mt-1 w-full bg-popover border border-border rounded-lg shadow-lg z-50 overflow-hidden"
          onMouseDown={e => e.preventDefault()}
        >
          <SearchResultItems
            groups={groups}
            flatResults={flatResults}
            activeIdx={activeIdx}
            setActiveIdx={setActiveIdx}
            go={go}
            directionBadge={directionBadge}
            onDone={() => setOpen(false)}
          />
        </div>
      )}
    </div>
  );
}

// ── Mobile search overlay ──────────────────────────────────────────────────────

const QUICK_LINK_LABELS = ["Trade", "Review", "Calendar", "Alerts", "Guides", "Settings"] as const;
const QUICK_LINKS = PAGES.filter(p => (QUICK_LINK_LABELS as readonly string[]).includes(p.label));

function MobileSearchOverlay({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { query, setQuery, activeIdx, setActiveIdx, groups, flatResults, hasResults, go, directionBadge } = useSearchState();
  const inputRef = useRef<HTMLInputElement>(null);

  // Autofocus on open; trigger event data load; clear query on close
  useEffect(() => {
    if (open) {
      triggerEventLoad();
      const id = setTimeout(() => inputRef.current?.focus(), 50);
      return () => clearTimeout(id);
    } else {
      setQuery("");
    }
  }, [open, setQuery]);

  // Body scroll lock — restore previous value so we don't clobber other scroll locks
  useEffect(() => {
    if (!open) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => { document.body.style.overflow = prev; };
  }, [open]);

  if (!open) return null;

  function handleKeyDown(e: React.KeyboardEvent<HTMLInputElement>) {
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setActiveIdx(Math.min(activeIdx + 1, flatResults.length - 1));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setActiveIdx(Math.max(activeIdx - 1, 0));
    } else if (e.key === "Enter") {
      const item = flatResults[activeIdx];
      if (item) go(item, onClose);
    } else if (e.key === "Escape") {
      onClose();
    }
  }

  const showQuickLinks = query.length === 0;

  return (
    <div
      className="fixed inset-x-0 top-0 h-dvh z-[200] flex flex-col bg-background md:hidden"
      style={{ paddingTop: "env(safe-area-inset-top, 0px)" }}
    >
      {/* Input row */}
      <div className="flex items-center gap-2 px-4 h-14 border-b border-border shrink-0">
        <Sparkles className="h-4 w-4 text-muted-foreground shrink-0" />
        <input
          ref={inputRef}
          type="text"
          value={query}
          onChange={e => setQuery(e.target.value)}
          onKeyDown={handleKeyDown}
          placeholder="Search assets, guides, news, pages…"
          autoComplete="off"
          className="flex-1 bg-transparent text-sm text-foreground placeholder:text-muted-foreground outline-none"
        />
        <Button
          variant="ghost"
          size="icon"
          onClick={onClose}
          aria-label="Close search"
          className="shrink-0 h-9 w-9"
        >
          <X className="h-4 w-4" />
        </Button>
      </div>

      {/* Scrollable body */}
      <div className="flex-1 overflow-y-auto">
        {showQuickLinks ? (
          <>
            <p className="px-4 pt-4 pb-2 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
              Quick links
            </p>
            {QUICK_LINKS.map((page) => (
              <button
                key={page.path}
                type="button"
                onClick={() => go({ kind: "page", label: page.label, path: page.path }, onClose)}
                className="w-full flex items-center gap-3 px-4 h-12 text-sm text-left transition-colors hover:bg-accent/50"
              >
                <span className="text-muted-foreground shrink-0">{pageIcon(page.label)}</span>
                <span className="text-foreground">{page.label}</span>
              </button>
            ))}
          </>
        ) : hasResults ? (
          <SearchResultItems
            groups={groups}
            flatResults={flatResults}
            activeIdx={activeIdx}
            setActiveIdx={setActiveIdx}
            go={go}
            directionBadge={directionBadge}
            onDone={onClose}
          />
        ) : (
          <div className="flex items-center justify-center h-24 text-sm text-muted-foreground px-6 text-center">
            No matches. Try a pair, a guide, or a page name.
          </div>
        )}
      </div>
    </div>
  );
}

// ── AppHeader ─────────────────────────────────────────────────────────────────

interface AppHeaderProps {
  title: string;
  rightContent?: React.ReactNode;
}

export function AppHeader({ title, rightContent }: AppHeaderProps) {
  const { lock } = useSessionLock();
  const { user, signOut } = useAuth();
  const { subscriptionTier, isFoundingMember, isTrial, isLoading } = useSubscription();
  const { setMobileOpen } = useAppSidebar();
  const navigate = useNavigate();

  const [mobileSearchOpen, setMobileSearchOpen] = useState(false);

  const tierName = isFoundingMember ? "Founding" : subscriptionTier === "pro" ? "Pro" : subscriptionTier === "standard" ? "Standard" : null;
  const badgeLabel = !isLoading && tierName ? (isTrial ? `${tierName} · Trial` : tierName) : null;

  const userEmail = user?.email ?? "";
  const avatarInitials = userEmail ? userEmail.slice(0, 2).toUpperCase() : "?";
  const displayEmail = userEmail.length > 28 ? `${userEmail.slice(0, 26)}…` : userEmail;

  async function handleSignOut() {
    await signOut();
    navigate("/login");
  }

  return (
    <>
      <header
        className="
        h-14 sticky top-0 z-30
        border-b border-border
        bg-background/70 backdrop-blur supports-[backdrop-filter]:bg-background/60
        flex items-center justify-between px-3 md:px-6 gap-2 md:gap-6 shrink-0
      "
      >
        <div className="flex items-center gap-3 shrink-0">
          <Button
            variant="ghost"
            size="icon"
            className="md:hidden h-8 w-8"
            onPointerDown={(e) => { e.preventDefault(); setMobileOpen(true); }}
          >
            <Menu className="h-5 w-5" />
            <span className="sr-only">Open menu</span>
          </Button>
          <h1 className="text-xl font-semibold text-foreground">{title}</h1>
        </div>

        {/* Desktop Smart Search */}
        <SmartSearch />

        <div className="flex items-center gap-4 shrink-0">
          {rightContent}

          {/* Mobile search button */}
          <Button
            variant="ghost"
            size="icon"
            className="md:hidden h-10 w-10"
            onClick={() => setMobileSearchOpen(true)}
            aria-label="Search"
          >
            <Search className="h-5 w-5" />
          </Button>

          {badgeLabel && (
            <Badge variant="secondary" className="hidden md:inline-flex text-xs font-medium h-6 px-2.5">
              {badgeLabel}
            </Badge>
          )}

          <DropdownMenu>
            <DropdownMenuTrigger className="flex items-center gap-2 hover:opacity-80 transition-opacity">
              <Avatar className="h-8 w-8">
                <AvatarFallback className="bg-primary text-primary-foreground text-sm font-medium">
                  {avatarInitials}
                </AvatarFallback>
              </Avatar>
              <ChevronDown className="h-4 w-4 text-muted-foreground" />
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-56">
              <DropdownMenuLabel className="py-2">
                <div className="flex flex-col space-y-1">
                  <p className="text-xs text-muted-foreground truncate">{displayEmail}</p>
                </div>
              </DropdownMenuLabel>
              <DropdownMenuSeparator />
              <DropdownMenuItem className="py-2" onClick={() => navigate("/settings")}>
                <User className="mr-2.5 h-4 w-4" />
                Profile
              </DropdownMenuItem>
              <DropdownMenuItem className="py-2" onClick={lock}>
                <Lock className="mr-2.5 h-4 w-4" />
                Lock now
              </DropdownMenuItem>
              <DropdownMenuSeparator />
              <DropdownMenuItem className="py-2" onClick={handleSignOut}>
                <LogOut className="mr-2.5 h-4 w-4" />
                Sign out
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </header>

      <MobileSearchOverlay open={mobileSearchOpen} onClose={() => setMobileSearchOpen(false)} />
    </>
  );
}
