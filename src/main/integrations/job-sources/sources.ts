import { load } from "cheerio";
import { lookup } from "node:dns/promises";
import { isIP } from "node:net";
import { setTimeout as delay } from "node:timers/promises";
import type {
  ApplicationQuestion,
  DocumentRecord,
  Posting,
  PostingLocation,
  Preferences,
  SourceConfig,
  SourceResult,
} from "../../../shared/types.js";
import { documentKindFor } from "../../../shared/documents.js";
import {
  occupationSearchTerms,
  primaryFieldSearchTerms,
} from "../../../shared/occupations.js";
import {
  classifyOpportunities,
  opportunitySearchTerms,
  primaryOpportunity,
  type Opportunity,
} from "../../../shared/opportunities.js";
import { isGermanCity } from "../../../shared/places.js";
import { isEmployer } from "../../../shared/employers.js";
import { dayMs, discoveryCutoff, pastDeadline, publishedBefore } from "../../../shared/posting-freshness.js";
import { checkEmployer, collectEmployer } from "./employer-collect.js";
import { readCareerBoard } from "./career-boards.js";
import {
  agencyLocationKey,
  agencyLocations,
  agencyQueries,
  type AgencyLocation,
} from "./agency.js";
import { canonicalRoute } from "../../storage/store.js";
import {
  continueStellenwerk,
  readStellenwerkPage,
  StellenwerkPageError,
  stellenwerkDirectory,
  stellenwerkPage,
  stellenwerkPortals,
  stellenwerkRefreshInterval,
  stellenwerkWork,
  type StellenwerkProgress,
} from "./stellenwerk.js";
import {
  isGermanCountry,
  readXingDetails,
  readXingSearch,
  xingHeaders,
  xingLocations,
  xingMatchesPlaces,
  xingSearchPlan,
  xingSearchUrl,
  xingWorkMode,
  type XingQuery,
  type XingSearchPosition,
} from "./xing.js";

const board = "https://www.arbeitnow.com/api/job-board-api";
const agency = "https://rest.arbeitsagentur.de/jobboerse/jobsuche-service";
const agencyHeaders = { "X-API-Key": "jobboerse-jobsuche" };
class SourceHttpError extends Error {
  constructor(readonly status: number) {
    super(`Source returned HTTP ${status}.`);
  }
}
const missingPage = Symbol("missing page");
export const actorIds = {
  linkedin: "curious_coder~linkedin-jobs-scraper",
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
function paidActor(source: SourceConfig) {
  const override = source.actorId;
  return override && /^[\w-]+(?:~[\w-]+)?$/.test(override)
    ? override : actorIds[source.id as keyof typeof actorIds];
}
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

function opportunityFields(...metadata: unknown[]) {
  const labels = metadata.flatMap((value) =>
    Array.isArray(value) ? value.map(text) : text(value),
  );
  const opportunityTypes = classifyOpportunities(...labels);
  return {
    opportunity: primaryOpportunity(opportunityTypes),
    opportunityTypes,
  };
}

function withOpportunityTypes(post: Posting, more: readonly Opportunity[]) {
  if (!more.length) return post;
  const opportunityTypes = [
    ...new Set([
      ...(post.opportunityTypes ??
        (post.opportunity ? [post.opportunity] : [])),
      ...more,
    ]),
  ];
  return {
    ...post,
    opportunityTypes,
    opportunity: primaryOpportunity(opportunityTypes),
  };
}

function jobSearchTerms(
  occupations: string[],
  typeTerms: string[],
  fallback: string,
) {
  const primary = occupations.length
    ? primaryFieldSearchTerms(occupations)
    : [fallback];
  const expanded = occupationSearchTerms(occupations);
  return [
    ...new Set([
      ...primary,
      ...expanded,
      ...primary.flatMap((occupation) =>
        typeTerms.map((type) => [occupation, type].filter(Boolean).join(" ")),
      ),
    ]),
  ];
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
  const place = text(item.location).split(",")[0].trim();
  const homeOffice = /^(?:home[ -]?office|remote|work from home)$/i.test(place);
  return posting("arbeitnow", text(item.slug), text(item.url), {
    title: text(item.title),
    company: text(item.company_name),
    places: place && !homeOffice && !/^\d+$/.test(place) ? [place] : [],
    description,
    sourceText,
    complete: Boolean(description),
    postedAt: iso(item.created_at),
    mode: item.remote === true || homeOffice ? "remote" : null,
    ...opportunityFields(item.title, item.job_types),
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
      sourceUpdatedAt: text(item.aenderungsdatum) || undefined,
      route,
      mode:
        item.homeofficeprozent === 100
          ? "remote"
          : item.homeofficemoeglich === true
            ? "hybrid"
            : null,
      ...opportunityFields(
        item.stellenangebotsTitel,
        item.titel,
        item.beruf,
        item.anstellungsart,
        item.befristung,
        item.arbeitszeitVollzeit === true ? "Vollzeit" : "",
        Object.keys(item).some(
          (key) => key.startsWith("arbeitszeitTeilzeit") && item[key] === true,
        )
          ? "Teilzeit"
          : "",
      ),
    },
  );
}

function parseXing(item: Json) {
  const page = url(item.url);
  const id = /^\d+/.exec(text(item.id))?.[0];
  if (!page || new URL(page).hostname !== "www.xing.com" || !id) return null;
  const company = object(item.companyInfo);
  const refreshedAt = iso(item.refreshedAt);
  return posting("xing", id, page, {
    title: text(item.title),
    company: first(company.companyNameOverride, company.name),
    route: url(object(item.application).applyUrl),
    mode: xingWorkMode(item.remoteOptions),
    postedAt: refreshedAt,
    sourceUpdatedAt: refreshedAt ?? undefined,
    validThrough: iso(item.activeUntil),
    ...opportunityFields(
      item.title,
      object(item.employmentType).localizationValue,
    ),
  });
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
  const workplace = first(
    item.workplaceType,
    list(item.workplaceTypes).map(text).filter(Boolean).join(" "),
  );
  return posting(source, id || page, page, {
    route:
      url(item.applyUrl) ??
      url(item.applicationUrl) ??
      url(item.externalApplyUrl) ??
      url(item.externalApplyLink),
    title: first(item.title, item.jobTitle, item.positionName),
    company: first(item.companyName, item.company, object(item.company).name),
    places: first(item.location, item.jobLocation, object(item.location).city)
      .split(/[,/]/)
      .map((value) => value.trim())
      .filter(Boolean),
    mode:
      item.remote === true ||
      /remote/i.test(first(workplace, item.workFromHome))
        ? "remote"
        : /hybrid/i.test(workplace)
          ? "hybrid"
          : null,
    description,
    sourceText,
    complete: Boolean(description),
    postedAt:
      iso(item.postingDateParsed) ??
      iso(
        first(
          item.datePosted,
          item.postedAt,
          item.publishedAt,
          item.postedDate,
        ),
      ) ??
      iso(
        typeof item.postedAtTimestamp === "number"
          ? item.postedAtTimestamp / 1000
          : item.postedAtTimestamp,
      ),
    ...opportunityFields(
      item.title,
      item.jobTitle,
      item.positionName,
      item.contractType,
      item.workType,
      item.employmentType,
      item.jobTypes,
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
const sourceTimeout = (milliseconds: number, signal?: AbortSignal) =>
  signal ? AbortSignal.any([signal, AbortSignal.timeout(milliseconds)]) : AbortSignal.timeout(milliseconds);

export async function publicGet(
  raw: string,
  transport: Transport = fetch,
  headers?: HeadersInit,
  preserveUrl = false,
  signal?: AbortSignal,
) {
  let next = raw;
  for (let redirects = 0; redirects < 8; redirects++) {
    signal?.throwIfAborted();
    const checked =
      transport === fetch ? await publicAddress(next) : canonicalRoute(next);
    const href = preserveUrl ? new URL(next).href : checked;
    const response = await transport(href, {
      headers,
      redirect: "manual",
      signal: sourceTimeout(20_000, signal),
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
  countries: string[];
  remote: boolean;
  opportunityTypes: Opportunity[];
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
  const array = (value: unknown) => (Array.isArray(value) ? value : [value]);
  const countries = [
    ...array(item.jobLocation).map(
      (location) => object(object(location).address).addressCountry,
    ),
    ...array(item.applicantLocationRequirements)
      .filter((location) => object(location)["@type"] === "Country")
      .map((location) => object(location).name),
  ]
    .map((country) => first(country, object(country).name))
    .filter(Boolean);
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
    countries,
    remote: array(item.jobLocationType).includes("TELECOMMUTE"),
    opportunityTypes: opportunityFields(item.employmentType, item.title)
      .opportunityTypes,
    closed:
      Boolean(validThrough && Date.parse(validThrough) < Date.now()) ||
      /position has been filled|job is no longer available|stelle (?:ist )?nicht mehr verfügbar|stellenangebot (?:ist )?abgelaufen/i.test(
        closedText,
      ),
  };
}

function germanXingPosting(
  post: Posting,
  locations: PostingLocation[],
  countries: string[] = [],
): { post: Posting; locations: PostingLocation[] } | null {
  const germanCountry =
    countries.length > 0 && countries.every(isGermanCountry);
  if (countries.length && !countries.some(isGermanCountry)) return null;
  const germanLocations = locations.filter(({ city, country }) =>
    country ? isGermanCountry(country) : germanCountry || isGermanCity(city),
  );
  if (!germanLocations.length && (locations.length || !germanCountry))
    return null;
  return {
    post: {
      ...post,
      places: [
        ...new Set(germanLocations.map(({ city }) => city).filter(Boolean)),
      ],
      sourceLocations: germanLocations,
    },
    locations: germanLocations,
  };
}

function storedXingDetail(post: Posting, previous: Posting | undefined) {
  if (
    !previous?.complete ||
    previous.source !== post.source ||
    previous.externalId !== post.externalId ||
    !previous.sourceLocations ||
    !post.sourceUpdatedAt ||
    post.sourceUpdatedAt !== previous.sourceUpdatedAt ||
    Date.parse(previous.validThrough ?? "") < Date.now()
  )
    return null;
  return { post: previous, locations: previous.sourceLocations };
}

async function hydrateXing(
  post: Posting,
  locations: PostingLocation[],
  transport: Transport,
  signal?: AbortSignal,
) {
  if (transport === fetch) await delay(500, undefined, { signal });
  const page = await publicGet(post.url, transport, xingHeaders, false, signal).catch(
    () => null,
  );
  if (page?.response.status === 429)
    throw new Error(
      "The source rate-limited the XING search (HTTP 429). Collected postings are preserved.",
    );
  if (!page) return germanXingPosting(post, locations);
  const { response, href } = page;
  try {
    if ([404, 410].includes(response.status)) return null;
    if (response.ok) {
      const html = await response.text();
      const detail = inspectHtml(html, href);
      if (detail.closed) return null;
      const listing = readXingDetails(html, post.externalId);
      const sourceText = listing?.description || detail.description;
      const description = plain(sourceText);
      return germanXingPosting(
        withOpportunityTypes(
          {
            ...post,
            route:
              detail.route ?? post.route ?? (href !== post.url ? href : null),
            description,
            sourceText,
            complete: Boolean(description),
            validThrough: detail.validThrough ?? post.validThrough,
            mode: listing?.mode ?? (detail.remote ? "remote" : post.mode),
          },
          detail.opportunityTypes,
        ),
        listing?.locations.length ? listing.locations : locations,
        detail.countries,
      );
    }
  } catch {
    /* Keep the visible listing when a detail page cannot be fetched. */
  }
  return germanXingPosting(post, locations);
}

async function hydrate(
  post: Posting,
  transport: Transport,
  signal?: AbortSignal,
): Promise<Posting | null> {
  let result = post;
  if (post.source === "ba") {
    try {
      const encoded = encodeURIComponent(
        Buffer.from(post.externalId).toString("base64"),
      );
      const response = await transport(
        `${agency}/pc/v4/jobdetails/${encoded}`,
        { headers: agencyHeaders, signal: sourceTimeout(20_000, signal) },
      );
      if (response.ok) {
        const detail = object(await response.json());
        const sourceText = text(detail.stellenangebotsBeschreibung);
        if (sourceText)
          result = withOpportunityTypes(
            {
              ...post,
              sourceText,
              description: plain(sourceText),
              complete: true,
              route: url(detail.externeURL) ?? post.route,
            },
            opportunityFields(
              detail.anstellungsart,
              detail.arbeitszeitmodelle,
              detail.befristung,
            ).opportunityTypes,
          );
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
      undefined,
      false,
      signal,
    );
    if ([404, 410].includes(response.status) && result.route) return null;
    if (response.ok) {
      const detail = inspectHtml(await response.text(), href);
      if (detail.closed) return null;
      const external =
        detail.route ?? (href !== result.url ? href : result.route);
      let best = detail;
      if (!detail.description && external && external !== href) {
        const employer = await publicGet(external, transport, undefined, false, signal);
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
      result = withOpportunityTypes(result, best.opportunityTypes);
    }
  } catch {
    /* Incomplete postings remain visible. */
  }
  return result;
}

export class PostingClosed extends Error {}

export async function recheckPosting(
  post: Posting,
  transport: Transport = fetch,
) {
  if (pastDeadline(post))
    throw new Error("The employer's application deadline has passed.");
  const { response, href } = await publicGet(post.route ?? post.url, transport);
  if ([404, 410].includes(response.status))
    throw new PostingClosed("The posting is no longer available.");
  if (!response.ok)
    throw new Error(
      `The public posting could not be verified (HTTP ${response.status}).`,
    );
  const detail = inspectHtml(await response.text(), href);
  if (detail.closed)
    throw new PostingClosed("The employer marked this posting closed.");
  return { href, ...detail };
}

async function requireSourceResponse(response: Response) {
  if (!response.ok) {
    await response.body?.cancel();
    throw new SourceHttpError(response.status);
  }
  return response;
}

function unexpectedSourcePage(): never {
  throw new Error("The source returned an unexpected page format.");
}

function arbeitnowPage(payload: unknown) {
  const page = object(payload);
  if (!Array.isArray(page.data)) unexpectedSourcePage();
  return { items: page.data, next: text(object(page.links).next) };
}

function agencyPage(payload: unknown) {
  const data = object(payload);
  if (!Array.isArray(data.ergebnisliste) && data.maxErgebnisse !== 0)
    unexpectedSourcePage();
  return { items: list(data.ergebnisliste), total: Number(data.maxErgebnisse) };
}

function employerRequest(transport: Transport, signal?: AbortSignal) {
  return async (href: string, init?: RequestInit) => {
    let response: Response;
    if (init?.method === "POST") {
      if (transport === fetch) await publicAddress(href);
      else canonicalRoute(href);
      response = await transport(new URL(href).href, {
        ...init,
        redirect: "error",
        signal: sourceTimeout(20_000, signal),
      });
    } else {
      ({ response } = await publicGet(href, transport, init?.headers, true, signal));
    }
    return (await requireSourceResponse(response)).text();
  };
}

/** Read the entry point of the adapter without collecting or hydrating jobs. */
export async function checkSource(
  source: SourceConfig,
  criteria: Preferences,
  transport: Transport = fetch,
  apify?: string | null,
) {
  const signal = AbortSignal.timeout(10_000);
  async function get(href: string, headers?: HeadersInit) {
    signal.throwIfAborted();
    return requireSourceResponse(
      await transport(href, { headers, signal, redirect: "error" }),
    );
  }

  if (source.careerUrl) {
    await readCareerBoard(source.careerUrl, async (href) => (await get(href)).json());
  } else if (source.id === "arbeitnow") {
    arbeitnowPage(await (await get(board)).json());
  } else if (source.id === "ba") {
    const [query] = agencyQueries(criteria.occupations);
    if (!query) throw new Error("Choose a specialty before checking this source.");
    const [scope] = agencyLocations(criteria.places);
    const params = new URLSearchParams({
      size: "1",
      page: "1",
      veroeffentlichtseit: "1",
    });
    if (query) params.set(query[0], query[1]);
    if (scope?.location) params.set("wo", scope.location);
    if (scope?.radius) params.set("umkreis", String(scope.radius));
    agencyPage(await (await get(`${agency}/pc/v6/jobs?${params}`, agencyHeaders)).json());
  } else if (source.id === "xing") {
    const { direct, primary } = xingSearchPlan(
      criteria.occupations,
      criteria.places,
    );
    const query = direct[0] ?? primary[0];
    if (!query) throw new Error("The source has no search for the selected places.");
    const { response } = await publicGet(
      xingSearchUrl(query, 1), transport, xingHeaders, false, signal,
    );
    readXingSearch(await (await requireSourceResponse(response)).text(), 1);
  } else if (source.id === "stellenwerk") {
    const { response } = await publicGet(
      stellenwerkDirectory, transport, undefined, false, signal,
    );
    const portals = stellenwerkPortals(
      await (await requireSourceResponse(response)).text(),
      criteria.places,
    );
    if (!portals.length)
      throw new Error("The source has no job board for the selected places.");
    for (const portal of portals.slice(0, 3)) {
      const response = await transport(
        stellenwerkPage(portal.slug, 0, portal.remoteOnly),
        { signal, redirect: "error" },
      );
      if (response.status === 404) {
        await response.body?.cancel();
        continue;
      }
      readStellenwerkPage(
        await (await requireSourceResponse(response)).json(),
        portal.slug,
        0,
      );
      return;
    }
    throw new Error("The source did not return a listings feed for the places checked.");
  } else if (isEmployer(source.id)) {
    await checkEmployer(source.id, employerRequest(transport, signal));
  } else if (Object.hasOwn(actorIds, source.id)) {
    if (!apify) throw new Error("Connect Apify before checking this source.");
    if (source.budget < 1)
      throw new Error("Set a positive results-per-run limit before checking this source.");
    const actor = paidActor(source);
    const response = await get(`https://api.apify.com/v2/acts/${actor}`, {
      Authorization: `Bearer ${apify}`,
    });
    if (!text(object(object(await response.json()).data).id))
      unexpectedSourcePage();
  } else {
    throw new Error("No adapter is available for this source.");
  }
}

export async function collectSource(
  source: SourceConfig,
  criteria: Preferences,
  onJob: (job: Posting) => void,
  onProgress: (result: SourceResult) => void,
  options: {
    fetch?: Transport;
    signal?: AbortSignal;
    apify?: string | null;
    allowPaid?: boolean;
    searchStartedAt?: string;
    deep?: boolean;
    previousSuccessfulSearchAt?: string;
    previousPosting?: (id: string) => Posting | undefined;
    queryProgress?: { read(): number; write(cursor: number): void };
    reserveCharge?: (cents: number) => boolean;
    agencyCheckpoint?: { read(key: string): string | undefined; write(key: string, value: string): void };
    xingProgress?: {
      read(): XingSearchPosition | undefined;
      write(position: XingSearchPosition): void;
    };
    stellenwerkProgress?: StellenwerkProgress;
  } = {},
) {
  const transport = options.fetch ?? fetch;
  const { signal } = options;
  const wait = (milliseconds: number) => delay(milliseconds, undefined, { signal });
  const typeTerms = opportunitySearchTerms(criteria.opportunities);
  const result: SourceResult = {
    source: source.id,
    state: "running",
    count: 0,
    pages: 0,
    message: "",
  };
  const seen = new Set<string>();
  const started = Date.parse(options.searchStartedAt ?? "");
  const searchStart = Number.isFinite(started) ? started : Date.now();
  const initialCutoff = options.deep ? searchStart - 90 * dayMs : discoveryCutoff(searchStart);
  const since = options.deep ? initialCutoff : discoveryCutoff(searchStart, options.previousSuccessfulSearchAt);
  const cutoff = source.id === "ba" || source.id === "arbeitnow" ? since : initialCutoff;
  const emit = () => onProgress({ ...result });
  function passesFreshness(job: Posting) {
    if (pastDeadline(job, searchStart)) {
      result.skippedExpired = (result.skippedExpired ?? 0) + 1;
      return false;
    }
    if (!isEmployer(job.source) && publishedBefore(job, cutoff)) {
      result.skippedOlder = (result.skippedOlder ?? 0) + 1;
      return false;
    }
    return true;
  }
  async function save(job: Posting | null, hydratePosting = true) {
    signal?.throwIfAborted();
    if (!job || seen.has(job.externalId)) return;
    seen.add(job.externalId);
    if (!passesFreshness(job)) return;
    const full = hydratePosting ? await hydrate(job, transport, signal) : job;
    signal?.throwIfAborted();
    if (!full || (full !== job && !passesFreshness(full))) return;
    onJob(full);
    result.count++;
  }
  async function get(href: string, init?: RequestInit, allowMissing = false) {
    const retryable = !source.paid && transport === fetch;
    const attempts = retryable ? 3 : 1;
    for (let attempt = 1; attempt <= attempts; attempt++) {
      signal?.throwIfAborted();
      let response: Response;
      try {
        response = await transport(href, {
          ...init,
          redirect: "error",
          signal: sourceTimeout(90_000, signal),
        });
      } catch (error) {
        if (signal?.aborted || attempt === attempts) throw error;
        await wait(attempt * 1200);
        continue;
      }
      if (response.ok) return response.json() as Promise<unknown>;
      if (allowMissing && response.status === 404) {
        await response.body?.cancel();
        return missingPage;
      }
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
        await wait(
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
      await response.body?.cancel();
      throw new SourceHttpError(response.status);
    }
    throw new Error("The source could not be reached or read.");
  }
  function capped(message: string) {
    result.state = "capped";
    result.message = message;
  }
  emit();
  try {
    if (source.careerUrl) {
      const feed = await readCareerBoard(source.careerUrl, get);
      result.pages++;
      for (const job of feed.jobs) {
        const description = plain(job.sourceText);
        await save(posting(source.id, job.externalId, job.url, {
          ...job,
          ...opportunityFields(job.title, job.opportunity),
          postedAt: iso(job.postedAt),
          route: url(job.url),
          description,
          complete: Boolean(description),
        }), false);
      }
      if (feed.capped) capped("This careers board reached the listing limit.");
    } else if (source.id === "arbeitnow") {
      let next = board;
      const visited = new Set<string>();
      while (next) {
        if (visited.has(next)) {
          capped("The source repeated a page.");
          break;
        }
        visited.add(next);
        const { items, next: link } = arbeitnowPage(await get(next));
        let allOlder = Boolean(items.length);
        for (const item of items) {
          const published = Date.parse(iso(object(item).created_at) ?? "");
          if (!(published < since)) allOlder = false;
          await save(parseArbeitnow(item));
        }
        result.pages++;
        emit();
        if (!link || allOlder || !items.length) break;
        if (result.pages >= 12) {
          capped(
            "Arbeitnow reached the page limit before covering the search window.",
          );
          break;
        }
        const candidate = new URL(link, next);
        if (
          candidate.origin !== new URL(board).origin ||
          candidate.pathname !== new URL(board).pathname
        )
          throw new Error("The source returned an invalid pagination link.");
        next = candidate.href;
        if (transport === fetch) await wait(1050);
      }
    } else if (source.id === "ba") {
      const queries = agencyQueries(criteria.occupations);
      const locations = agencyLocations(criteria.places);
      if (!locations.length)
        result.message = "BA skips nationwide searches for fully remote jobs.";
      async function searchAgency(
        [parameter, value]: (typeof queries)[number],
        { location, radius }: AgencyLocation,
      ) {
        const size = 100;
        const checkpointKey = JSON.stringify([parameter, value, location, radius]);
        const checkpoint = options.agencyCheckpoint?.read(checkpointKey);
        const windowStart = options.deep || !checkpoint ? since :
          Math.max(since, discoveryCutoff(searchStart, checkpoint));
        const publishedWithin = String(Math.max(1, Math.ceil((searchStart - windowStart) / dayMs)));
        const pages = new Set<string>();
        for (let page = 1; page <= 3; page++) {
          if (result.pages >= 45) return "BA reached this run's page limit.";
          if (result.pages && transport === fetch) await wait(150);
          const params = new URLSearchParams({
            size: String(size),
            page: String(page),
            veroeffentlichtseit: publishedWithin,
            [parameter]: value,
          });
          if (location) params.set("wo", location);
          if (radius) params.set("umkreis", String(radius));
          const { items, total } = agencyPage(
            await get(`${agency}/pc/v6/jobs?${params}`, {
              headers: agencyHeaders,
            }),
          );
          const signature = items
            .map((item) => text(object(item).referenznummer))
            .join("|");
          if (items.length && pages.has(signature))
            return "The source repeated a page.";
          pages.add(signature);
          for (const item of items) {
            const post = parseAgency(item);
            if (!post || seen.has(post.externalId)) continue;
            if (publishedBefore(post, windowStart) && !publishedBefore(post, cutoff))
              continue;
            if (!passesFreshness(post)) {
              seen.add(post.externalId);
              continue;
            }
            const prior = options.previousPosting?.(post.externalId);
            if (
              prior?.complete &&
              post.sourceUpdatedAt &&
              post.sourceUpdatedAt === prior.sourceUpdatedAt
            )
              await save(prior, false);
            else await save(post);
          }
          result.pages++;
          emit();
          if (items.length !== size || (total > 0 && page * size >= total)) {
            if (total > (page - 1) * size + items.length || total >= 10_000) {
              return "The agency reports a result cap or returned fewer rows than advertised.";
            }
            options.agencyCheckpoint?.write(checkpointKey, new Date(searchStart).toISOString());
            return null;
          }
        }
        return "BA reached the page limit for a query and location.";
      }
      let unresolved: string | null = null;
      const startQuery = (options.queryProgress?.read() ?? 0) % (queries.length || 1);
      for (let offset = 0; offset < queries.length && result.pages < 45; offset++) {
        const index = (startQuery + offset) % queries.length;
        const query = queries[index];
        const outcomes = new Map<string, string | null>();
        async function searchOnce(location: AgencyLocation) {
          const key = agencyLocationKey(location);
          const previous = outcomes.get(key);
          if (previous !== undefined) return previous;
          const outcome = await searchAgency(query, location);
          outcomes.set(key, outcome);
          return outcome;
        }
        for (const scope of locations) {
          const issue = await searchOnce(scope);
          if (!issue) continue;
          if (!scope.fallback.length) {
            unresolved ??= issue;
            continue;
          }
          for (const fallback of scope.fallback) {
            const fallbackIssue = await searchOnce(fallback);
            unresolved ??= fallbackIssue;
          }
        }
        options.queryProgress?.write((index + 1) % queries.length);
      }
      if (result.pages >= 45) unresolved ??= "BA reached this run's page limit.";
      if (unresolved) capped(unresolved);
    } else if (source.id === "xing") {
      const plan = xingSearchPlan(criteria.occupations, criteria.places);
      const pageBudget = 30;
      const primaryBudget = pageBudget - 6;
      const directBudget = Math.min(
        plan.directPassSize,
        primaryBudget - Math.min(plan.primaryPassSize, primaryBudget / 2),
      );
      const regionalBudget = Math.min(
        plan.primaryPassSize,
        primaryBudget - directBudget,
      );
      const position = {
        direct: 0,
        primary: 0,
        secondary: 0,
        depth: 0,
        ...options.xingProgress?.read(),
      };
      const details = new Map<
        string,
        Awaited<ReturnType<typeof hydrateXing>>
      >();
      const persist = () => options.xingProgress?.write({ ...position });
      function rotate<T>(items: readonly T[], start: number) {
        const offset = items.length ? start % items.length : 0;
        return [...items.slice(offset), ...items.slice(0, offset)];
      }
      async function searchPage(query: XingQuery, page = 1, signature = "") {
        if (result.pages && transport === fetch) await wait(1500);
        const { response } = await publicGet(
          xingSearchUrl(query, page),
          transport,
          xingHeaders,
          false,
          signal,
        );
        if (!response.ok)
          throw new Error(`Source returned HTTP ${response.status}.`);
        const { rows, more } = readXingSearch(await response.text(), page);
        const current = rows.map((row) => row.id).join("|");
        result.pages++;
        if (current && current === signature) {
          capped("XING repeated a search page.");
          return null;
        }
        for (const row of rows) {
          const post = parseXing(row);
          if (
            !post ||
            seen.has(post.externalId) ||
            (query.remote && post.mode && post.mode !== "remote")
          )
            continue;
          const locations = xingLocations(row);
          if (locations.length && !xingMatchesPlaces(locations, query.places))
            continue;
          if (!passesFreshness(post)) {
            seen.add(post.externalId);
            continue;
          }
          if (!details.has(post.externalId))
            details.set(
              post.externalId,
              storedXingDetail(
                post,
                options.previousPosting?.(post.externalId),
              ) ?? (await hydrateXing(post, locations, transport, signal)),
            );
          const detail = details.get(post.externalId);
          if (
            detail &&
            (!query.remote || detail.post.mode === "remote") &&
            xingMatchesPlaces(detail.locations, query.places)
          )
            await save(detail.post, false);
        }
        emit();
        return more && page < 3
          ? { query, page: page + 1, signature: current }
          : null;
      }
      const deeper: NonNullable<Awaited<ReturnType<typeof searchPage>>>[] = [];
      async function searchPrimary(
        queries: XingQuery[],
        count: number,
        cursor: "direct" | "primary",
      ) {
        for (const query of rotate(queries, position[cursor]).slice(0, count)) {
          const next = await searchPage(query);
          if (next) deeper.push(next);
          position[cursor] = (position[cursor] + 1) % queries.length;
          persist();
        }
      }
      await searchPrimary(plan.direct, directBudget, "direct");
      await searchPrimary(plan.primary, regionalBudget, "primary");
      const alternatives = rotate(plan.secondary, position.secondary);
      async function searchAlternative(query: XingQuery) {
        const next = await searchPage(query);
        if (next) deeper.push(next);
        position.secondary = (position.secondary + 1) % plan.secondary.length;
        persist();
      }
      const spare = pageBudget - result.pages;
      const secondaryBudget = Math.min(
        alternatives.length,
        deeper.length ? Math.ceil(spare / 2) : spare,
      );
      for (const query of alternatives.slice(0, secondaryBudget))
        await searchAlternative(query);
      const pending = rotate(deeper, position.depth);
      for (
        let index = 0;
        index < pending.length && result.pages < pageBudget;
        index++
      ) {
        const { query, page, signature } = pending[index];
        const next = await searchPage(query, page, signature);
        if (next) pending.push(next);
        if (page === 2) {
          position.depth = (position.depth + 1) % deeper.length;
          persist();
        }
      }
      for (const query of alternatives.slice(
        secondaryBudget,
        secondaryBudget + pageBudget - result.pages,
      ))
        await searchAlternative(query);
    } else if (source.id === "stellenwerk") {
      const { response } = await publicGet(stellenwerkDirectory, transport, undefined, false, signal);
      if (!response.ok)
        throw new Error(`Source returned HTTP ${response.status}.`);
      const portals = stellenwerkPortals(
        await response.text(),
        criteria.places,
      );
      const pageBudget = 96;
      const skipped = new Map<string, string>();
      let requested = 0;
      const progress = options.stellenwerkProgress;
      const started = Date.now();
      let pending = portals.flatMap((portal) =>
        stellenwerkWork(portal, progress, started),
      );
      while (pending.length && requested < pageBudget) {
        const available = pageBudget - requested;
        const next = pending.slice(available);
        for (const work of pending.slice(0, available)) {
          const { portal, start, signature } = work;
          if (requested && transport === fetch)
            await wait(work.serviceRetries ? 1000 * work.serviceRetries : 500);
          requested++;
          let page: ReturnType<typeof readStellenwerkPage> | null;
          try {
            const payload = await get(
              stellenwerkPage(portal.slug, start, portal.remoteOnly),
              undefined,
              start === 0,
            );
            page =
              payload === missingPage
                ? null
                : readStellenwerkPage(payload, portal.slug, start);
            skipped.delete(work.key);
          } catch (error) {
            const unavailable =
              error instanceof SourceHttpError && error.status === 503;
            if (
              !unavailable &&
              !(error instanceof StellenwerkPageError) &&
              !(error instanceof SyntaxError)
            )
              throw error;
            const reason = unavailable
              ? "HTTP 503"
              : error instanceof SyntaxError
                ? "Invalid JSON"
                : error.message;
            skipped.set(work.key, `${work.key} at offset ${start} (${reason})`);
            if (unavailable && work.serviceRetries < 2)
              next.push({ ...work, serviceRetries: work.serviceRetries + 1 });
            continue;
          }
          // The directory also links to city guides without a listings feed.
          if (page === null) {
            progress?.write(work.key, {
              unavailableUntil: started + stellenwerkRefreshInterval,
            });
            continue;
          }
          result.pages++;
          if (
            (signature && signature === page.signature) ||
            (!page.signature && page.next !== null)
          ) {
            capped("Stellenwerk returned a repeated or incomplete page.");
            continue;
          }
          for (const job of page.jobs) {
            if (portal.remoteOnly && job.mode !== "remote") continue;
            const sourceText = [job.description, job.qualifications]
              .filter(Boolean)
              .join("\n");
            const description = plain(sourceText);
            const advertisedPlace = description
              .match(
                /^(?:[-•][ \t]*)?(?:Standort|Arbeitsort|Dienstort|Work location|Job location)[ \t]*:\s*([^\n]+)/imu,
              )?.[1]
              ?.trim();
            const deadlines = [iso(job.listingEnds), iso(job.deadline)]
              .filter((date): date is string => date !== null)
              .sort();
            await save(
              posting("stellenwerk", job.id, job.page, {
                title: job.title,
                company: job.company,
                places: job.places.length
                  ? job.places
                  : advertisedPlace
                    ? [advertisedPlace]
                    : portal.cities,
                mode: job.mode,
                ...opportunityFields(job.title, job.employment),
                description,
                sourceText,
                complete: Boolean(description),
                postedAt: iso(job.postedAt),
                validThrough: deadlines[0] ?? null,
              }),
              false,
            );
          }
          const continuation = continueStellenwerk(
            work,
            page,
            progress,
            searchStart,
          );
          if (continuation) next.push(continuation);
          emit();
        }
        pending = next.sort((a, b) => Number(a.backfill) - Number(b.backfill));
      }
      if (!result.pages)
        result.message =
          "Stellenwerk has no job board for the selected places.";
      if (pending.length && result.state === "running") {
        if (progress && pending.some(({ backfill }) => backfill)) {
          result.state = "catching-up";
          result.message = "Still reading older listings";
        } else capped("Stellenwerk reached this run’s page limit.");
      }
      if (skipped.size) {
        result.state = result.pages ? "partial" : "failed";
        result.message = `Could not read ${[...skipped.values()].join(", ")}. Falcon will retry on the next search.`;
      }
    } else if (isEmployer(source.id)) {
      const collected = await collectEmployer(source.id, {
        searchStart,
        deep: options.deep,
        previous: options.previousPosting,
        previousSuccessfulAt: options.previousSuccessfulSearchAt,
        pace: transport === fetch,
        signal,
        request: employerRequest(transport, signal),
        onPage: () => { result.pages++; emit(); },
        save: async (item) => {
          const sourceText = item.description || "";
          const description = plain(sourceText);
          const work = item.workMode || "";
          const mode = /hybrid|home.?office|mobil/i.test(work) ? "hybrid"
            : /remote|telecommute|virtual/i.test(work) ? "remote"
            : /on.?site|vor ort|office/i.test(work) ? "on-site" : null;
          await save(posting(source.id, item.id, item.url, {
            title: item.title, company: item.company, places: item.places, mode,
            ...opportunityFields(item.title, item.employment),
            postedAt: item.postedAt ?? null, validThrough: item.validThrough ?? null,
            sourceText, description, complete: Boolean(description), sourceUpdatedAt: item.checkedAt,
          }), false);
        },
      });
      Object.assign(result, collected);
    } else if (Object.hasOwn(actorIds, source.id)) {
      const chargeLimit = source.chargeLimitCents ?? 100;
      if (!options.allowPaid || !options.apify || source.budget < 1 || chargeLimit < 1) {
        result.state = "budget";
        result.message =
          "No paid calls. Enable the source with a credential and a positive result budget.";
      } else {
        const actor = paidActor(source);
        const budget = Math.floor(source.budget);
        const terms = jobSearchTerms(
          criteria.occupations,
          typeTerms,
          "Softwareentwickler",
        );
        const locations = [...new Set(criteria.places.map(({ name }) =>
          /^(deutschland|germany)$/i.test(name) ? "Germany" : `${name}, Germany`,
        ))];
        const areas = locations.length ? locations : ["Germany"];
        const combinations = areas.length * terms.length;
        const cursor = (options.queryProgress?.read() ?? 0) % combinations;
        const requestCount = Math.min(3, budget, chargeLimit, terms.length);
        let received = 0;
        result.queries = [];
        for (let index = 0; index < requestCount; index++) {
          const position = (cursor + index) % combinations;
          const termIndex = position % terms.length;
          const query = terms[termIndex];
          const location = areas[(termIndex + Math.floor(position / terms.length)) % areas.length];
          const limit =
            Math.floor(budget / requestCount) + Number(index < budget % requestCount);
          const cents = Math.floor(chargeLimit / requestCount) +
            Number(index < chargeLimit % requestCount);
          const body =
            source.id === "linkedin"
              ? {
                  keywords: query,
                  location,
                  limitPerSource: limit,
                  scrapeCompany: false,
                }
              : source.id === "indeed"
                ? {
                    position: query,
                    location,
                    country: "DE",
                    maxItemsPerSearch: limit,
                  }
                : {
                    query,
                    location,
                    country: "de",
                    maxResults: limit,
                    includeDetails: true,
                  };
          const params = new URLSearchParams({
            maxItems: String(limit), maxTotalChargeUsd: (cents / 100).toFixed(2),
          });
          if (source.id === "linkedin")
            params.set("permissionLevel", "LIMITED_PERMISSIONS");
          signal?.throwIfAborted();
          if (options.reserveCharge && !options.reserveCharge(cents)) {
            result.state = "budget";
            result.message = "This source reached its daily or monthly charge allocation.";
            break;
          }
          result.chargeLimitCents = (result.chargeLimitCents ?? 0) + cents;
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
          result.queries.push({ term: query, results: data.length });
          const items = data.slice(0, limit);
          for (const item of items)
            await save(parseApify(source.id, item), false);
          received += items.length;
          options.queryProgress?.write((position + 1) % combinations);
          result.pages++;
          emit();
        }
        if (received >= budget) {
          result.state = "budget";
          result.message = "The result budget was reached.";
        }
      }
    } else throw new Error("No adapter is available for this source.");
    signal?.throwIfAborted();
    if (result.state === "running") result.state = "complete";
  } catch (error) {
    if (signal?.aborted) {
      result.state = "partial";
      result.message = "Stopped by request.";
      emit();
      return result;
    }
    result.state = isEmployer(source.id) && result.count > 0 ? "partial" : "failed";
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
