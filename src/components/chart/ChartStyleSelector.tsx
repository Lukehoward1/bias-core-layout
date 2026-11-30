import type { ComponentType } from 'react';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
} from '@/components/ui/select';
import { CandlestickChart, LineChart, BarChart3, AreaChart } from 'lucide-react';

export type ChartStyle = 'candlestick' | 'bars' | 'line' | 'area' | 'heikin-ashi' | 'hollow';

interface ChartStyleSelectorProps {
  value: ChartStyle;
  onChange: (style: ChartStyle) => void;
}

const chartStyles: { value: ChartStyle; label: string; shortLabel: string; Icon: ComponentType<{ className?: string }> }[] = [
  { value: 'candlestick', label: 'Japanese Candlesticks', shortLabel: 'Candles',    Icon: CandlestickChart },
  { value: 'bars',        label: 'Bars',                  shortLabel: 'Bars',       Icon: BarChart3 },
  { value: 'line',        label: 'Line',                  shortLabel: 'Line',       Icon: LineChart },
  { value: 'area',        label: 'Area',                  shortLabel: 'Area',       Icon: AreaChart },
  { value: 'heikin-ashi', label: 'Heikin Ashi',           shortLabel: 'Heikin',     Icon: CandlestickChart },
  { value: 'hollow',      label: 'Hollow Candles',        shortLabel: 'Hollow',     Icon: CandlestickChart },
];

export function ChartStyleSelector({ value, onChange }: ChartStyleSelectorProps) {
  const currentStyle = chartStyles.find((s) => s.value === value);
  const ariaLabel = `Chart style: ${currentStyle?.shortLabel ?? ''}`;

  return (
    <Select value={value} onValueChange={(v) => onChange(v as ChartStyle)}>
      <SelectTrigger
        className="h-10 lg:h-7 min-w-[2.5rem] lg:w-[120px] text-xs bg-transparent border border-border/50 hover:bg-muted data-[state=open]:bg-muted data-[state=open]:border-border/80"
        title={ariaLabel}
        aria-label={ariaLabel}
      >
        <div className="flex items-center gap-1.5 min-w-0 overflow-hidden">
          {currentStyle && <currentStyle.Icon className="h-5 w-5 lg:h-4 lg:w-4 shrink-0" />}
          <span className="hidden lg:block whitespace-nowrap overflow-hidden text-ellipsis">
            {currentStyle?.shortLabel}
          </span>
        </div>
      </SelectTrigger>
      <SelectContent className="bg-card border-border">
        {chartStyles.map((style) => (
          <SelectItem
            key={style.value}
            value={style.value}
            className="text-sm cursor-pointer"
          >
            <div className="flex items-center gap-2">
              <style.Icon className="h-4 w-4" />
              <span>{style.label}</span>
            </div>
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}
