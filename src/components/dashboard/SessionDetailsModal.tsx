import React, { useEffect, useMemo, useState, useCallback } from "react";
import { useNavigate } from "react-router-dom";
import * as DialogPrimitive from "@radix-ui/react-dialog";
import { useSwipeToDismiss } from "@/hooks/use-swipe-to-dismiss";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Clock, X } from "lucide-react";
import { useTradingData } from "@/hooks/use-trading-data";
import type { Trade } from "@/hooks/use-journal-trades";

export type TradingSessionName = "Asia" | "London" | "New York" | "Sydney";

const SESSION_HOURS: Record<TradingSessionName, number[]> = {
  "Asia":      [0,1,2,3,4,5,6],
  "London":    [7,8,9,10,11],
  "New York":  [16,17,18,19,20],
  "Sydney":    [21,22,23],
};

// Relative market activity per hour (1–10), from public FX liquidity data.
// Labelled "Typical market activity (general)" — not personal advice.
const SESSION_ACTIVITY: Record<TradingSessionName, number[]> = {
  "Asia":      [3,4,6,7,5,4,3],
  "London":    [5,9,10,8,6],
  "New York":  [7,9,8,6,4],
  "Sydney":    [5,5,4],
};

function HourHeatmap({ sessionName, trades }: { sessionName: TradingSessionName; trades: Trade[] }) {
  const hourStats = useMemo(() => {
    const hours = SESSION_HOURS[sessionName] ?? [];
    return hours.map((h) => {
      const ht = trades.filter((t) => {
        if (!t.entryTime) return false;
        return parseInt(t.entryTime.split(":")[0], 10) === h;
      });
      if (ht.length === 0) return { hour: h, count: 0, wins: 0, winRate: null as number | null };
      const wins = ht.filter((t) => t.status === "win").length;
      return { hour: h, count: ht.length, wins, winRate: wins / ht.length };
    });
  }, [sessionName, trades]);

  const total = hourStats.reduce((s, h) => s + h.count, 0);

  if (total < 5) {
    return (
      <p className="text-xs text-muted-foreground">
        Not enough trades yet to show a pattern (need at least 5 trades in this session with an entry time set).
      </p>
    );
  }

  const best = [...hourStats].filter((h) => h.wins > 0).sort((a, b) => b.wins - a.wins || (b.winRate ?? 0) - (a.winRate ?? 0))[0];

  return (
    <div className="space-y-2">
      <div className="flex gap-1">
        {hourStats.map(({ hour, count, winRate }) => {
          const bg = count === 0
            ? "bg-muted/30 border-border/30"
            : winRate !== null && winRate >= 0.6
              ? "bg-success/20 border-success/40"
              : winRate !== null && winRate <= 0.35
                ? "bg-destructive/15 border-destructive/30"
                : "bg-muted/50 border-border/50";
          return (
            <div
              key={hour}
              title={count > 0
                ? `${String(hour).padStart(2, "0")}:00 UTC — ${count} trade${count > 1 ? "s" : ""}, ${Math.round((winRate ?? 0) * 100)}% win`
                : `${String(hour).padStart(2, "0")}:00 UTC — no data`}
              className={`flex-1 h-10 rounded flex flex-col items-center justify-between py-1 border ${bg} cursor-default`}
            >
              <span className="text-[9px] text-muted-foreground leading-none">{String(hour).padStart(2, "0")}</span>
              {count > 0 && <span className="text-[9px] font-semibold text-foreground leading-none">{count}</span>}
            </div>
          );
        })}
      </div>
      <p className="text-xs text-muted-foreground">
        {best
          ? `Your most wins in this session came around ${String(best.hour).padStart(2, "0")}:00 UTC (${best.wins} win${best.wins > 1 ? "s" : ""} from ${best.count} trade${best.count > 1 ? "s" : ""}). Past results only.`
          : "No winning hour pattern yet."}
      </p>
    </div>
  );
}

function ActivityBar({ sessionName }: { sessionName: TradingSessionName }) {
  const activity = SESSION_ACTIVITY[sessionName] ?? [];
  const hours = SESSION_HOURS[sessionName] ?? [];
  const max = Math.max(...activity, 1);
  return (
    <div className="space-y-1.5">
      <p className="text-xs text-muted-foreground font-medium">Typical market activity (general)</p>
      <div className="flex gap-1 items-end" style={{ height: "32px" }}>
        {activity.map((val, i) => (
          <div key={i} className="flex-1 flex flex-col items-center justify-end gap-0.5">
            <div
              className="w-full bg-primary/25 rounded-sm"
              style={{ height: `${Math.round((val / max) * 26)}px` }}
            />
            <span className="text-[8px] text-muted-foreground leading-none">{String(hours[i] ?? 0).padStart(2, "0")}</span>
          </div>
        ))}
      </div>
    </div>
  );
}

export type TradingSession = {
  name: TradingSessionName;
  region: string;
  status: "active" | "closed";
  accent: string;

  opensAtLabel: string;
  closesAtLabel: string;
  timeRemainingLabel: string;
  timeRemainingSeconds: number;
};

type SessionDetailsModalProps = {
  isOpen: boolean;
  onClose: () => void;
  session: TradingSession | null;
};

const pad2 = (n: number) => String(Math.max(0, Math.floor(n))).padStart(2, "0");

const formatHMS = (seconds: number) => {
  const s = Math.max(0, Math.floor(seconds));
  const hh = Math.floor(s / 3600);
  const mm = Math.floor((s % 3600) / 60);
  const ss = s % 60;
  return `${pad2(hh)}:${pad2(mm)}:${pad2(ss)}`;
};

export function SessionDetailsModal({ isOpen, onClose, session }: SessionDetailsModalProps) {
  const navigate = useNavigate();
  const { allTrades } = useTradingData();

  // keep a ticking counter derived from the incoming session seconds
  const initialSeconds = session?.timeRemainingSeconds ?? 0;
  const [secondsLeft, setSecondsLeft] = useState<number>(initialSeconds);

  useEffect(() => {
    // reset when session changes / opens
    setSecondsLeft(initialSeconds);
  }, [initialSeconds, session?.name, isOpen]);

  useEffect(() => {
    if (!isOpen) return;
    if (!session) return;

    const id = window.setInterval(() => {
      setSecondsLeft((prev) => (prev > 0 ? prev - 1 : 0));
    }, 1000);

    return () => window.clearInterval(id);
  }, [isOpen, session]);

  const safeSession = useMemo<TradingSession>(() => {
    return (
      session ?? {
        name: "Asia",
        region: "Asia-Pacific Markets",
        status: "active",
        accent: "#4361EE",
        opensAtLabel: "—",
        closesAtLabel: "Closes 01:23",
        timeRemainingLabel: "Session closes in",
        timeRemainingSeconds: 3600,
      }
    );
  }, [session]);

  const goToAsset = useCallback(
    (symbol: string) => {
      onClose();
      navigate(`/trade/${symbol}`);
    },
    [navigate, onClose],
  );

  const swipe = useSwipeToDismiss(onClose);

  if (!session) return null;

  return (
    <DialogPrimitive.Root open={isOpen} onOpenChange={(open) => !open && onClose()}>
      <DialogPrimitive.Portal>
        <DialogPrimitive.Overlay
          className="fixed inset-0 bg-black/40 backdrop-blur-sm z-[10000]"
          onClick={(e) => {
            e.preventDefault();
            e.stopPropagation();
            onClose();
          }}
        />

        <DialogPrimitive.Content
          className="fixed left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 w-[92vw] max-w-2xl max-h-[88vh] overflow-y-auto bg-background border border-border rounded-xl p-0 z-[10001]"
          onClick={(e) => e.stopPropagation()}
          onPointerDown={swipe.onPointerDown}
          onPointerMove={swipe.onPointerMove}
          onPointerUp={swipe.onPointerUp}
          onPointerCancel={swipe.onPointerCancel}
          onOpenAutoFocus={(e) => e.preventDefault()}
        >
          {/* Header */}
          <div className="flex items-start justify-between px-5 py-4 border-b border-border">
            <div className="flex flex-col gap-1.5 min-w-0">
              <div className="flex items-center gap-2">
                <div className="w-2.5 h-2.5 rounded-full shrink-0" style={{ backgroundColor: safeSession.accent }} />
                <div className="text-base font-semibold text-foreground leading-tight">{safeSession.name} Session</div>
              </div>
              <div className="flex items-center gap-1.5 flex-wrap">
                <Badge variant="secondary" className="text-xs">{safeSession.region}</Badge>
                <Badge className="text-xs">{safeSession.status === "active" ? "ACTIVE" : "CLOSED"}</Badge>
              </div>
            </div>
            <Button variant="ghost" size="icon" className="shrink-0 -mt-1 -mr-1" onClick={onClose} aria-label="Close">
              <X className="h-4 w-4" />
            </Button>
          </div>

          <div className="p-6 space-y-4">
            {/* Time remaining */}
            <Card className="bg-card border-border">
              <CardContent className="p-5">
                <div className="flex items-center gap-2 mb-3">
                  <Clock className="h-4 w-4 text-primary" />
                  <div className="font-semibold text-foreground">Time Remaining</div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 items-center">
                  <div>
                    <div className="text-sm text-muted-foreground">{safeSession.timeRemainingLabel}</div>
                    <div className="text-3xl font-mono font-bold text-foreground mt-1">{formatHMS(secondsLeft)}</div>
                  </div>

                  <div className="text-sm text-muted-foreground justify-self-end text-right space-y-1">
                    <div className="text-foreground">{safeSession.opensAtLabel}</div>
                    <div className="text-foreground">{safeSession.closesAtLabel}</div>
                  </div>
                </div>
              </CardContent>
            </Card>

            {/* Session stats (demo) */}
            <Card className="bg-card border-border">
              <CardContent className="p-5">
                <div className="font-semibold text-foreground mb-3">Session Stats</div>
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                  {[
                    { label: "Typical volatility", value: "Low" },
                    { label: "Average range", value: "Consolidation" },
                    { label: "Best for", value: "JPY crosses" },
                  ].map(({ label, value }) => (
                    <div key={label} className="bg-muted/30 border border-border/50 rounded-lg p-3 min-w-0">
                      <div className="text-xs text-muted-foreground leading-tight">{label}</div>
                      <div className="text-sm font-semibold text-foreground mt-1 break-words">{value}</div>
                    </div>
                  ))}
                </div>
              </CardContent>
            </Card>

            {/* Your results by hour */}
            <Card className="bg-card border-border">
              <CardContent className="p-5 space-y-4">
                <div className="font-semibold text-foreground">Your results by hour (UTC)</div>
                <HourHeatmap sessionName={safeSession.name} trades={allTrades} />
                <ActivityBar sessionName={safeSession.name} />
              </CardContent>
            </Card>

          </div>
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
}
