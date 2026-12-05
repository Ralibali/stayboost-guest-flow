import { useQuery } from "@tanstack/react-query";

import { getStayBoostStats } from "@/lib/stats.functions";
import {
  STAYBOOST_LIVE_SNAPSHOT,
  STATS_REFRESH_MS,
  readCachedStats,
  writeCachedStats,
} from "@/lib/stats";

export function useStayBoostStats() {
  const query = useQuery({
    queryKey: ["stayboost-stats"],
    queryFn: async () => {
      const res = await getStayBoostStats().catch(() => null);
      if (!res?.ok || !res.stats) return readCachedStats();
      writeCachedStats(res.stats);
      return res.stats;
    },
    staleTime: STATS_REFRESH_MS,
    refetchInterval: STATS_REFRESH_MS,
    retry: 0,
  });

  // Server and first client render share the same dated StayBoost snapshot.
  const stats = query.data ?? STAYBOOST_LIVE_SNAPSHOT;
  return { stats, updatedAt: stats.updatedAt };
}
