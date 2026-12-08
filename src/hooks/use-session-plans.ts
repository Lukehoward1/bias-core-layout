import { useCallback, useEffect, useRef, useState } from "react";
import { supabase } from "@/lib/supabase";
import { useAuth } from "@/contexts/AuthContext";

export interface SessionPlan {
  id: string;
  date: string;
  marketBias: string;
  keyLevels: string;
  tradeIdeas: string;
  reflection: string;
  planFollowed: "yes" | "partly" | "no" | null;
}

type SupabaseRow = {
  id: string;
  user_id: string;
  date: string;
  market_bias: string | null;
  key_levels: string | null;
  reflection: string | null;
  trade_ideas?: string | null;
  plan_followed?: string | null;
};

function fromRow(row: SupabaseRow): SessionPlan {
  return {
    id: row.id,
    date: row.date,
    marketBias: row.market_bias ?? "",
    keyLevels: row.key_levels ?? "",
    tradeIdeas: row.trade_ideas ?? "",
    reflection: row.reflection ?? "",
    planFollowed: (row.plan_followed as "yes" | "partly" | "no" | null) ?? null,
  };
}

function emptyPlan(date: string): SessionPlan {
  return { id: "", date, marketBias: "", keyLevels: "", tradeIdeas: "", reflection: "", planFollowed: null };
}

export type SaveStatus = "idle" | "saving" | "saved";

const PAGE_SIZE = 30;

export function useSessionPlan(date: string) {
  const { user } = useAuth();
  const [plan, setPlan] = useState<SessionPlan>(() => emptyPlan(date));
  const [isLoading, setIsLoading] = useState(true);
  const [saveStatus, setSaveStatus] = useState<SaveStatus>("idle");

  const planRef = useRef<SessionPlan>(plan);
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const savedTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const prevDateRef = useRef<string>(date);
  const flushSaveRef = useRef<() => Promise<void>>(async () => {});

  useEffect(() => { planRef.current = plan; }, [plan]);

  useEffect(() => {
    if (!user || !date) return;
    let cancelled = false;

    if (prevDateRef.current !== date && debounceRef.current !== null) {
      clearTimeout(debounceRef.current);
      debounceRef.current = null;
      flushSaveRef.current();
    }
    prevDateRef.current = date;

    setIsLoading(true);
    const fresh = emptyPlan(date);
    setPlan(fresh);
    planRef.current = fresh;

    supabase
      .from("session_plans")
      .select("*")
      .eq("user_id", user.id)
      .eq("date", date)
      .maybeSingle()
      .then(({ data, error }) => {
        if (cancelled) return;
        if (!error && data) {
          const loaded = fromRow(data as SupabaseRow);
          setPlan(loaded);
          planRef.current = loaded;
        }
        setIsLoading(false);
      });

    return () => { cancelled = true; };
  }, [user?.id, date]);

  const flushSave = useCallback(async () => {
    if (!user) return;
    setSaveStatus("saving");
    const current = planRef.current;

    let usedFallback = false;
    let result = await supabase
      .from("session_plans")
      .upsert(
        {
          user_id: user.id,
          date: current.date,
          market_bias: current.marketBias || null,
          key_levels: current.keyLevels || null,
          reflection: current.reflection || null,
          trade_ideas: current.tradeIdeas || null,
          plan_followed: current.planFollowed ?? null,
        },
        { onConflict: "user_id,date" },
      )
      .select()
      .single();

    if (result.error) {
      console.warn("session_plans: new columns unavailable, saving without trade_ideas/plan_followed:", result.error.message);
      usedFallback = true;
      result = await supabase
        .from("session_plans")
        .upsert(
          {
            user_id: user.id,
            date: current.date,
            market_bias: current.marketBias || null,
            key_levels: current.keyLevels || null,
            reflection: current.reflection || null,
          },
          { onConflict: "user_id,date" },
        )
        .select()
        .single();
    }

    if (!result.error && result.data) {
      const saved = fromRow(result.data as SupabaseRow);
      if (usedFallback) {
        saved.tradeIdeas = current.tradeIdeas;
        saved.planFollowed = current.planFollowed;
      }
      setPlan(saved);
      planRef.current = saved;
    }

    setSaveStatus("saved");
    if (savedTimerRef.current) clearTimeout(savedTimerRef.current);
    savedTimerRef.current = setTimeout(() => setSaveStatus("idle"), 2000);
  }, [user]);

  useEffect(() => { flushSaveRef.current = flushSave; }, [flushSave]);

  const updateField = useCallback(
    (field: "marketBias" | "keyLevels" | "tradeIdeas" | "reflection", value: string) => {
      setPlan((prev) => {
        const next = { ...prev, [field]: value };
        planRef.current = next;
        return next;
      });

      if (debounceRef.current) clearTimeout(debounceRef.current);
      debounceRef.current = setTimeout(flushSave, 1500);
    },
    [flushSave],
  );

  const updatePlanFollowed = useCallback(
    (value: "yes" | "partly" | "no" | null) => {
      setPlan((prev) => {
        const next = { ...prev, planFollowed: value };
        planRef.current = next;
        return next;
      });
      if (debounceRef.current) {
        clearTimeout(debounceRef.current);
        debounceRef.current = null;
      }
      flushSaveRef.current();
    },
    [],
  );

  return { plan, isLoading, saveStatus, updateField, updatePlanFollowed };
}

// ── History hook ──────────────────────────────────────────────────────────────

export function useSessionPlanHistory() {
  const { user } = useAuth();
  const [plans, setPlans] = useState<SessionPlan[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [hasMore, setHasMore] = useState(false);
  const offsetRef = useRef(0);

  useEffect(() => {
    if (!user) return;
    let cancelled = false;
    setIsLoading(true);
    offsetRef.current = 0;

    supabase
      .from("session_plans")
      .select("*")
      .eq("user_id", user.id)
      .order("date", { ascending: false })
      .range(0, PAGE_SIZE - 1)
      .then(({ data, error }) => {
        if (cancelled) return;
        if (!error && data) {
          const rows = (data as SupabaseRow[]).map(fromRow);
          setPlans(rows);
          offsetRef.current = rows.length;
          setHasMore(rows.length === PAGE_SIZE);
        }
        setIsLoading(false);
      });

    return () => { cancelled = true; };
  }, [user?.id]);

  const loadMore = useCallback(async () => {
    if (!user) return;
    setIsLoading(true);
    const offset = offsetRef.current;

    const { data, error } = await supabase
      .from("session_plans")
      .select("*")
      .eq("user_id", user.id)
      .order("date", { ascending: false })
      .range(offset, offset + PAGE_SIZE - 1);

    if (!error && data) {
      const rows = (data as SupabaseRow[]).map(fromRow);
      setPlans((prev) => [...prev, ...rows]);
      offsetRef.current = offset + rows.length;
      setHasMore(rows.length === PAGE_SIZE);
    }
    setIsLoading(false);
  }, [user]);

  return { plans, isLoading, hasMore, loadMore };
}
