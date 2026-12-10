import { load } from "cheerio";

export type RecordData = Record<string, unknown>;
export const record = (value: unknown): RecordData =>
  value && typeof value === "object" && !Array.isArray(value)
    ? (value as RecordData)
    : {};
export const items = (value: unknown): unknown[] =>
  Array.isArray(value) ? value : [];
export const records = (value: unknown) => items(value).map(record);
export const string = (value: unknown) =>
  typeof value === "string"
    ? value.trim()
    : typeof value === "number"
      ? String(value)
      : "";
export const strings = (value: unknown) =>
  items(value).map(string).filter(Boolean);
export const german = (value: unknown) =>
  /^(?:DE|DEU|Germany|Deutschland|iso-country-DEU)$/i.test(string(value));
export const regions = (value: unknown) =>
  string(value)
    .split(/[;|]/)
    .map((part) => part.trim())
    .filter(Boolean);
export const sections = (...values: unknown[]) =>
  values.map(string).filter(Boolean).join("\n\n");

export function address(base: string, params: Record<string, string | number>) {
  const url = new URL(base);
  for (const [key, value] of Object.entries(params))
    url.searchParams.set(key, String(value));
  return url.href;
}

export function jsonPost(value: unknown, headers: Record<string, string> = {}) {
  return {
    method: "POST",
    headers: {
      Accept: "application/json",
      "Content-Type": "application/json",
      ...headers,
    },
    body: JSON.stringify(value),
  };
}

export function parseJson(text: string) {
  return JSON.parse(text) as unknown;
}

export function published(value: unknown): string | null {
  const raw = string(value);
  const local = /^(\d{1,2})\.(\d{1,2})\.(\d{4})$/.exec(raw);
  const numeric = /^\d{10}(?:\d{3})?$/.test(raw);
  const time = numeric
    ? Number(raw) * (raw.length === 10 ? 1000 : 1)
    : Date.parse(
        local
          ? `${local[3]}-${local[2].padStart(2, "0")}-${local[1].padStart(2, "0")}`
          : raw,
      );
  return Number.isFinite(time) ? new Date(time).toISOString() : null;
}

export function jsonObjectAt(value: string, start: number) {
  if (value[start] !== "{") return {};
  let depth = 0;
  let quoted = false;
  for (let index = start; index < value.length; index++) {
    const character = value[index];
    if (quoted && character === "\\") index++;
    else if (character === '"') quoted = !quoted;
    else if (!quoted && character === "{") depth++;
    else if (!quoted && character === "}" && --depth === 0)
      return record(parseJson(value.slice(start, index + 1)));
  }
  return {};
}

export function jobPosting(html: string): RecordData {
  const $ = load(html);
  for (const node of $('script[type="application/ld+json"]').toArray()) {
    try {
      const data = parseJson($(node).text());
      const entries = Array.isArray(data)
        ? records(data)
        : [record(data), ...records(record(data)["@graph"])];
      const job = entries.find((entry) =>
        [entry["@type"], ...items(entry["@type"])].includes("JobPosting"),
      );
      if (job) return job;
    } catch {
      /* Other structured data can contain invalid JSON. */
    }
  }
  return {};
}

export interface EmployerJob {
  id: string;
  url: string;
  title: string;
  company?: string;
  places?: string[];
  description?: string;
  postedAt?: string | null;
  validThrough?: string | null;
  employment?: string[];
  workMode?: string;
  inGermany?: boolean;
  detail?: string;
  version?: string;
}

type EmployerPage = { jobs: EmployerJob[]; more: boolean };
export interface EmployerReader {
  text(url: string, init?: RequestInit): Promise<string>;
  json(url: string, init?: RequestInit): Promise<RecordData>;
  searchStart: number;
}
export interface EmployerFeed {
  pages: number;
  dateOrdered?: boolean;
  includeOlder?: boolean;
  list(reader: EmployerReader, page: number): Promise<EmployerPage>;
  detail?(
    reader: EmployerReader,
    job: EmployerJob,
  ): Promise<Partial<EmployerJob>>;
}

export function result(
  value: unknown,
  convert: (row: RecordData) => EmployerJob | null,
  more: boolean,
): EmployerPage {
  if (!Array.isArray(value))
    throw new Error("The source returned an unrecognized job listing.");
  return {
    jobs: value
      .map((row) => convert(record(row)))
      .filter((job): job is EmployerJob => Boolean(job?.id && job.title)),
    more: value.length > 0 && more,
  };
}
