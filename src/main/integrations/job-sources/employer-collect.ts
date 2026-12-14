import { setTimeout as delay } from "node:timers/promises";
import { employers, type Employer } from "../../../shared/employers.js";
import { germanPostingCity } from "../../../shared/places.js";
import type { Posting } from "../../../shared/types.js";
import { dayMs, discoveryCutoff, pastDeadline, publishedBefore } from "../../../shared/posting-freshness.js";
import { htmlFeeds } from "./employer-html.js";
import { jsonFeeds } from "./employer-json.js";
import { additionalEmployerFeeds } from "./employer-additional.js";
import {
  german,
  parseJson,
  record,
  type EmployerFeed,
  type EmployerReader,
  type EmployerJob,
} from "./employer-feed.js";

const feeds = {
  ...jsonFeeds,
  ...htmlFeeds,
  ...additionalEmployerFeeds,
  pwc: { ...jsonFeeds.pwc, ...htmlFeeds.pwc },
} satisfies Record<Employer, EmployerFeed>;

function employerReader(
  searchStart: number,
  text: EmployerReader["text"],
): EmployerReader {
  return {
    searchStart,
    text,
    json: async (url, init) => {
      const headers = new Headers(init?.headers);
      headers.set("Accept", "application/json");
      return record(parseJson(await text(url, { ...init, headers })));
    },
  };
}

export async function checkEmployer(
  employer: Employer,
  request: EmployerReader["text"],
) {
  await feeds[employer].list(employerReader(Date.now(), request), 0);
}

export async function collectEmployer(
  employer: Employer,
  options: {
    searchStart: number;
    deep?: boolean;
    previous?: (id: string) => Posting | undefined;
    previousSuccessfulAt?: string;
    request: EmployerReader["text"];
    save: (job: EmployerJob & { checkedAt?: string }) => Promise<void>;
    onPage: () => void;
    pace: boolean;
    signal?: AbortSignal;
  },
) {
  const feed: EmployerFeed = feeds[employer];
  let requests = 0;
  async function text(url: string, init?: RequestInit) {
    if (requests++ && options.pace) await delay(500, undefined, { signal: options.signal });
    options.signal?.throwIfAborted();
    return options.request(url, init);
  }
  const reader = employerReader(options.searchStart, text);
  const since = options.deep ? options.searchStart - 90 * dayMs : discoveryCutoff(options.searchStart, options.previousSuccessfulAt);
  const checkedAt = new Date(options.searchStart).toISOString();
  const seen = new Set<string>();
  const signatures = new Set<string>();
  let detailCalls = 0;
  let more = false;
  let detailErrors = 0;
  let detailsBlocked = false;
  let remainingDescriptions = false;

  for (let page = 0; page < feed.pages; page++) {
    const listing = await feed.list(reader, page);
    options.onPage();
    more = listing.more;
    const signature = JSON.stringify(listing.jobs.map(({ id }) => id));
    if (listing.jobs.length && signatures.has(signature))
      return {
        state: "partial",
        message: "The source repeated a listing page.",
      } as const;
    signatures.add(signature);
    for (const job of listing.jobs) {
      if (!job.id || !job.title || !job.url || seen.has(job.id)) continue;
      seen.add(job.id);
      if (publishedBefore({ postedAt: job.postedAt ?? null }, since)) continue;
      const previous = options.previous?.(job.id);
      let detail: Partial<EmployerJob> = {};
      let updated: string | undefined;
      if (!job.description && feed.detail) {
        const sameListing = job.version
          ? previous?.sourceUpdatedAt === job.version
          : !job.postedAt ||
            previous?.postedAt?.slice(0, 10) === job.postedAt.slice(0, 10);
        if (previous?.complete && sameListing) {
          detail = {
            description: previous.sourceText || previous.description,
            places: previous.places,
            company: previous.company,
            workMode: previous.mode ?? undefined,
            postedAt: previous.postedAt,
            validThrough: previous.validThrough,
          };
          updated = previous.sourceUpdatedAt;
        } else if (detailCalls >= 80 || detailsBlocked)
          remainingDescriptions = true;
        else {
          detailCalls++;
          try {
            detail = await feed.detail(reader, job);
            if (!detail.description) detailErrors++;
            else updated = job.version ?? checkedAt;
          } catch (error) {
            detailErrors++;
            if (
              error instanceof Error &&
              "status" in error &&
              [401, 403, 429].includes(Number(error.status))
            )
              detailsBlocked = true;
          }
        }
      }
      if (detail.inGermany === false) continue;
      const dated = detail.postedAt || job.postedAt;
      const deadline = detail.validThrough || job.validThrough;
      if (pastDeadline({ validThrough: deadline ?? null }, options.searchStart) ||
        publishedBefore({ postedAt: dated ?? null }, since)) continue;
      const locations = (
        detail.places?.length ? detail.places : (job.places ?? [])
      )
        .map((place) =>
          german(place) ? "Deutschland" : germanPostingCity(place),
        )
        .filter((place): place is string => Boolean(place));
      await options.save({
        ...job,
        company: detail.company || job.company || employers[employer][0],
        description: detail.description || job.description,
        workMode: detail.workMode || job.workMode,
        places: locations.length ? [...new Set(locations)] : ["Deutschland"],
        employment: [...(job.employment ?? []), ...(detail.employment ?? [])],
        postedAt: dated,
        validThrough: deadline,
        checkedAt: updated,
      });
    }
    if (
      !more ||
      (feed.dateOrdered &&
        listing.jobs.length > 0 &&
        listing.jobs.every(
          ({ postedAt }) => postedAt && Date.parse(postedAt) < since,
        ))
    ) {
      more = false;
      break;
    }
  }
  if (detailErrors)
    return {
      state: "partial",
      message:
        "Some job descriptions were unavailable. Falcon will retry them on the next search.",
    } as const;
  if (remainingDescriptions)
    return {
      state: "catching-up",
      message: "More job descriptions will be read on the next search.",
    } as const;
  if (more)
    return {
      state: "capped",
      message: "The source reached its listing page limit.",
    } as const;
  return { state: "complete", message: "" } as const;
}
