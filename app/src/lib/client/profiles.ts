import { useQuery } from "@tanstack/react-query";

import { api } from "./api";

/** A profile by `@username` or wallet address. Works without a session. */
export function useProfile(handle: string | undefined) {
  return useQuery({
    queryKey: ["profile", handle],
    queryFn: () => api.profile(handle!),
    enabled: Boolean(handle),
    staleTime: 10_000,
    retry: false,
  });
}
