import { useSearchParams } from "react-router-dom";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import Journal from "./Journal";
import { DailyRiskLimitTracker } from "@/components/risk/DailyRiskLimitTracker";
import { MaxDrawdownGuard } from "@/components/risk/MaxDrawdownGuard";
import { DynamicRiskAdvisor } from "@/components/risk/DynamicRiskAdvisor";
import { AppHeader } from "@/components/AppHeader";

const VALID_TABS = ["journal", "analytics", "planner", "risk"] as const;
type ReviewTab = (typeof VALID_TABS)[number];

function isValidTab(t: string | null): t is ReviewTab {
  return VALID_TABS.includes(t as ReviewTab);
}

export default function Review() {
  const [params, setParams] = useSearchParams();
  const rawTab = params.get("tab");
  const tab: ReviewTab = isValidTab(rawTab) ? rawTab : "journal";

  const setTab = (t: string) =>
    setParams(
      (p) => {
        const n = new URLSearchParams(p);
        n.set("tab", t);
        return n;
      },
      { replace: true },
    );

  const journalView: "journal" | "reports" | "planner" =
    tab === "analytics" ? "reports" :
    tab === "planner"   ? "planner" :
    "journal";

  return (
    <div className="p-3 sm:p-6 space-y-5">
      <AppHeader title="Review" />

      {/* Tab row: full-width equal tabs on phones, compact left-aligned on sm+ */}
      <div className="overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
        <Tabs value={tab} onValueChange={setTab}>
          <TabsList className="flex w-full h-auto sm:inline-flex sm:h-10 sm:w-auto">
            <TabsTrigger
              value="journal"
              className="flex-1 min-w-0 px-2 text-sm truncate h-10 sm:flex-none sm:min-w-[110px] sm:px-5 sm:h-8"
            >Journal</TabsTrigger>
            <TabsTrigger
              value="analytics"
              className="flex-1 min-w-0 px-2 text-sm truncate h-10 sm:flex-none sm:min-w-[110px] sm:px-5 sm:h-8"
            >Analytics</TabsTrigger>
            <TabsTrigger
              value="planner"
              className="flex-1 min-w-0 px-2 text-sm truncate h-10 sm:flex-none sm:min-w-[110px] sm:px-5 sm:h-8"
            >Planner</TabsTrigger>
            <TabsTrigger
              value="risk"
              className="flex-1 min-w-0 px-2 text-sm truncate h-10 sm:flex-none sm:min-w-[110px] sm:px-5 sm:h-8"
            >Risk</TabsTrigger>
          </TabsList>
        </Tabs>
      </div>

      {/* Single Journal instance — always mounted, hidden only when Risk tab is active */}
      <div className={tab === "risk" ? "hidden" : undefined}>
        <Journal embedded view={journalView} />
      </div>

      {tab === "risk" && (
        <div className="space-y-6">
          <DailyRiskLimitTracker />
          <MaxDrawdownGuard />
          <DynamicRiskAdvisor />
        </div>
      )}
    </div>
  );
}
