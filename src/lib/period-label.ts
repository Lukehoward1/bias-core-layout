const HEADING_MAP: Record<string, string> = {
  "This Week": "This Week",
  "This Month": "This Month",
  "Last Month": "Last Month",
  "Last 3 Months": "Last 3 Months",
  "Year to Date": "Year to Date",
  "This Year": "This Year",
  "All Time": "All Time",
};

/** Returns a title-case heading label for the given DateRange label. */
export function getPeriodHeading(label: string): string {
  return HEADING_MAP[label] ?? "Selected Period";
}
