import { route } from "@/lib/server/api";
import { getConfig } from "@/lib/server/chain";

/** The program's on-chain config: who the arbiter is, whether the app is paused, faucet terms. */
export const GET = route(async () => {
  const config = await getConfig();
  if (!config) return Response.json({ config: null });
  return Response.json({
    config: {
      admin: config.admin,
      arbiter: config.arbiter,
      mint: config.mint,
      paused: config.paused,
      faucetAmount: config.faucetAmount.toString(),
      faucetCooldownSecs: Number(config.faucetCooldownSecs),
    },
  });
});
