import { useEffect, useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { format, addDays, subDays, parseISO } from "date-fns";
import { ChevronLeft, ChevronRight, Sun, Moon, TrendingUp, Search } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { cn } from "@/lib/utils";
import { useSessionPlan, useSessionPlanHistory, type SessionPlan } from "@/hooks/use-session-plans";
import { useJournalTrades, type Trade } from "@/hooks/use-journal-trades";
import { useHomeCurrency } from "@/hooks/use-home-currency";
import { currencySymbol } from "@/lib/currency";
import { getAllCalendarEvents } from "@/services/calendarData";
import type { CalendarEvent } from "@/data/calendarEvents";

// ── Economic events card ──────────────────────────────────────────────────────

const IMPACT_STYLES: Record<string, string> = {
  high:   "bg-destructive/10 text-destructive border-destructive/30",
  medium: "bg-warning/10 text-warning border-warning/30",
  low:    "bg-muted/40 text-muted-foreground border-border",
};

function EconomicEventsCard({ date }: { date: string }) {
  const [events, setEvents] = useState<CalendarEvent[]>([]);

  useEffect(() => {
    const all = getAllCalendarEvents();
    setEvents(all.filter((e) => e.date === date).sort((a, b) => a.time.localeCompare(b.time)));
  }, [date]);

  if (events.length === 0) {
    return (
      <div className="rounded-lg border border-border bg-muted/20 p-4 text-xs text-muted-foreground text-center">
        No economic events found for this date
      </div>
    );
  }

  return (
    <div className="rounded-lg border border-border divide-y divide-border overflow-hidden">
      {events.map((e) => (
        <div key={e.id} className="flex items-center gap-3 px-3 py-2 text-xs bg-background hover:bg-muted/30 transition-colors">
          <span className="text-muted-foreground font-mono w-10 shrink-0">{e.time}</span>
          <Badge
            variant="outline"
            className={cn("text-[10px] px-1.5 py-0 h-4 font-medium shrink-0 capitalize", IMPACT_STYLES[e.impact])}
          >
            {e.impact}
          </Badge>
          <span className="font-medium text-foreground flex-1 truncate">{e.event}</span>
          <span className="text-muted-foreground shrink-0 font-mono">{e.currency}</span>
          {e.actual !== "—" && (
            <span className="text-muted-foreground shrink-0">A: {e.actual}</span>
          )}
          {e.forecast !== "—" && (
            <span className="text-muted-foreground shrink-0">F: {e.forecast}</span>
          )}
        </div>
      ))}
    </div>
  );
}

// ── Day stats card ────────────────────────────────────────────────────────────

function DayStatsCard({ date, sym, trades }: { date: string; sym: string; trades: Trade[] }) {
  const dayTrades = trades.filter((t) => t.date === date);

  if (dayTrades.length === 0) {
    return (
      <div className="rounded-lg border border-border bg-muted/20 p-4 text-xs text-muted-foreground text-center">
        No trades recorded for this date
      </div>
    );
  }

  const totalPnl = dayTrades.reduce((s, t) => s + t.pnl, 0);
  const wins = dayTrades.filter((t) => t.status === "win").length;
  const losses = dayTrades.filter((t) => t.status === "loss").length;
  const breakevens = dayTrades.filter((t) => t.status === "breakeven").length;
  const winRate = dayTrades.length > 0 ? Math.round((wins / dayTrades.length) * 100) : 0;
  const pnlPositive = totalPnl >= 0;

  return (
    <div className="grid grid-cols-4 gap-3">
      <div className="rounded-lg border border-border bg-muted/30 p-3 text-center">
        <p className="text-xs text-muted-foreground mb-1">Trades</p>
        <p className="text-lg font-bold text-foreground">{dayTrades.length}</p>
      </div>
      <div className="rounded-lg border border-border bg-muted/30 p-3 text-center">
        <p className="text-xs text-muted-foreground mb-1">Win Rate</p>
        <p className="text-lg font-bold text-foreground">{winRate}%</p>
      </div>
      <div className="rounded-lg border border-border bg-muted/30 p-3 text-center">
        <p className="text-xs text-muted-foreground mb-1">W / L / BE</p>
        <p className="text-lg font-bold text-foreground">{wins} / {losses} / {breakevens}</p>
      </div>
      <div className={cn("rounded-lg border p-3 text-center", pnlPositive ? "border-success/30 bg-success/10" : "border-destructive/30 bg-destructive/10")}>
        <p className="text-xs text-muted-foreground mb-1">P&L</p>
        <p className={cn("text-lg font-bold", pnlPositive ? "text-success" : "text-destructive")}>
          {pnlPositive ? "+" : ""}{sym}{totalPnl.toLocaleString()}
        </p>
      </div>
    </div>
  );
}

// ── Textarea ──────────────────────────────────────────────────────────────────

function PlanTextarea({
  value,
  onChange,
  placeholder,
  rows = 4,
}: {
  value: string;
  onChange: (v: string) => void;
  placeholder: string;
  rows?: number;
}) {
  return (
    <textarea
      value={value}
      onChange={(e) => onChange(e.target.value)}
      placeholder={placeholder}
      rows={rows}
      className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm shadow-sm transition-colors placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring resize-none"
    />
  );
}

// ── Save indicator ────────────────────────────────────────────────────────────

function SaveIndicator({ status }: { status: "idle" | "saving" | "saved" }) {
  if (status === "idle") return null;
  return (
    <span className={cn("text-xs transition-opacity", status === "saving" ? "text-muted-foreground" : "text-success")}>
      {status === "saving" ? "Saving…" : "Saved"}
    </span>
  );
}

// ── Plan-followed toggle ──────────────────────────────────────────────────────

const PLAN_FOLLOWED_OPTIONS = [
  { value: "yes" as const,    label: "Yes",    activeClass: "bg-success/10 text-success border-success/40" },
  { value: "partly" as const, label: "Partly", activeClass: "bg-warning/10 text-warning border-warning/40" },
  { value: "no" as const,     label: "No",     activeClass: "bg-destructive/10 text-destructive border-destructive/40" },
];

function PlanFollowedToggle({
  value,
  onChange,
}: {
  value: "yes" | "partly" | "no" | null;
  onChange: (v: "yes" | "partly" | "no" | null) => void;
}) {
  return (
    <div className="flex gap-2">
      {PLAN_FOLLOWED_OPTIONS.map((opt) => (
        <button
          key={opt.value}
          onClick={() => onChange(value === opt.value ? null : opt.value)}
          className={cn(
            "flex-1 py-1.5 text-sm font-medium rounded-md border transition-colors",
            value === opt.value
              ? opt.activeClass
              : "text-muted-foreground border-border hover:text-foreground hover:bg-muted/50",
          )}
        >
          {opt.label}
        </button>
      ))}
    </div>
  );
}

// ── 7-day strip ───────────────────────────────────────────────────────────────

function SevenDayStrip({
  selectedDate,
  planMap,
  onSelectDate,
}: {
  selectedDate: string;
  planMap: Map<string, "yes" | "partly" | "no" | null>;
  onSelectDate: (date: string) => void;
}) {
  const today = format(new Date(), "yyyy-MM-dd");
  const days = Array.from({ length: 7 }, (_, i) =>
    format(subDays(new Date(), 6 - i), "yyyy-MM-dd"),
  );

  return (
    <div className="flex gap-2 items-end">
      {days.map((day) => {
        const followed = planMap.get(day) ?? null;
        const isSelected = day === selectedDate;
        const isToday = day === today;

        return (
          <button
            key={day}
            onClick={() => onSelectDate(day)}
            title={`${format(parseISO(day), "EEE d MMM")}${followed ? ` · ${followed}` : ""}`}
            className="flex flex-col items-center gap-0.5"
          >
            <div
              className={cn(
                "w-5 h-5 rounded-full border-2 transition-all",
                followed === "yes"    ? "bg-success border-success" :
                followed === "partly" ? "bg-warning border-warning" :
                followed === "no"     ? "bg-destructive border-destructive" :
                "bg-transparent border-muted-foreground/30",
                isSelected && "ring-2 ring-offset-1 ring-primary ring-offset-background",
              )}
            />
            <span className={cn(
              "text-[9px] leading-none",
              isToday ? "text-primary font-semibold" : "text-muted-foreground/60",
            )}>
              {format(parseISO(day), "d")}
            </span>
          </button>
        );
      })}
    </div>
  );
}

// ── History list item ─────────────────────────────────────────────────────────

function HistoryItem({
  plan,
  stats,
  sym,
  onClick,
}: {
  plan: SessionPlan;
  stats: { count: number; pnl: number } | undefined;
  sym: string;
  onClick: () => void;
}) {
  const displayDate = format(parseISO(plan.date), "EEE d MMM yyyy");
  const preview = plan.reflection.trim() || plan.marketBias.trim() || plan.keyLevels.trim() || plan.tradeIdeas.trim();
  const pnlPos = (stats?.pnl ?? 0) >= 0;

  const dotClass =
    plan.planFollowed === "yes"    ? "bg-success" :
    plan.planFollowed === "partly" ? "bg-warning" :
    plan.planFollowed === "no"     ? "bg-destructive" :
    "bg-muted-foreground/30";

  return (
    <button
      onClick={onClick}
      className="w-full text-left px-3 py-2.5 rounded-lg border border-border hover:bg-muted/40 transition-colors"
    >
      <div className="flex items-center justify-between gap-2 mb-1">
        <div className="flex items-center gap-2 min-w-0">
          <div className={cn("w-2 h-2 rounded-full shrink-0", dotClass)} />
          <span className="text-sm font-medium text-foreground truncate">{displayDate}</span>
        </div>
        {stats && (
          <span className="text-xs text-muted-foreground shrink-0">
            {stats.count} trade{stats.count !== 1 ? "s" : ""}{" · "}
            <span className={pnlPos ? "text-success" : "text-destructive"}>
              {pnlPos ? "+" : ""}{sym}{Math.abs(stats.pnl).toLocaleString()}
            </span>
          </span>
        )}
      </div>
      {preview && (
        <p className="text-xs text-muted-foreground line-clamp-2 pl-4">{preview}</p>
      )}
    </button>
  );
}

// ── Main tab component ────────────────────────────────────────────────────────

type PlannerView = "today" | "history";

export function SessionPlanningTab({ initialDate }: { initialDate?: string } = {}) {
  const { homeCurrency } = useHomeCurrency();
  const sym = currencySymbol(homeCurrency);

  const [searchParams] = useSearchParams();

  const [selectedDate, setSelectedDate] = useState<string>(() => {
    if (initialDate) return initialDate;
    const urlDate = searchParams.get("date");
    if (urlDate && /^\d{4}-\d{2}-\d{2}$/.test(urlDate)) return urlDate;
    return format(new Date(), "yyyy-MM-dd");
  });

  const [plannerView, setPlannerView] = useState<PlannerView>("today");
  const [searchQuery, setSearchQuery] = useState("");
  const [monthFilter, setMonthFilter] = useState("all");

  const { plan, isLoading, saveStatus, updateField, updatePlanFollowed } = useSessionPlan(selectedDate);
  const { plans: historyPlans, isLoading: historyLoading, hasMore, loadMore } = useSessionPlanHistory();
  const { trades } = useJournalTrades();

  const tradeDateStats = useMemo(() => {
    const map = new Map<string, { count: number; pnl: number }>();
    trades.forEach((t) => {
      const existing = map.get(t.date);
      if (existing) {
        existing.count += 1;
        existing.pnl += t.pnl;
      } else {
        map.set(t.date, { count: 1, pnl: t.pnl });
      }
    });
    return map;
  }, [trades]);

  const stripPlanMap = useMemo(() => {
    const map = new Map<string, "yes" | "partly" | "no" | null>();
    historyPlans.forEach((p) => map.set(p.date, p.planFollowed));
    map.set(plan.date, plan.planFollowed);
    return map;
  }, [historyPlans, plan.date, plan.planFollowed]);

  const availableMonths = useMemo(() => {
    const months = new Set(historyPlans.map((p) => p.date.slice(0, 7)));
    return Array.from(months).sort().reverse();
  }, [historyPlans]);

  const filteredHistory = useMemo(() => {
    let items = historyPlans;
    if (monthFilter !== "all") items = items.filter((p) => p.date.startsWith(monthFilter));
    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase();
      items = items.filter(
        (p) =>
          p.marketBias.toLowerCase().includes(q) ||
          p.keyLevels.toLowerCase().includes(q) ||
          p.tradeIdeas.toLowerCase().includes(q) ||
          p.reflection.toLowerCase().includes(q),
      );
    }
    return items;
  }, [historyPlans, monthFilter, searchQuery]);

  const goToPrev = () => setSelectedDate(format(subDays(parseISO(selectedDate), 1), "yyyy-MM-dd"));
  const goToNext = () => setSelectedDate(format(addDays(parseISO(selectedDate), 1), "yyyy-MM-dd"));
  const goToToday = () => setSelectedDate(format(new Date(), "yyyy-MM-dd"));

  const isToday = selectedDate === format(new Date(), "yyyy-MM-dd");
  const displayDate = format(parseISO(selectedDate), "EEEE, d MMMM yyyy");

  const planWritten = !!(plan.marketBias || plan.keyLevels || plan.tradeIdeas);
  const reflectionWritten = !!plan.reflection;

  return (
    <div className="space-y-6">
      {/* Segmented control */}
      <div className="flex">
        <div className="inline-flex rounded-lg border border-border p-0.5 bg-muted/40">
          <button
            onClick={() => setPlannerView("today")}
            className={cn(
              "px-4 py-1.5 text-sm rounded-md transition-colors",
              plannerView === "today"
                ? "bg-primary/15 text-primary font-medium"
                : "text-muted-foreground hover:text-foreground",
            )}
          >
            Today
          </button>
          <button
            onClick={() => setPlannerView("history")}
            className={cn(
              "px-4 py-1.5 text-sm rounded-md transition-colors",
              plannerView === "history"
                ? "bg-primary/15 text-primary font-medium"
                : "text-muted-foreground hover:text-foreground",
            )}
          >
            History
          </button>
        </div>
      </div>

      {plannerView === "today" ? (
        <>
          {/* Date navigation */}
          <div className="space-y-2">
            {/* Row 1: date nav (left) + autosave indicator (right) */}
            <div className="flex items-center justify-between flex-wrap gap-3">
              <div className="flex items-center gap-2">
                <Button variant="ghost" size="icon" className="h-8 w-8" onClick={goToPrev}>
                  <ChevronLeft className="h-4 w-4" />
                </Button>
                <span className="text-sm font-medium min-w-[220px] text-center">{displayDate}</span>
                <Button variant="ghost" size="icon" className="h-8 w-8" onClick={goToNext}>
                  <ChevronRight className="h-4 w-4" />
                </Button>
                {!isToday && (
                  <Button variant="outline" size="sm" className="h-7 text-xs ml-1" onClick={goToToday}>
                    Today
                  </Button>
                )}
              </div>
              <div className="flex items-center gap-2">
                <span className="text-xs text-muted-foreground">Autosaves as you type</span>
                <SaveIndicator status={saveStatus} />
              </div>
            </div>

            {/* Row 2: 7-day strip (left) + both status chips (right) */}
            <div className="flex items-center justify-between gap-x-4 gap-y-2 flex-wrap">
              <SevenDayStrip
                selectedDate={selectedDate}
                planMap={stripPlanMap}
                onSelectDate={setSelectedDate}
              />
              {!isLoading && (
                <div className="flex gap-1.5 flex-wrap">
                  {planWritten ? (
                    <span className="inline-flex items-center gap-1 text-[11px] text-success border border-success/30 bg-success/10 px-1.5 py-0.5 rounded-full">
                      <span className="w-1.5 h-1.5 rounded-full bg-success" />
                      Plan written
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1 text-[11px] text-muted-foreground border border-border bg-muted/40 px-1.5 py-0.5 rounded-full">
                      <span className="w-1.5 h-1.5 rounded-full bg-muted-foreground/40" />
                      No plan yet
                    </span>
                  )}
                  {reflectionWritten ? (
                    <span className="inline-flex items-center gap-1 text-[11px] text-success border border-success/30 bg-success/10 px-1.5 py-0.5 rounded-full">
                      <span className="w-1.5 h-1.5 rounded-full bg-success" />
                      Reflection written
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1 text-[11px] text-warning border border-warning/30 bg-warning/10 px-1.5 py-0.5 rounded-full">
                      <span className="w-1.5 h-1.5 rounded-full bg-warning" />
                      Reflection pending
                    </span>
                  )}
                </div>
              )}
            </div>
          </div>

          {/* Pre-Session Plan */}
          <Card>
            <CardHeader className="pb-3">
              <CardTitle className="flex items-center gap-2 text-base">
                <Sun className="h-4 w-4 text-warning" />
                Pre-Session Plan
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-5">
              <div className="space-y-2">
                <Label>Market Bias</Label>
                <PlanTextarea
                  value={isLoading ? "" : plan.marketBias}
                  onChange={(v) => updateField("marketBias", v)}
                  placeholder="What's your read on the market today? Which way are you leaning and why?"
                  rows={3}
                />
              </div>

              <div className="space-y-2">
                <Label>Key Levels</Label>
                <PlanTextarea
                  value={isLoading ? "" : plan.keyLevels}
                  onChange={(v) => updateField("keyLevels", v)}
                  placeholder="Support, resistance, or other levels you're watching today"
                  rows={3}
                />
              </div>

              <div className="space-y-2">
                <Label>Trade Ideas</Label>
                <PlanTextarea
                  value={isLoading ? "" : plan.tradeIdeas}
                  onChange={(v) => updateField("tradeIdeas", v)}
                  placeholder="Specific setups or scenarios you're watching to trade"
                  rows={3}
                />
              </div>

              <div className="space-y-2">
                <Label className="flex items-center gap-1.5">
                  <TrendingUp className="h-3.5 w-3.5 text-muted-foreground" />
                  Today's Economic Events
                </Label>
                <EconomicEventsCard date={selectedDate} />
              </div>
            </CardContent>
          </Card>

          {/* Divider */}
          <div className="relative">
            <div className="absolute inset-0 flex items-center">
              <div className="w-full border-t border-border" />
            </div>
            <div className="relative flex justify-center">
              <span className="bg-background px-3 text-xs text-muted-foreground">Post-Session</span>
            </div>
          </div>

          {/* Post-Session Reflection */}
          <Card>
            <CardHeader className="pb-3">
              <CardTitle className="flex items-center gap-2 text-base">
                <Moon className="h-4 w-4 text-primary" />
                Post-Session Reflection
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-5">
              <div className="space-y-2">
                <Label>Did you stick to your plan?</Label>
                <PlanFollowedToggle
                  value={isLoading ? null : plan.planFollowed}
                  onChange={updatePlanFollowed}
                />
              </div>

              <div className="space-y-2">
                <Label>Reflection</Label>
                <PlanTextarea
                  value={isLoading ? "" : plan.reflection}
                  onChange={(v) => updateField("reflection", v)}
                  placeholder="How did today go compared to your plan? What worked, what didn't?"
                  rows={5}
                />
              </div>

              <div className="space-y-2">
                <Label>Today's Trading Summary</Label>
                <DayStatsCard date={selectedDate} sym={sym} trades={trades} />
              </div>
            </CardContent>
          </Card>
        </>
      ) : (
        /* History view */
        <div className="space-y-4">
          {/* Search + month filter */}
          <div className="flex gap-2">
            <div className="relative flex-1">
              <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-muted-foreground pointer-events-none" />
              <Input
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search plans..."
                className="pl-8 h-8 text-sm"
              />
            </div>
            <Select value={monthFilter} onValueChange={setMonthFilter}>
              <SelectTrigger className="h-8 w-auto min-w-[120px] text-xs">
                <SelectValue placeholder="All months" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All months</SelectItem>
                {availableMonths.map((ym) => (
                  <SelectItem key={ym} value={ym}>
                    {format(parseISO(`${ym}-01`), "MMM yyyy")}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          {/* Results */}
          {historyLoading && historyPlans.length === 0 ? (
            <div className="text-center py-8 text-sm text-muted-foreground">Loading…</div>
          ) : filteredHistory.length === 0 ? (
            <div className="text-center py-8 text-sm text-muted-foreground">
              {searchQuery || monthFilter !== "all"
                ? "No plans match your search."
                : "Your plans and reflections will show up here."}
            </div>
          ) : (
            <div className="space-y-1.5">
              {filteredHistory.map((entry) => (
                <HistoryItem
                  key={entry.id || entry.date}
                  plan={entry}
                  stats={tradeDateStats.get(entry.date)}
                  sym={sym}
                  onClick={() => {
                    setSelectedDate(entry.date);
                    setPlannerView("today");
                  }}
                />
              ))}
            </div>
          )}

          {hasMore && !historyLoading && (
            <div className="text-center pt-2">
              <Button variant="outline" size="sm" onClick={loadMore}>
                Load more
              </Button>
            </div>
          )}
          {historyLoading && historyPlans.length > 0 && (
            <div className="text-center py-2 text-xs text-muted-foreground">Loading more…</div>
          )}
        </div>
      )}
    </div>
  );
}
