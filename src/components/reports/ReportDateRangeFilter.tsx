import { useState } from "react";
import { format, startOfWeek, endOfWeek, startOfMonth, endOfMonth, subMonths, subDays, startOfYear } from "date-fns";
import { Calendar as CalendarIcon, ChevronDown, ChevronLeft } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Calendar } from "@/components/ui/calendar";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { cn } from "@/lib/utils";

export interface DateRange {
  from: Date;
  to: Date;
  label: string;
}

interface ReportDateRangeFilterProps {
  dateRange: DateRange;
  onDateRangeChange: (range: DateRange) => void;
  firstTradeDate?: Date;
  lastTradeDate?: Date;
}

const presets = [
  { label: "This Week", getValue: () => ({ from: startOfWeek(new Date(), { weekStartsOn: 1 }), to: endOfWeek(new Date(), { weekStartsOn: 1 }) }) },
  { label: "This Month", getValue: () => ({ from: startOfMonth(new Date()), to: endOfMonth(new Date()) }) },
  { label: "Last Month", getValue: () => ({ from: startOfMonth(subMonths(new Date(), 1)), to: endOfMonth(subMonths(new Date(), 1)) }) },
  { label: "Last 3 Months", getValue: () => ({ from: startOfMonth(subMonths(new Date(), 2)), to: endOfMonth(new Date()) }) },
  { label: "Year to Date", getValue: () => ({ from: startOfYear(new Date()), to: new Date() }) },
  { label: "This Year", getValue: () => ({ from: startOfYear(new Date()), to: endOfMonth(new Date()) }) },
];

export function ReportDateRangeFilter({ 
  dateRange, 
  onDateRangeChange, 
  firstTradeDate, 
  lastTradeDate 
}: ReportDateRangeFilterProps) {
  const [isCustomOpen, setIsCustomOpen] = useState(false);
  const [draftFrom, setDraftFrom] = useState<Date | undefined>(undefined);
  const [draftTo, setDraftTo] = useState<Date | undefined>(undefined);

  const handleDayClick = (day: Date) => {
    if (!draftFrom || (draftFrom && draftTo)) {
      setDraftFrom(day);
      setDraftTo(undefined);
    } else if (day < draftFrom) {
      setDraftTo(draftFrom);
      setDraftFrom(day);
    } else {
      setDraftTo(day);
    }
  };

  const openCustomDialog = () => {
    setDraftFrom(undefined);
    setDraftTo(undefined);
    setIsCustomOpen(true);
  };

  const mobilePresets = [
    { label: "Last 7 days",    from: subDays(new Date(), 6),                      to: new Date() },
    { label: "Last 30 days",   from: subDays(new Date(), 29),                     to: new Date() },
    { label: "Last 3 months",  from: startOfMonth(subMonths(new Date(), 2)),      to: new Date() },
    { label: "This year",      from: startOfYear(new Date()),                     to: new Date() },
  ];

  const handlePresetSelect = (preset: typeof presets[0]) => {
    const { from, to } = preset.getValue();
    onDateRangeChange({ from, to, label: preset.label });
  };

  const handleAllTime = () => {
    if (firstTradeDate && lastTradeDate) {
      onDateRangeChange({ from: firstTradeDate, to: lastTradeDate, label: "All Time" });
    } else {
      const from = startOfYear(subMonths(new Date(), 12));
      onDateRangeChange({ from, to: new Date(), label: "All Time" });
    }
  };

  const handleCustomApply = () => {
    if (draftFrom && draftTo) {
      onDateRangeChange({
        from: draftFrom,
        to: draftTo,
        label: `${format(draftFrom, 'MMM d')} – ${format(draftTo, 'MMM d, yyyy')}`
      });
      setIsCustomOpen(false);
    }
  };

  return (
    <div className="flex items-center gap-2">
      <span className="text-xs text-muted-foreground hidden sm:inline">Date Range:</span>
      
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button variant="outline" size="sm" className="h-9 gap-2 text-xs">
            <CalendarIcon className="h-3.5 w-3.5" />
            <span className="max-w-[140px] truncate">{dateRange.label}</span>
            <ChevronDown className="h-3.5 w-3.5 opacity-50" />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-48">
          {presets.map((preset) => (
            <DropdownMenuItem 
              key={preset.label}
              onClick={() => handlePresetSelect(preset)}
              className={cn(
                "text-sm cursor-pointer",
                dateRange.label === preset.label && "bg-accent"
              )}
            >
              {preset.label}
            </DropdownMenuItem>
          ))}
          <DropdownMenuItem 
            onClick={handleAllTime}
            className={cn(
              "text-sm cursor-pointer",
              dateRange.label === "All Time" && "bg-accent"
            )}
          >
            All Time
          </DropdownMenuItem>
          <DropdownMenuItem
            onClick={openCustomDialog}
            className="text-sm cursor-pointer"
          >
            Custom Range...
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>

      {/* Custom Range Dialog — modal so it stays open when the dropdown closes */}
      <Dialog open={isCustomOpen} onOpenChange={setIsCustomOpen}>
        <DialogContent className="sm:max-w-2xl p-0 max-h-[90dvh] overflow-hidden flex flex-col">

          {/* ── Mobile UI (<sm): single range calendar + presets + sticky footer ── */}
          <div className="sm:hidden flex flex-col min-h-0 flex-1">
            {/* Header */}
            <div className="flex items-center gap-2 px-4 py-3 border-b border-border shrink-0">
              <Button variant="ghost" size="icon" className="h-8 w-8 -ml-1 shrink-0" onClick={() => setIsCustomOpen(false)}>
                <ChevronLeft className="h-4 w-4" />
              </Button>
              <span className="font-semibold text-sm">Custom Range</span>
            </div>

            {/* Scrollable body */}
            <div className="flex-1 overflow-y-auto">
              {/* Summary line */}
              <div className="px-4 py-2.5 text-sm text-center text-muted-foreground border-b border-border/40">
                {draftFrom && draftTo
                  ? `${format(draftFrom, "MMM d, yyyy")} – ${format(draftTo, "MMM d, yyyy")}`
                  : draftFrom
                    ? `${format(draftFrom, "MMM d, yyyy")} – select end date`
                    : "Tap a start date to begin"}
              </div>

              {/* Quick presets */}
              <div className="flex flex-wrap gap-2 px-4 py-3">
                {mobilePresets.map((p) => (
                  <button
                    key={p.label}
                    type="button"
                    onClick={() => { setDraftFrom(p.from); setDraftTo(p.to); }}
                    className="rounded-full border border-border px-3 py-1 text-xs text-muted-foreground hover:bg-muted hover:text-foreground transition-colors"
                  >
                    {p.label}
                  </button>
                ))}
              </div>

              {/* Range calendar */}
              <div className="flex justify-center px-2 pb-4">
                <Calendar
                  mode="range"
                  selected={{ from: draftFrom, to: draftTo }}
                  onDayClick={handleDayClick}
                  numberOfMonths={1}
                  className="rounded-md"
                />
              </div>
            </div>

            {/* Sticky footer */}
            <div className="shrink-0 border-t border-border px-4 py-3 flex gap-2 bg-background">
              <Button variant="outline" className="flex-1" onClick={() => setIsCustomOpen(false)}>Cancel</Button>
              <Button className="flex-1" disabled={!draftFrom || !draftTo} onClick={handleCustomApply}>Apply</Button>
            </div>
          </div>

          {/* ── Desktop UI (sm+): two separate calendars, unchanged ── */}
          <div className="hidden sm:flex sm:flex-col p-6 gap-4 overflow-y-auto">
            <DialogHeader>
              <DialogTitle>Select Custom Range</DialogTitle>
            </DialogHeader>
            <div className="grid grid-cols-2 gap-6 py-2">
              <div className="space-y-2">
                <p className="text-xs text-muted-foreground font-medium">From</p>
                <Calendar
                  mode="single"
                  selected={draftFrom}
                  onSelect={setDraftFrom}
                  disabled={(d) => draftTo ? d > draftTo : false}
                  initialFocus
                  className="rounded-md border w-fit"
                />
                {draftFrom && (
                  <p className="text-xs text-foreground">{format(draftFrom, "MMM d, yyyy")}</p>
                )}
              </div>
              <div className="space-y-2">
                <p className="text-xs text-muted-foreground font-medium">To</p>
                <Calendar
                  mode="single"
                  selected={draftTo}
                  onSelect={setDraftTo}
                  disabled={(d) => draftFrom ? d < draftFrom : false}
                  className="rounded-md border w-fit"
                />
                {draftTo && (
                  <p className="text-xs text-foreground">{format(draftTo, "MMM d, yyyy")}</p>
                )}
              </div>
            </div>
            <Button size="sm" className="w-full" onClick={handleCustomApply} disabled={!draftFrom || !draftTo}>
              Apply Range
            </Button>
          </div>

        </DialogContent>
      </Dialog>
    </div>
  );
}
