import { load } from "cheerio";
import {
  coveringPreference,
  foldPlace,
  nationwidePlace,
} from "../../../shared/places.js";
import type { Place, WorkMode } from "../../../shared/types.js";

const origin = "https://www.stellenwerk.de";
export const stellenwerkDirectory = `${origin}/standorte`;
export const stellenwerkRefreshInterval = 7 * 24 * 60 * 60 * 1000;

export type StellenwerkCheckpoint =
  | { unavailableUntil: number }
  | { head: string[]; nextOlder: number | null; scannedAt: number | null };

export interface StellenwerkProgress {
  read(key: string): StellenwerkCheckpoint | null;
  write(key: string, checkpoint: StellenwerkCheckpoint): void;
}

type Json = Record<string, unknown>;
const object = (value: unknown): Json =>
  value && typeof value === "object" && !Array.isArray(value)
    ? (value as Json)
    : {};
const text = (value: unknown) =>
  typeof value === "string" ? value.trim() : "";
const portalCities: Readonly<Partial<Record<string, string[]>>> = {
  "bonn-rhein-sieg": ["Bonn", "Sankt Augustin", "Rheinbach"],
  halle: ["Halle (Saale)"],
};

export function stellenwerkPortals(
  html: string,
  preferences: readonly Place[],
) {
  const $ = load(html);
  const portals = new Map<string, Set<string>>();
  $("div.grid a[data-button-root][href]").each((_, link) => {
    const slug = $(link)
      .attr("href")
      ?.match(/^\/([a-z0-9-]+)$/)?.[1];
    const city = $(link).text().trim();
    if (!slug || !city) return;
    const cities = portals.get(slug) ?? new Set<string>();
    cities.add(city);
    portals.set(slug, cities);
  });
  if (!portals.size)
    throw new Error("The source location directory could not be read.");
  return [...portals]
    .map(([slug, labels]) => {
      const cities = portalCities[slug] ?? [...labels];
      const nationwide = (place: Place) =>
        place.kind === nationwidePlace.kind &&
        place.name === nationwidePlace.name;
      const matches = (place: Place) =>
        nationwide(place) ||
        [...labels, ...cities].some(
          (name) =>
            foldPlace(name) === foldPlace(place.name) ||
            coveringPreference({ name, kind: "municipality", modes: [] }, [
              place,
            ]),
        );
      const priority = preferences.findIndex(matches);
      const remoteOnly = preferences
        .filter(matches)
        .every(
          (place) =>
            nationwide(place) &&
            place.modes.length === 1 &&
            place.modes[0] === "remote",
        );
      return { slug, cities, priority, remoteOnly };
    })
    .filter(({ priority }) => priority >= 0)
    .sort((a, b) => a.priority - b.priority)
    .map(({ slug, cities, remoteOnly }) => ({ slug, cities, remoteOnly }));
}

export function stellenwerkPage(
  portal: string,
  start: number,
  remoteOnly: boolean,
) {
  const href = new URL(`/${portal}/__data.json`, origin);
  href.searchParams.set("pagination[start]", String(start));
  if (remoteOnly) href.searchParams.set("filters[remoteRate][$in][0]", "100");
  return href.href;
}

function workMode(rate: unknown): WorkMode | null {
  if (rate === 100) return "remote";
  if (rate === 0) return "on-site";
  if (typeof rate === "number" && rate >= 1 && rate <= 99) return "hybrid";
  return null;
}

export class StellenwerkPageError extends Error {}

// SvelteKit's data nodes store nested values as indexes in a shared table.
export function readStellenwerkPage(
  payload: unknown,
  portal: string,
  start: number,
) {
  const nodes = object(payload).nodes;
  const table = Array.isArray(nodes)
    ? nodes
        .map((node) => object(node).data)
        .find(
          (data) =>
            Array.isArray(data) && Object.hasOwn(object(data[0]), "jobs"),
        )
    : undefined;
  if (!Array.isArray(table))
    throw new StellenwerkPageError("Unreadable listing data");

  const values = (reference: unknown) => {
    const value: unknown =
      typeof reference === "number" ? table[reference] : undefined;
    return value;
  };
  const field = (item: Json, name: string) => values(item[name]);
  const relationName = (reference: unknown) => {
    const relation = object(values(reference));
    if (Object.hasOwn(relation, "name")) return text(field(relation, "name"));
    const data = object(field(relation, "data"));
    return text(field(object(field(data, "attributes")), "name"));
  };
  const root = object(table[0]);
  const page = object(field(root, "pagination"));
  const items = field(root, "jobs");
  const featured = field(root, "premiumPlusJobs");
  const limit = field(page, "limit");
  const total = field(page, "total");
  if (
    field(root, "portal") !== portal ||
    field(page, "start") !== start ||
    !Array.isArray(items) ||
    typeof limit !== "number" ||
    !Number.isInteger(limit) ||
    limit <= 0 ||
    typeof total !== "number" ||
    !Number.isInteger(total) ||
    total < 0
  )
    throw new StellenwerkPageError("Invalid pagination");

  const readRows = (references: unknown[]) => {
    const jobs = references.flatMap((reference) => {
      const item = object(values(reference));
      const attributes = Object.hasOwn(item, "attributes")
        ? object(field(item, "attributes"))
        : item;
      const id = field(item, "id");
      const slug = text(field(attributes, "slug"));
      const title = text(field(attributes, "title"));
      if (
        (typeof id !== "number" && typeof id !== "string") ||
        !title ||
        !/^[\p{L}\d-]+$/u.test(slug)
      )
        return [];
      const workplaces = Object.values(
        object(field(attributes, "placeOfEmployment")),
      ).map((entry) => object(values(entry)));
      const places = [
        ...new Set(
          workplaces
            .map(
              (place) =>
                text(field(place, "city")) || text(field(place, "label")),
            )
            .filter(Boolean),
        ),
      ];
      return [
        {
          id: String(id),
          title,
          page: `${origin}/${portal}/${encodeURIComponent(slug)}`,
          company:
            text(field(attributes, "companyName")) ||
            relationName(attributes.companyProfile),
          places,
          mode: workMode(field(attributes, "remoteRate")),
          employment: relationName(attributes.employmentMode),
          description: text(field(attributes, "description")),
          qualifications: text(field(attributes, "qualification")),
          postedAt: field(attributes, "releasedAt"),
          listingEnds: field(attributes, "endsAt"),
          deadline: field(attributes, "applicationClosingAt"),
        },
      ];
    });
    if (references.length && !jobs.length)
      throw new StellenwerkPageError(
        "No readable postings on a populated page",
      );
    return jobs;
  };

  const ids = items
    .map((item) => field(object(values(item)), "id"))
    .filter(
      (id): id is number | string =>
        typeof id === "number" || typeof id === "string",
    )
    .map(String);
  return {
    jobs: [
      ...readRows(items),
      ...(start === 0 && Array.isArray(featured) ? readRows(featured) : []),
    ],
    ids,
    limit,
    signature: ids.join("|"),
    next: start + limit < total ? start + limit : null,
  };
}

type Board = ReturnType<typeof stellenwerkPortals>[number];
type Coverage = Extract<StellenwerkCheckpoint, { nextOlder: number | null }>;

export function stellenwerkWork(
  portal: Board,
  progress: StellenwerkProgress | undefined,
  now: number,
) {
  const key = `${portal.slug}/${portal.remoteOnly ? "remote" : "all"}`;
  const saved = progress?.read(key);
  if (saved && "unavailableUntil" in saved && saved.unavailableUntil > now)
    return [];
  const previous: Coverage =
    saved && "head" in saved
      ? saved
      : { head: [], nextOlder: 0, scannedAt: null };
  const backfill =
    previous.nextOlder === 0 ||
    (previous.nextOlder === null &&
      (previous.scannedAt === null ||
        now - previous.scannedAt >= stellenwerkRefreshInterval));
  return [
    {
      portal,
      key,
      previous,
      backfill,
      head: [] as string[],
      start: 0,
      signature: "",
      serviceRetries: 0,
    },
  ];
}

type Work = ReturnType<typeof stellenwerkWork>[number];

export function continueStellenwerk(
  work: Work,
  page: ReturnType<typeof readStellenwerkPage>,
  progress: StellenwerkProgress | undefined,
  now: number,
): Work | null {
  const head = work.start === 0 ? page.ids : work.head;
  if (page.next === null) {
    progress?.write(work.key, { head, nextOlder: null, scannedAt: now });
    return null;
  }
  const next = {
    ...work,
    head,
    start: page.next,
    signature: page.signature,
    serviceRetries: 0,
  };
  const older = work.previous.nextOlder;
  if (work.backfill || (older !== null && page.next >= older)) {
    const checkpoint = {
      head,
      nextOlder: page.next,
      scannedAt: work.previous.scannedAt,
    };
    progress?.write(work.key, checkpoint);
    return { ...next, previous: checkpoint, backfill: true };
  }

  // Only stop a refresh once it reaches this board's previously scanned front page.
  if (
    work.previous.head.length &&
    !page.ids.some((id) => work.previous.head.includes(id))
  )
    return next;

  progress?.write(work.key, { ...work.previous, head });
  if (older === null) return null;
  // Revisit the last scanned page because additions or removals can shift offsets.
  return {
    ...next,
    backfill: true,
    start: Math.max(page.next, older - page.limit),
  };
}
