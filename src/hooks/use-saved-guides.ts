import { useState, useEffect, useCallback } from "react";
import { supabase } from "@/lib/supabase";
import { useAuth } from "@/contexts/AuthContext";

const LS_KEY = "streambias.savedGuides.v1";

export type SavedContentType = "article" | "tip";
type SaveKey = string; // `${type}:${id}`

function makeKey(type: SavedContentType, id: string): SaveKey {
  return `${type}:${id}`;
}

function readLS(): Set<SaveKey> {
  try {
    const raw = localStorage.getItem(LS_KEY);
    if (!raw) return new Set();
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return new Set();
    return new Set(parsed.filter((v): v is string => typeof v === "string"));
  } catch {
    return new Set();
  }
}

function writeLS(set: Set<SaveKey>): void {
  try {
    localStorage.setItem(LS_KEY, JSON.stringify(Array.from(set)));
  } catch { /* ignore storage errors */ }
}

export function useSavedGuides() {
  const { user } = useAuth();
  const [saved, setSaved] = useState<Set<SaveKey>>(() => readLS());

  // Load from Supabase once on mount; fall back to localStorage if the table
  // doesn't exist yet or the request fails.
  useEffect(() => {
    if (!user?.id) return;
    supabase
      .from("saved_guides")
      .select("content_type, content_id")
      .eq("user_id", user.id)
      .then(({ data, error }) => {
        if (error) {
          console.warn("[saved-guides] Supabase load failed, using localStorage:", error);
          return;
        }
        if (!data) return;
        const keys = new Set<SaveKey>(
          data.map((r) => makeKey(r.content_type as SavedContentType, r.content_id)),
        );
        setSaved(keys);
        writeLS(keys);
      });
  }, [user?.id]);

  const isSaved = useCallback(
    (type: SavedContentType, id: string) => saved.has(makeKey(type, id)),
    [saved],
  );

  const toggle = useCallback(
    async (type: SavedContentType, id: string) => {
      if (!user?.id) return;
      const key = makeKey(type, id);
      const adding = !saved.has(key);

      // Optimistic update
      setSaved((prev) => {
        const next = new Set(prev);
        if (adding) next.add(key); else next.delete(key);
        writeLS(next);
        return next;
      });

      try {
        if (adding) {
          const { error } = await supabase
            .from("saved_guides")
            .insert({ user_id: user.id, content_type: type, content_id: id });
          if (error) throw error;
        } else {
          const { error } = await supabase
            .from("saved_guides")
            .delete()
            .eq("user_id", user.id)
            .eq("content_type", type)
            .eq("content_id", id);
          if (error) throw error;
        }
      } catch (error) {
        console.warn("[saved-guides] Supabase sync failed, reverting:", error);
        // Rollback optimistic update
        setSaved((prev) => {
          const next = new Set(prev);
          if (adding) next.delete(key); else next.add(key);
          writeLS(next);
          return next;
        });
      }
    },
    [user?.id, saved],
  );

  const savedCount = saved.size;

  return { isSaved, toggle, savedCount };
}
