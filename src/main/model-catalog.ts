import {
  modelEffortLevels,
  type ApiModelCatalog,
  type ApiModelInfo,
  type ApiProvider,
} from "../shared/model-api.js";

type Json = Record<string, unknown>;
const object = (value: unknown): Json =>
  value && typeof value === "object" && !Array.isArray(value)
    ? (value as Json)
    : {};
const strings = (value: unknown) =>
  Array.isArray(value)
    ? value.filter((item): item is string => typeof item === "string")
    : [];

// Models.dev quotes USD per million tokens. Falcon stores nanos per token.
function price(value: unknown) {
  return typeof value === "number" &&
    Number.isFinite(value) &&
    value >= 0 &&
    value <= 100_000
    ? value * 1000
    : undefined;
}

export function parseApiModelCatalog(
  provider: ApiProvider,
  value: unknown,
): ApiModelInfo[] {
  const entry = object(value);
  if (entry.id !== provider) return [];
  const protocol = provider === "openai" ? "responses" : "messages";
  const models: ApiModelInfo[] = [];
  for (const [id, value] of Object.entries(object(entry.models))) {
    const model = object(value);
    const modalities = object(model.modalities);
    const input = strings(modalities.input);
    if (
      !/^[A-Za-z0-9][A-Za-z0-9._-]{0,119}$/.test(id) ||
      id !== model.id ||
      model.type !== "chat" ||
      ["deprecated", "retired"].includes(String(model.status)) ||
      !object(model.api)[protocol] ||
      object(model.capabilities).structured_output !== true ||
      !input.includes("text") ||
      !strings(modalities.output).includes("text")
    )
      continue;
    const pricing = object(object(model.cost).text);
    const inputPrice = price(object(pricing.input).price);
    const outputPrice = price(object(pricing.output).price);
    if (inputPrice === undefined || outputPrice === undefined) continue;
    const output = object(model.limit).output;
    const maxOutput =
      typeof output === "number" && Number.isSafeInteger(output) && output > 0
        ? output
        : undefined;
    const supportsImages =
      input.includes("image") ||
      (input.includes("image/jpeg") && input.includes("image/png"));
    models.push({
      provider,
      id,
      label:
        typeof model.name === "string"
          ? model.name.trim().slice(0, 100) || id
          : id,
      supportsImages,
      maxOutput,
      efforts: modelEffortLevels(object(object(model.capabilities).reasoning).effort),
      input: inputPrice,
      output: outputPrice,
    });
  }
  const labels = new Map<string, number>();
  for (const model of models)
    labels.set(model.label, (labels.get(model.label) ?? 0) + 1);
  return models.map((model) =>
    labels.get(model.label) === 1
      ? model
      : { ...model, label: `${model.label} (${model.id})` },
  );
}

export async function fetchApiModelCatalog(
  provider: ApiProvider,
  transport: typeof fetch,
  updatedAt: number,
): Promise<ApiModelCatalog[ApiProvider]> {
  const url = `https://models.dev/experimental/v2.0/providers/${provider}.json`;
  const response = await transport(url, {
    headers: { Accept: "application/json" },
    signal: AbortSignal.timeout(6000),
    redirect: "error",
  });
  const maxBytes = 2_000_000;
  if (!response.ok || Number(response.headers.get("content-length")) > maxBytes)
    return;
  const body = await response.text();
  if (body.length > maxBytes) return;
  const models = parseApiModelCatalog(provider, JSON.parse(body));
  if (models.length) return { updatedAt, models };
}
