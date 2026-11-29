import { load } from "cheerio";
import { placeSearchCities } from "../shared/places.js";
import type { Place } from "../shared/types.js";

const searchPage = "https://www.xing.com/jobs/search/ki";
const fullyRemote = "FULL_REMOTE.050e26";
const pageSize = 20;
export const xingHeaders = {
  Accept: "text/html",
  "Accept-Language": "de-DE,de;q=0.9,en;q=0.8",
};

type Scope = { location: string; radius?: number; remote?: boolean };

export function xingSearches(
  terms: string[],
  places: Place[],
  fieldCount: number,
) {
  const scopes: Scope[] = [{ location: "Deutschland" }];
  for (const place of places) {
    const remote = place.modes.length === 1 && place.modes[0] === "remote";
    if (place.name === "Deutschland") {
      if (remote) scopes.push({ location: place.name, remote });
      continue;
    }
    for (const location of placeSearchCities(place))
      scopes.push({
        location,
        radius: place.kind === "municipality" ? 1 : 50,
        remote,
      });
  }
  const distinct = [
    ...new Map(scopes.map((scope) => [JSON.stringify(scope), scope])).values(),
  ];
  return terms
    .flatMap((keywords, termIndex) =>
      distinct.map((scope, placeIndex) => ({
        search: { ...scope, keywords },
        // Cover each selected field before spending the page budget on expansions.
        priority:
          placeIndex === 0 && termIndex < fieldCount
            ? 0
            : 1 + termIndex + placeIndex,
      })),
    )
    .sort((a, b) => a.priority - b.priority)
    .map(({ search }) => search);
}

export function xingSearchUrl(
  search: Scope & { keywords: string },
  page: number,
) {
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
  // XING may also embed a wider-radius suggestion. The first query is the
  // requested search. The nationwide search supplies broader results separately.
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

export function readXingDescription(html: string, id: string) {
  for (const [key, item] of Object.entries(apolloState(html))) {
    if (!key.startsWith(`VisibleJob:${id}.`)) continue;
    const description = record(record(item).description);
    if (typeof description.content === "string" && description.content.trim())
      return description.content;
    const sections = Object.entries(description)
      .filter(
        ([name, value]) =>
          typeof value === "string" &&
          /(?:Title|Content|Description)$/.test(name),
      )
      .map(([, value]) => String(value).trim())
      .filter(Boolean);
    if (sections.length) return sections.join("\n");
  }
  return "";
}
