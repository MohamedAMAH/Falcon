import { load } from "cheerio";
import { lookup } from "node:dns/promises";
import { isIP } from "node:net";
import { setTimeout as delay } from "node:timers/promises";
import type {
  ApplicationQuestion,
  DocumentRecord,
  Posting,
  Preferences,
  SourceConfig,
  SourceResult,
} from "../shared/types.js";
import { documentKindFor } from "../shared/documents.js";
import { canonicalRoute } from "./store.js";

const board = "https://www.arbeitnow.com/api/job-board-api";
const agency = "https://rest.arbeitsagentur.de/jobboerse/jobsuche-service";
const agencyHeaders = { "X-API-Key": "jobboerse-jobsuche" };
export const actorIds = {
  linkedin: "harvestapi~linkedin-job-search",
  indeed: "misceres~indeed-scraper",
  stepstone: "blackfalcondata~stepstone-de-scraper",
};
const text = (value: unknown) =>
  typeof value === "string" ? value.trim() : "";
type Json = Record<string, unknown>;
const object = (value: unknown): Json =>
  value && typeof value === "object" ? (value as Json) : {};
const list = (value: unknown) => (Array.isArray(value) ? value : []);
const first = (...values: unknown[]) => values.map(text).find(Boolean) ?? "";
const iso = (value: unknown) => {
  const parsed =
    typeof value === "number" ? value * 1000 : Date.parse(text(value));
  return Number.isFinite(parsed) ? new Date(parsed).toISOString() : null;
};

export function plain(value: string) {
  const $ = load(
    value.replace(/<\/?(?:p|div|ul|ol|li|br|h[1-6]|section)\b[^>]*>/gi, "\n"),
  );
  $("script,style,noscript").remove();
  return $.root()
    .text()
    .replace(/[\t\f\r ]+/g, " ")
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean)
    .join("\n");
}

function opportunity(title: string): Posting["opportunity"] {
  for (const [pattern, kind] of [
    [/werkstudent|working student|student assistant/i, "Werkstudent"],
    [/praktik|internship|\bintern\b/i, "Praktikum"],
    [/abschlussarbeit|bachelorarbeit|masterarbeit|thesis/i, "Abschlussarbeit"],
    [/ausbildung|apprentice/i, "Ausbildung"],
    [/teilzeit|part[ -]time/i, "Teilzeit"],
    [/vollzeit|full[ -]time/i, "Vollzeit"],
  ] as const)
    if (pattern.test(title)) return kind;
  return null;
}

function url(value: unknown) {
  try {
    return canonicalRoute(text(value));
  } catch {
    return null;
  }
}

function posting(
  source: string,
  id: string,
  page: string,
  input: Partial<Posting>,
): Posting | null {
  const canonical = url(page);
  if (!canonical || !id || !input.title) return null;
  return {
    route: null,
    company: "",
    places: [],
    mode: null,
    opportunity: null,
    hours: null,
    postedAt: null,
    description: "",
    sourceText: "",
    complete: false,
    validThrough: null,
    ...input,
    source,
    externalId: id,
    url: canonical,
    title: input.title,
  };
}

function parseArbeitnow(raw: unknown) {
  const item = object(raw);
  const sourceText = text(item.description);
  const description = plain(sourceText);
  return posting("arbeitnow", text(item.slug), text(item.url), {
    title: text(item.title),
    company: text(item.company_name),
    places: text(item.location)
      .split(/[,/]/)
      .map((value) => value.trim())
      .filter(Boolean),
    description,
    sourceText,
    complete: Boolean(description),
    postedAt: iso(item.created_at),
    mode: item.remote === true ? "remote" : null,
    opportunity: opportunity([item.title, ...list(item.job_types)].join(" ")),
  });
}

function parseAgency(raw: unknown) {
  const item = object(raw);
  const id = text(item.referenznummer);
  const places = list(item.stellenlokationen)
    .map((location) => object(object(location).adresse))
    .filter((address) => !address.land || address.land === "DEUTSCHLAND")
    .map((address) => text(address.ort))
    .filter(Boolean);
  const address = object(item.arbeitsort);
  if (!places.length && text(address.ort)) places.push(text(address.ort));
  const route = url(item.externeURL);
  return posting(
    "ba",
    id,
    route ??
      `https://www.arbeitsagentur.de/jobsuche/jobdetail/${encodeURIComponent(id)}`,
    {
      title: first(item.stellenangebotsTitel, item.titel, item.beruf),
      company: first(item.firma, item.arbeitgeber),
      places,
      postedAt: iso(
        first(
          item.datumErsteVeroeffentlichung,
          item.aktuelleVeroeffentlichungsdatum,
        ),
      ),
      route,
      mode: item.homeofficemoeglich === true ? "hybrid" : null,
      opportunity:
        opportunity(
          [item.stellenangebotsTitel, item.titel, item.beruf].join(" "),
        ) ??
        (item.arbeitszeitVollzeit === true
          ? "Vollzeit"
          : Object.keys(item).some(
                (key) =>
                  key.startsWith("arbeitszeitTeilzeit") && item[key] === true,
              )
            ? "Teilzeit"
            : null),
    },
  );
}

export function parseApify(source: string, raw: unknown) {
  const item = object(raw);
  const id =
    first(item.jobId, item.harmonisedId, item.id, item.jobKey, item.job_id) ||
    String(item.id ?? "");
  const page = first(
    item.canonicalUrl,
    item.portalUrl,
    item.sourceUrl,
    item.jobUrl,
    item.link,
    item.url,
  );
  const sourceText = first(
    item.descriptionHtml,
    item.descriptionText,
    item.description,
    item.jobDescription,
  );
  const description = plain(sourceText);
  return posting(source, id || page, page, {
    route: url(
      first(item.applyUrl, item.applicationUrl, item.externalApplyUrl),
    ),
    title: first(item.title, item.jobTitle, item.positionName),
    company: first(item.companyName, item.company, object(item.company).name),
    places: first(item.location, item.jobLocation, object(item.location).city)
      .split(/[,/]/)
      .map((value) => value.trim())
      .filter(Boolean),
    mode:
      item.remote === true ||
      /remote/i.test(first(item.workplaceType, item.workFromHome))
        ? "remote"
        : /hybrid/i.test(text(item.workplaceType))
          ? "hybrid"
          : null,
    description,
    sourceText,
    complete: Boolean(description),
    postedAt: iso(
      first(item.datePosted, item.postedAt, item.publishedAt, item.postedDate),
    ),
    opportunity: opportunity(
      [item.title, item.contractType, item.workType, item.employmentType].join(
        " ",
      ),
    ),
  });
}

function isLocal(address: string): boolean {
  if (address.includes(":")) return !/^[23][a-f\d]{3}:/i.test(address);
  const [a, b] = address.split(".").map(Number);
  return (
    a === 0 ||
    a === 10 ||
    a === 127 ||
    a >= 224 ||
    (a === 169 && b === 254) ||
    (a === 172 && b >= 16 && b <= 31) ||
    (a === 192 && [0, 168].includes(b)) ||
    (a === 100 && b >= 64 && b <= 127) ||
    (a === 198 && [18, 19].includes(b))
  );
}

export async function publicAddress(raw: string) {
  const address = new URL(canonicalRoute(raw));
  const hostname = address.hostname.replace(/^\[|\]$/g, "");
  if (
    !hostname.includes(".") ||
    hostname.endsWith(".localhost") ||
    hostname.endsWith(".local") ||
    isIP(hostname)
  )
    throw new Error("A public DNS hostname is required.");
  const addresses = await lookup(hostname, { all: true });
  if (!addresses.length || addresses.some((record) => isLocal(record.address)))
    throw new Error("The posting points to a private network.");
  return address.href;
}

export type Transport = typeof fetch;
export async function publicGet(raw: string, transport: Transport = fetch) {
  let next = raw;
  for (let redirects = 0; redirects < 8; redirects++) {
    const href =
      transport === fetch ? await publicAddress(next) : canonicalRoute(next);
    const response = await transport(href, {
      redirect: "manual",
      signal: AbortSignal.timeout(20_000),
    });
    const location = response.headers.get("location");
    if (![301, 302, 303, 307, 308].includes(response.status) || !location)
      return { response, href };
    await response.body?.cancel();
    next = new URL(location, href).href;
  }
  throw new Error("The posting has too many redirects.");
}

type Captured = {
  description: string;
  route: string | null;
  entry: string | null;
  validThrough: string | null;
  closed: boolean;
  questions: ApplicationQuestion[];
  attachments: {
    name: string;
    kind: DocumentRecord["kind"];
    required: boolean;
  }[];
};
export function inspectHtml(html: string, href: string): Captured {
  const $ = load(html);
  const nodes: Json[] = [];
  const visit = (value: unknown) => {
    if (Array.isArray(value)) return value.forEach(visit);
    const item = object(value);
    if (
      item["@type"] === "JobPosting" ||
      list(item["@type"]).includes("JobPosting")
    )
      nodes.push(item);
    if (item["@graph"]) visit(item["@graph"]);
  };
  $('script[type="application/ld+json"]').each((_, node) => {
    try {
      visit(JSON.parse($(node).text()));
    } catch {
      /* Invalid publisher metadata. */
    }
  });
  const item = nodes[0] ?? {};
  const validThrough = iso(item.validThrough);
  const description = text(item.description);
  let route: string | null = null;
  let entry: string | null = null;
  $("a[href]").each((_, node) => {
    const label = $(node).text().trim();
    const target = $(node).attr("href");
    if (!target || target.startsWith("#")) return;
    try {
      const candidate = url(new URL(target, href).href);
      if (!candidate) return;
      if (
        !entry &&
        /^(?:apply(?: now| for (?:this|the) (?:job|position))?|jetzt bewerben|bewerben|online bewerben|zur bewerbung)\b/i.test(
          label,
        )
      )
        entry = candidate;
      if (
        !route &&
        /original(?: posting| job)|view job|company website|zum stellenangebot|zur stellenanzeige|arbeitgeber/i.test(
          label,
        ) &&
        new URL(candidate).hostname !== new URL(href).hostname
      )
        route = candidate;
    } catch {
      /* Invalid external href. */
    }
  });
  if (entry && new URL(entry).hostname !== new URL(href).hostname)
    route ??= entry;
  const closedText = $("h1,h2,[role=alert]").text();
  const questions: ApplicationQuestion[] = [];
  const forms = $("form").filter((_, form) =>
    /apply|application|bewerbung/i.test(
      ($(form).attr("action") ?? "") + " " + $(form).text(),
    ),
  );
  const attachments: Captured["attachments"] = [];
  forms.find('input[type="file"]').each((_, node) => {
    const field = $(node);
    const id = field.attr("id");
    const label =
      (id
        ? $("label")
            .filter((_, item) => $(item).attr("for") === id)
            .first()
            .text()
        : "") ||
      field.attr("aria-label") ||
      field.parents("label").first().text() ||
      field.attr("name") ||
      "";
    if (
      !label.trim() ||
      /resume|résumé|lebenslauf|\bcv\b|cover letter|anschreiben/i.test(label)
    )
      return;
    attachments.push({
      name: label.trim().replace(/\s+/g, " "),
      kind: documentKindFor(label),
      required:
        field.attr("required") !== undefined ||
        field.attr("aria-required") === "true",
    });
  });
  forms
    .find("input[required],textarea[required],select[required]")
    .each((_, node) => {
      const field = $(node);
      const key = field.attr("name") ?? field.attr("id") ?? "";
      const type = field.attr("type");
      if (
        !key ||
        [
          "hidden",
          "password",
          "file",
          "submit",
          "checkbox",
          "email",
          "tel",
        ].includes(type ?? "")
      )
        return;
      const id = field.attr("id");
      const label =
        (id
          ? $("label")
              .filter((_, item) => $(item).attr("for") === id)
              .first()
              .text()
          : "") ||
        field.attr("aria-label") ||
        field.parents("label").first().text() ||
        key;
      if (
        /\b(?:name|vorname|nachname|linkedin|github|portfolio|website|address|anschrift|firstname|lastname|fullname)\b/i.test(
          label,
        ) ||
        !label.trim() ||
        questions.some((question) => question.key === key)
      )
        return;
      questions.push({ key, label: label.trim().replace(/\s+/g, " ") });
    });
  return {
    description,
    route,
    entry,
    validThrough,
    questions,
    attachments,
    closed:
      Boolean(validThrough && Date.parse(validThrough) < Date.now()) ||
      /position has been filled|job is no longer available|stelle (?:ist )?nicht mehr verfügbar|stellenangebot (?:ist )?abgelaufen/i.test(
        closedText,
      ),
  };
}

async function hydrate(
  post: Posting,
  transport: Transport,
): Promise<Posting | null> {
  let result = post;
  if (post.source === "ba") {
    try {
      const encoded = encodeURIComponent(
        Buffer.from(post.externalId).toString("base64"),
      );
      const response = await transport(
        `${agency}/pc/v4/jobdetails/${encoded}`,
        { headers: agencyHeaders, signal: AbortSignal.timeout(20_000) },
      );
      if (response.ok) {
        const detail = object(await response.json());
        const sourceText = text(detail.stellenangebotsBeschreibung);
        if (sourceText)
          result = {
            ...post,
            sourceText,
            description: plain(sourceText),
            complete: true,
            route: url(detail.externeURL) ?? post.route,
          };
      }
    } catch {
      /* The visible job is retained when details are unavailable. */
    }
  }
  if (result.complete && result.route) return result;
  if (result.complete && result.source === "arbeitnow") return result;
  try {
    const { response, href } = await publicGet(
      result.route ?? result.url,
      transport,
    );
    if ([404, 410].includes(response.status) && result.route) return null;
    if (response.ok) {
      const detail = inspectHtml(await response.text(), href);
      if (detail.closed) return null;
      const external =
        detail.route ?? (href !== result.url ? href : result.route);
      let best = detail;
      if (!detail.description && external && external !== href) {
        const employer = await publicGet(external, transport);
        if (employer.response.ok)
          best = inspectHtml(await employer.response.text(), employer.href);
        if (best.closed || [404, 410].includes(employer.response.status))
          return null;
      }
      if (best.description)
        result = {
          ...result,
          description: plain(best.description),
          sourceText: best.description,
          complete: true,
        };
      result = {
        ...result,
        route: external,
        validThrough: best.validThrough ?? result.validThrough,
      };
    }
  } catch {
    /* Incomplete postings remain visible. */
  }
  return result;
}

export async function recheckPosting(
  post: Posting,
  transport: Transport = fetch,
) {
  if (post.validThrough && Date.parse(post.validThrough) < Date.now())
    throw new Error("The employer's application deadline has passed.");
  const { response, href } = await publicGet(post.route ?? post.url, transport);
  if ([404, 410].includes(response.status))
    throw new Error("The posting is no longer available.");
  if (!response.ok)
    throw new Error(
      `The public posting could not be verified (HTTP ${response.status}).`,
    );
  const detail = inspectHtml(await response.text(), href);
  if (detail.closed)
    throw new Error("The employer marked this posting closed.");
  return { href, ...detail };
}

export async function collectSource(
  source: SourceConfig,
  criteria: Preferences,
  onJob: (job: Posting) => void,
  onProgress: (result: SourceResult) => void,
  options: {
    fetch?: Transport;
    apify?: string | null;
    allowPaid?: boolean;
  } = {},
) {
  const transport = options.fetch ?? fetch;
  const result: SourceResult = {
    source: source.id,
    state: "running",
    count: 0,
    pages: 0,
    message: "",
  };
  const seen = new Set<string>();
  const emit = () => onProgress({ ...result });
  async function save(job: Posting | null, hydratePosting = true) {
    if (!job || seen.has(job.externalId)) return;
    seen.add(job.externalId);
    const full = hydratePosting ? await hydrate(job, transport) : job;
    if (!full) return;
    onJob(full);
    result.count++;
  }
  async function get(href: string, init?: RequestInit) {
    const retryable = !source.paid && transport === fetch;
    const attempts = retryable ? 3 : 1;
    for (let attempt = 1; attempt <= attempts; attempt++) {
      let response: Response;
      try {
        response = await transport(href, {
          ...init,
          redirect: "error",
          signal: AbortSignal.timeout(90_000),
        });
      } catch (error) {
        if (attempt === attempts) throw error;
        await delay(attempt * 1200);
        continue;
      }
      if (response.ok) return response.json() as Promise<unknown>;
      if (response.status === 429 && attempt < attempts) {
        const retryAfter = response.headers.get("Retry-After");
        const seconds = !retryAfter
          ? 30
          : Number.isFinite(Number(retryAfter))
            ? Number(retryAfter)
            : (Date.parse(retryAfter) - Date.now()) / 1000;
        result.message =
          "The source requested a pause. Waiting before retrying.";
        emit();
        await response.body?.cancel();
        await delay(
          Math.min(90, Math.max(1, Number.isFinite(seconds) ? seconds : 30)) *
            1000,
        );
        result.message = "";
        continue;
      }
      if (response.status === 429)
        throw new Error(
          "The source rate-limited the search after retries (HTTP 429). Collected postings are preserved.",
        );
      throw new Error(`Source returned HTTP ${response.status}.`);
    }
    throw new Error("The source could not be reached or read.");
  }
  function capped(message: string) {
    result.state = "capped";
    result.message = message;
  }
  emit();
  try {
    if (source.id === "arbeitnow") {
      let next = board;
      const visited = new Set<string>();
      while (next) {
        if (visited.has(next)) {
          capped("The source repeated a page.");
          break;
        }
        visited.add(next);
        const page = object(await get(next));
        if (!Array.isArray(page.data))
          throw new Error("The source returned an unexpected page format.");
        for (const item of page.data) await save(parseArbeitnow(item));
        result.pages++;
        emit();
        const link = text(object(page.links).next);
        if (!link) break;
        const candidate = new URL(link, next);
        if (
          candidate.origin !== new URL(board).origin ||
          candidate.pathname !== new URL(board).pathname
        )
          throw new Error("The source returned an invalid pagination link.");
        next = candidate.href;
        if (transport === fetch) await delay(1050);
      }
    } else if (source.id === "ba") {
      const terms = criteria.occupations.length ? criteria.occupations : [""];
      const regions = criteria.places
        .filter((place) => place.name !== "Deutschland")
        .map((place) => place.name);
      for (const term of terms)
        for (const place of regions.length ? regions : [""]) {
          const size = 100;
          const pages = new Set<string>();
          for (let page = 1; ; page++) {
            const params = new URLSearchParams({
              size: String(size),
              page: String(page),
            });
            if (term) params.set("was", term);
            else params.set("berufsfeld", "Informatik");
            if (place) params.set("wo", place);
            const data = object(
              await get(`${agency}/pc/v6/jobs?${params}`, {
                headers: agencyHeaders,
              }),
            );
            if (!Array.isArray(data.ergebnisliste) && data.maxErgebnisse !== 0)
              throw new Error("The source returned an unexpected page format.");
            const items = list(data.ergebnisliste);
            const signature = items
              .map((item) => text(object(item).referenznummer))
              .join("|");
            if (items.length && pages.has(signature)) {
              capped("The source repeated a page.");
              break;
            }
            pages.add(signature);
            for (const item of items) await save(parseAgency(item));
            result.pages++;
            emit();
            const total = Number(data.maxErgebnisse);
            if (
              !items.length ||
              items.length < size ||
              (total > 0 && page * size >= total)
            ) {
              if (total > (page - 1) * size + items.length || total >= 10_000)
                capped(
                  "The agency reports a result cap or returned fewer rows than advertised.",
                );
              break;
            }
          }
        }
    } else if (Object.hasOwn(actorIds, source.id)) {
      if (!options.allowPaid || !options.apify || source.budget < 1) {
        result.state = "budget";
        result.message =
          "No paid calls. Enable the source with a credential and a positive result budget.";
      } else {
        const actor = actorIds[source.id as keyof typeof actorIds];
        const query = criteria.occupations.join(" ") || "Softwareentwickler";
        const location = criteria.places[0]?.name || "Germany";
        const body =
          source.id === "linkedin"
            ? {
                searchQueries: [query],
                locations: [location],
                maxItems: source.budget,
              }
            : source.id === "indeed"
              ? {
                  position: query,
                  location,
                  country: "DE",
                  maxItems: source.budget,
                }
              : {
                  query,
                  location,
                  country: "de",
                  maxResults: source.budget,
                  includeDetails: true,
                };
        const params = new URLSearchParams({ maxItems: String(source.budget) });
        const data = await get(
          `https://api.apify.com/v2/acts/${actor}/run-sync-get-dataset-items?${params}`,
          {
            method: "POST",
            headers: {
              Authorization: `Bearer ${options.apify}`,
              "Content-Type": "application/json",
            },
            body: JSON.stringify(body),
          },
        );
        if (!Array.isArray(data))
          throw new Error("The paid source returned an unexpected dataset.");
        for (const item of data.slice(0, source.budget))
          await save(parseApify(source.id, item), false);
        result.pages++;
        if (data.length >= source.budget) {
          result.state = "budget";
          result.message = "The result budget was reached.";
        }
      }
    } else throw new Error("No adapter is available for this source.");
    if (result.state === "running") result.state = "complete";
  } catch (error) {
    result.state = "failed";
    result.message =
      error instanceof Error &&
      /^Source returned HTTP|^The source |^The paid source |^No adapter/.test(
        error.message,
      )
        ? error.message
        : "The source could not be reached or read.";
  }
  emit();
  return result;
}
