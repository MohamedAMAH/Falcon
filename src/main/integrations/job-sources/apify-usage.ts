import type { ApifyUsage } from "../../../shared/types.js";
import { checkCredential } from "../../desktop/credential-check.js";

const usd = (value: unknown) =>
  typeof value === "number" && Number.isFinite(value) && value >= 0
    ? value
    : null;

export async function readApifyUsage(
  token: string,
  transport: typeof fetch = fetch,
): Promise<ApifyUsage | null> {
  try {
    const response = await transport(
      "https://api.apify.com/v2/users/me/limits",
      {
        headers: { Authorization: `Bearer ${token}` },
        redirect: "error",
        signal: AbortSignal.timeout(10_000),
      },
    );
    if (!response.ok) return null;
    const result = (await response.json()) as {
      data?: {
        current?: { monthlyUsageUsd?: unknown };
        limits?: { maxMonthlyUsageUsd?: unknown };
        monthlyUsageCycle?: { endAt?: unknown };
      };
    } | null;
    const usedUsd = usd(result?.data?.current?.monthlyUsageUsd);
    if (usedUsd === null) return null;
    const end = result?.data?.monthlyUsageCycle?.endAt;
    return {
      usedUsd,
      limitUsd: usd(result?.data?.limits?.maxMonthlyUsageUsd),
      cycleEndsAt:
        typeof end === "string" && Number.isFinite(Date.parse(end))
          ? end
          : null,
    };
  } catch {
    return null;
  }
}

export function checkApifyToken(token: string, transport: typeof fetch = fetch) {
  return checkCredential(
    "https://api.apify.com/v2/users/me",
    "Apify",
    "token",
    { Authorization: `Bearer ${token}` },
    transport,
  );
}
