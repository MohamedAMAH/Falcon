import { checkCredential } from "../../desktop/credential-check.js";

type Question =
  | { type: "noul"; instructions: string }
  | {
      type: "choice";
      instructions: string;
      criteria: Record<string, string>;
    };

type Answer = {
  noul?: number;
  choice?: string;
  probabilities?: Record<string, number>;
};

export type Jev = (
  state: unknown,
  questions: Record<string, Question>,
) => Promise<Record<string, Answer>>;

export const jevConfidence = 0.7;

export function isProbability(value: unknown): value is number {
  return (
    typeof value === "number" &&
    Number.isFinite(value) &&
    value >= 0 &&
    value <= 1
  );
}

export function confidentChoice(answer?: Answer): string | undefined {
  const choice = answer?.choice;
  if (typeof choice !== "string") return;
  const confidence = answer?.probabilities?.[choice];
  return isProbability(confidence) && confidence >= jevConfidence
    ? choice
    : undefined;
}

export function jevClient(
  key: string,
  transport: typeof fetch = fetch,
  onInputTokens?: (tokens: number) => void,
): Jev {
  return async (state, questions) => {
    const response = await transport("https://api.typesafe.ai/v1/systemone", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${key}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ model: "jev-latest", state, questions }),
      redirect: "error",
      signal: AbortSignal.timeout(10_000),
    });
    if (!response.ok) throw new Error("Jev could not complete the request.");
    const result = (await response.json()) as {
      answers?: Record<string, Answer>;
      usage?: { input_tokens?: unknown };
    } | null;
    const inputTokens = result?.usage?.input_tokens;
    if (
      typeof inputTokens === "number" &&
      Number.isSafeInteger(inputTokens) &&
      inputTokens > 0
    )
      onInputTokens?.(inputTokens);
    if (
      !result?.answers ||
      typeof result.answers !== "object" ||
      Array.isArray(result.answers)
    )
      throw new Error("Jev returned an invalid response.");
    return result.answers;
  };
}

export function checkJevKey(key: string, transport: typeof fetch = fetch) {
  return checkCredential(
    "https://api.typesafe.ai/v1/models",
    "Jev",
    "key",
    { Authorization: `Bearer ${key}` },
    transport,
  );
}
