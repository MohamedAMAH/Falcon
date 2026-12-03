import { load } from "cheerio";
import { fieldFor } from "../shared/occupations.js";
import {
  areaCityNames,
  coveringPreference,
  foldPlace,
  nationwidePlace,
  placeSearchCities,
  stateCityNames,
} from "../shared/places.js";
import type { Place, PostingLocation, WorkMode } from "../shared/types.js";
import { xingRegionCenters } from "./xing-coverage.js";

const searchPage = "https://www.xing.com/jobs/search/ki";
const fullyRemote = "FULL_REMOTE.050e26";
const pageSize = 20;
export const xingHeaders = {
  Accept: "text/html",
  "Accept-Language": "de-DE,de;q=0.9,en;q=0.8",
};

type Scope = {
  places: Place[];
  location: string;
  radius?: number;
  remote: boolean;
};
export type XingQuery = Scope & { keywords: string };
export type XingSearchPosition = {
  direct: number;
  primary: number;
  secondary: number;
  depth: number;
};

function isRemoteOnly(place: Place) {
  return place.modes.length === 1 && place.modes[0] === "remote";
}

const fieldKeywords: Readonly<Record<string, readonly string[]>> = {
  "software-engineering": [
    "Software engineering",
    "Softwareentwicklung",
    "Software Developer",
    "Anwendungsentwickler",
    "Backend Developer",
    "Embedded Software Engineer",
  ],
  "data-and-analytics": [
    "Data engineering",
    "Dateningenieur",
    "Data Analyst",
    "Datenanalyse",
    "Data Scientist",
    "Business Intelligence",
  ],
  "ai-and-perception": [
    "Machine learning",
    "Künstliche Intelligenz",
    "Perception Engineer",
    "Bildverarbeitung",
    "Computer Vision",
    "KI-Entwickler",
  ],
  "robotics-and-automation": [
    "Robotics Engineer",
    "Robotik",
    "Automatisierungstechnik",
    "Sensorfusion",
  ],
  "infrastructure-and-security": [
    "IT infrastructure",
    "IT-Infrastruktur",
    "DevOps",
    "IT-Sicherheit",
    "Cloud Engineer",
  ],
  "hardware-and-electronics": [
    "Electronics Engineer",
    "Elektrotechnik",
    "Hardwareentwicklung",
    "FPGA",
    "Halbleitertechnik",
  ],
};

export function xingSearchPlan(occupations: string[], places: Place[]) {
  const fields = new Map<string, readonly string[]>();
  for (const occupation of occupations) {
    const field = fieldFor(occupation);
    if (occupation.trim()) {
      const keywords = field && fieldKeywords[field.id];
      fields.set(field?.id ?? occupation, keywords ?? [occupation.trim()]);
    }
  }
  if (!fields.size)
    fields.set("software-engineering", fieldKeywords["software-engineering"]);

  const scopes: Scope[] = [];
  const selections: Place[] = places.length
    ? places
    : [{ ...nationwidePlace, modes: [] }];
  const states = selections.filter((place) => stateCityNames(place).length > 0);
  const regionsAndCities = new Set(
    selections.map((place) => {
      if (!areaCityNames(place).length) return place;
      const compatible = states.filter(
        (state) => isRemoteOnly(state) === isRemoteOnly(place),
      );
      return coveringPreference(place, compatible) ?? place;
    }),
  );
  for (const place of regionsAndCities) {
    const remote = isRemoteOnly(place);
    if (isNationwide(place)) {
      scopes.push({ places: [place], location: place.name, remote });
      continue;
    }
    const centers =
      place.kind === "region" && Object.hasOwn(xingRegionCenters, place.name)
        ? xingRegionCenters[place.name]
        : placeSearchCities(place);
    for (const location of centers)
      scopes.push({
        places: [place],
        location,
        radius: place.kind === "municipality" ? 1 : 50,
        remote,
      });
  }
  const distinct = new Map<string, Scope>();
  for (const scope of scopes) {
    const key = JSON.stringify([scope.location, scope.radius, scope.remote]);
    const existing = distinct.get(key);
    if (existing) existing.places.push(...scope.places);
    else distinct.set(key, scope);
  }
  const pairs = [...distinct.values()].flatMap((scope) =>
    [...fields.values()].map((terms) => ({ scope, terms })),
  );
  const direct = pairs.filter(({ scope }) => scope.radius !== 50);
  const regional = pairs.filter(({ scope }) => scope.radius === 50);
  const firstPages = (group: typeof pairs) =>
    [0, 1].flatMap((index) =>
      group.flatMap(({ scope, terms }) => {
        const keywords = terms[index];
        return keywords ? [{ ...scope, keywords }] : [];
      }),
    );
  const extraCount = Math.max(
    ...[...fields.values()].map((terms) => terms.length - 2),
  );
  const secondary = Array.from(
    { length: Math.max(0, extraCount) },
    (_, index) =>
      pairs.flatMap(({ scope, terms }) => {
        const keywords = terms[index + 2];
        return keywords ? [{ ...scope, keywords }] : [];
      }),
  ).flat();
  return {
    direct: firstPages(direct),
    directPassSize: direct.length,
    primary: firstPages(regional),
    primaryPassSize: regional.length,
    secondary,
  };
}

function isNationwide(place: Place) {
  return (
    place.kind === nationwidePlace.kind && place.name === nationwidePlace.name
  );
}

export function xingSearchUrl(search: XingQuery, page: number) {
  const url = new URL(searchPage);
  url.searchParams.set("keywords", search.keywords);
  url.searchParams.set("location", search.location);
  url.searchParams.set("page", String(page));
  if (search.radius) url.searchParams.set("radius", String(search.radius));
  if (search.remote) url.searchParams.set("remoteOption", fullyRemote);
  return url.href;
}

type Json = Record<string, unknown>;
const record = (value: unknown): Json =>
  value && typeof value === "object" ? (value as Json) : {};
const text = (value: unknown) =>
  typeof value === "string" ? value.trim() : "";

export const isGermanCountry = (country: string) =>
  /^(?:DE|DEU|Germany|Deutschland)$/i.test(country);

export function xingLocations(job: Json): PostingLocation[] {
  const locations =
    Array.isArray(job.locations) && job.locations.length
      ? job.locations
      : [job.location];
  return locations
    .map((value) => {
      const location = record(value);
      const country = record(location.country);
      return {
        city: text(location.city),
        region: text(location.region),
        country:
          text(country.countryCode) ||
          text(country.localizationValue) ||
          text(location.country),
      };
    })
    .filter(({ city, country }) => city || country);
}

function matchesPlace(locations: PostingLocation[], place: Place) {
  if (isNationwide(place)) return true;
  return locations.some(({ city, country, region }) => {
    if (!city || (country && !isGermanCountry(country))) return false;
    const name = city.split(",")[0].trim();
    return (
      (foldPlace(name) === foldPlace(place.name) &&
        (!place.state ||
          !region ||
          foldPlace(place.state) === foldPlace(region))) ||
      Boolean(
        coveringPreference(
          { name, kind: "municipality", state: region || undefined, modes: [] },
          [place],
        ),
      )
    );
  });
}

export function xingMatchesPlaces(
  locations: PostingLocation[],
  places: Place[],
) {
  return places.some((place) => matchesPlace(locations, place));
}

export function xingWorkMode(choices: unknown): WorkMode | null {
  if (!Array.isArray(choices)) return null;
  if (choices.includes("FULL_REMOTE")) return "remote";
  if (choices.includes("PARTLY_REMOTE")) return "hybrid";
  if (choices.includes("NON_REMOTE")) return "on-site";
  return null;
}

function apolloState(html: string) {
  const $ = load(html);
  for (const script of $("script").toArray()) {
    const source = $(script).text().trim();
    const assignment = /^window\.crate\s*=\s*/.exec(source);
    if (!assignment) continue;
    try {
      const json = source.slice(assignment[0].length).replace(/;\s*$/, "");
      // Some responses include bare undefined values. Leave quoted text intact.
      const parsed: unknown = JSON.parse(
        json.replace(/"(?:\\.|[^"\\])*"|\bundefined\b/g, (token) =>
          token === "undefined" ? "null" : token,
        ),
      );
      return record(record(record(parsed).serverData).APOLLO_STATE);
    } catch {
      return {};
    }
  }
  return {};
}

export function readXingSearch(html: string, page: number) {
  const state = apolloState(html);
  // XING may also embed a wider-radius suggestion after the requested search.
  const find = Object.entries(record(state.ROOT_QUERY)).find(([key]) =>
    key.startsWith("jobSearchByQuery"),
  );
  const result = record(find?.[1]);
  if (!Array.isArray(result.collection))
    throw new Error("The source returned an unexpected XING search page.");
  const rows = result.collection
    .map((entry) => {
      const ref = record(record(entry).jobDetail).__ref;
      return record(typeof ref === "string" ? state[ref] : null);
    })
    .filter((row) => typeof row.id === "string");
  const bounded = record(result.boundedTotal);
  const total =
    typeof result.total === "number" && result.total >= 0
      ? result.total
      : bounded.countType === "EXACT" && typeof bounded.total === "number"
        ? bounded.total
        : null;
  return {
    rows,
    more:
      result.collection.length === pageSize &&
      (total === null || page * pageSize < total),
  };
}

export function readXingDetails(html: string, id: string) {
  for (const [key, item] of Object.entries(apolloState(html))) {
    if (!key.startsWith(`VisibleJob:${id}.`)) continue;
    const job = record(item);
    const description = record(job.description);
    const sections = Object.entries(description)
      .filter(
        ([name, value]) =>
          typeof value === "string" &&
          /(?:Title|Content|Description)$/.test(name),
      )
      .map(([, value]) => String(value).trim())
      .filter(Boolean);
    return {
      description: text(description.content) || sections.join("\n"),
      mode: xingWorkMode(job.remoteOptions),
      locations: xingLocations(job),
    };
  }
  return null;
}
