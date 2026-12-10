import { citiesByStateCode } from "./german-cities.js";
import { citiesByArea, containingRegions } from "./german-areas.js";
import type { Place } from "./types.js";

const statesByCode = {
  1: "Schleswig-Holstein",
  2: "Hamburg",
  3: "Niedersachsen",
  4: "Bremen",
  5: "Nordrhein-Westfalen",
  6: "Hessen",
  7: "Rheinland-Pfalz",
  8: "Baden-Württemberg",
  9: "Bayern",
  10: "Saarland",
  11: "Berlin",
  12: "Brandenburg",
  13: "Mecklenburg-Vorpommern",
  14: "Sachsen",
  15: "Sachsen-Anhalt",
  16: "Thüringen",
} as const;

const cityStates = new Set<string>(["Berlin", "Bremen", "Hamburg"]);

// The 11 metropolitan regions and the two subdivisions of Rhein-Ruhr.
// https://deutsche-metropolregionen.org/
const areaExamples = {
  "Berlin-Brandenburg": ["Berlin", "Potsdam", "Cottbus"],
  FrankfurtRheinMain: ["Frankfurt am Main", "Wiesbaden", "Mainz"],
  "Metropolregion Hamburg": ["Hamburg", "Lübeck", "Lüneburg"],
  "Hannover Braunschweig Göttingen Wolfsburg": [
    "Hannover",
    "Braunschweig",
    "Göttingen",
    "Wolfsburg",
  ],
  Mitteldeutschland: ["Leipzig", "Halle (Saale)"],
  "Metropolregion München": ["München", "Augsburg", "Ingolstadt"],
  "Metropolregion Nordwest": ["Bremen", "Oldenburg", "Bremerhaven"],
  "Metropolregion Nürnberg": ["Nürnberg", "Fürth", "Erlangen"],
  "Rhein-Neckar": ["Mannheim", "Heidelberg", "Ludwigshafen"],
  "Rhein-Ruhr": ["Dortmund", "Düsseldorf", "Köln"],
  "Metropolregion Stuttgart": [
    "Stuttgart",
    "Ludwigsburg",
    "Esslingen am Neckar",
  ],
  Rheinland: ["Aachen", "Düsseldorf", "Köln"],
  Ruhrgebiet: ["Bochum", "Dortmund", "Duisburg", "Essen"],
};

const districtExamples: Readonly<Record<string, string>> = {
  Berlin: "Mitte, Pankow, Friedrichshain-Kreuzberg",
  Dortmund: "Innenstadt-West, Hörde, Aplerbeck",
  Hamburg: "Altona, Eimsbüttel, Wandsbek",
  Köln: "Ehrenfeld, Nippes, Deutz",
  München: "Schwabing-West, Sendling, Pasing",
};

export type PlaceIdentity = Pick<Place, "name" | "kind" | "state">;
export type PlaceOption = PlaceIdentity & {
  label: string;
  hint: string;
  searchText: string;
};
export type PlaceGroup = { label: string; options: PlaceOption[] };

export function placeKey({ name, kind, state }: PlaceIdentity) {
  return JSON.stringify([kind, name, state ?? ""]);
}

export function placeLabel({ name, kind, state }: PlaceIdentity) {
  if (state) return `${name} (${state})`;
  if (kind === "region" && cityStates.has(name)) return `${name} (state)`;
  return name;
}

export function areaCityNames({ name, kind }: PlaceIdentity): readonly string[] {
  return kind === "region" && Object.hasOwn(citiesByArea, name)
    ? citiesByArea[name]
    : [];
}

export function foldPlace(value: string) {
  return value
    .toLocaleLowerCase("de")
    .normalize("NFKD")
    .replace(/\p{M}/gu, "")
    .replaceAll("ß", "ss")
    .trim();
}

const aliases: Readonly<Record<string, string>> = {
  "Baden-Württemberg": "Baden Wuerttemberg",
  Bayern: "Bavaria",
  Deutschland: "Germany nationwide",
  "Frankfurt am Main": "Frankfurt Main",
  FrankfurtRheinMain: "Frankfurt Rhein Main Rhine",
  Hessen: "Hesse",
  Köln: "Cologne",
  "Mecklenburg-Vorpommern": "Mecklenburg Western Pomerania",
  München: "Munich",
  Niedersachsen: "Lower Saxony",
  "Nordrhein-Westfalen": "North Rhine Westphalia NRW",
  "Rhein-Ruhr": "Rhine Ruhr",
  Nürnberg: "Nuremberg",
  "Rheinland-Pfalz": "Rhineland Palatinate",
  Rheinland: "Rhineland",
  Ruhrgebiet: "Ruhr area Ruhr Valley Metropole Ruhr",
  Sachsen: "Saxony",
  "Sachsen-Anhalt": "Saxony Anhalt",
  Thüringen: "Thuringia",
};

function searchText(text: string) {
  const alternate = text
    .toLocaleLowerCase("de")
    .replaceAll("ä", "ae")
    .replaceAll("ö", "oe")
    .replaceAll("ü", "ue");
  return foldPlace(`${text} ${alternate}`);
}

const cityRecords = Object.entries(statesByCode).flatMap(([code, state]) =>
  citiesByStateCode[Number(code)].split("|").map((name) => ({ name, state })),
);
const statesByCity = new Map<string, Set<string>>();
for (const { name, state } of cityRecords) {
  const key = foldPlace(name);
  const states = statesByCity.get(key) ?? new Set<string>();
  states.add(state);
  statesByCity.set(key, states);
}

const alphabetically = new Intl.Collator("de");
const stateCityLists = new Map<string, readonly string[]>(
  Object.entries(statesByCode).map(([code, name]) => [
    name,
    citiesByStateCode[Number(code)].split("|").sort(alphabetically.compare),
  ]),
);

export function stateCityNames({ name, kind }: PlaceIdentity): readonly string[] {
  return kind === "region" ? (stateCityLists.get(name) ?? []) : [];
}

export function isGermanCity(name: string) {
  return statesByCity.has(foldPlace(name));
}

const postingCityNames = new Map(
  cityRecords.flatMap(({ name }) => [
    [foldPlace(name), name] as const,
    [foldPlace(name.toLocaleLowerCase("de").replaceAll("ä", "ae").replaceAll("ö", "oe").replaceAll("ü", "ue")), name] as const,
  ]),
);
for (const [alias, name] of Object.entries({
  Munich: "München", Cologne: "Köln", Nuremberg: "Nürnberg",
  "Frankfurt a. M.": "Frankfurt am Main", "Frankfurt/Main": "Frankfurt am Main",
  "Frankfurt (Main)": "Frankfurt am Main", "Frankfurt": "Frankfurt am Main",
}))
  postingCityNames.set(foldPlace(alias), name);

export function germanPostingCity(value: string) {
  const place = value.replace(/^(?:Germany|Deutschland|DEU?|\d{5})[\s,–-]+/i, "");
  const clean = place.split(/\s+-\s+|,/)[0].trim();
  return postingCityNames.get(foldPlace(clean));
}

function option(identity: PlaceIdentity, hint: string): PlaceOption {
  const label = placeLabel(identity);
  return {
    ...identity,
    label,
    hint,
    searchText: searchText(
      `${label} ${aliases[identity.name] ?? ""} ${hint} ${areaCityNames(identity).join(" ")}`,
    ),
  };
}

function cityHint(name: string, state: string) {
  const stateHint =
    state === "Bremen" ? "Bremen (state)" : name === state ? "City-state" : state;
  const districts = districtExamples[name];
  return districts ? `${stateHint} · ${districts}` : stateHint;
}

const cities = cityRecords
  .map(({ name, state }) =>
    option(
      {
        name,
        kind: "municipality",
        state: statesByCity.get(foldPlace(name))!.size > 1 ? state : undefined,
      },
      cityHint(name, state),
    ),
  )
  .sort((a, b) => alphabetically.compare(a.label, b.label));

export const nationwidePlace = option(
  { name: "Deutschland", kind: "region" },
  "All of Germany",
);
const areas = Object.entries(areaExamples)
  .map(([name, examples]) => {
    const identity = { name, kind: "region" } as const;
    const count = `${areaCityNames(identity).length} cities and towns`;
    const cities = examples.join(", ");
    const hint =
      name === "Rhein-Ruhr"
        ? `Ruhrgebiet and Rheinland · ${count} · ${cities}`
        : name === "Ruhrgebiet"
          ? `Ruhr area · ${count} · ${cities}`
          : `${count} · ${cities}`;
    return option(identity, hint);
  })
  .sort((a, b) => alphabetically.compare(a.label, b.label));
const states = Object.entries(statesByCode)
  .map(([code, name]) =>
    option(
      { name, kind: "region" },
      districtExamples[name] ??
        citiesByStateCode[Number(code)].split("|", 3).join(", "),
    ),
  )
  .sort((a, b) => alphabetically.compare(a.label, b.label));

export const placeGroups: PlaceGroup[] = [
  { label: "Cities", options: cities },
  { label: "Areas", options: areas },
  { label: "States", options: states },
];
const optionsByKey = new Map(
  [nationwidePlace, ...placeGroups.flatMap(({ options }) => options)].map(
    (option) => [placeKey(option), option],
  ),
);

export function placeOption(key: string) {
  return optionsByKey.get(key);
}

function containsPlace(region: PlaceIdentity, place: PlaceIdentity) {
  if (region.kind !== "region" || placeKey(region) === placeKey(place))
    return false;
  if (region.name === nationwidePlace.name) return true;
  if (place.kind === "region")
    return containingRegions.get(place.name)?.includes(region.name) ?? false;

  const states = statesByCity.get(foldPlace(place.name));
  if (place.state && states && !states.has(place.state)) return false;
  if (stateCityLists.has(region.name)) {
    return place.state
      ? place.state === region.name
      : states?.size === 1 && states.has(region.name);
  }

  if (states && states.size > 1 && !place.state) return false;
  const city = states && states.size > 1 ? placeLabel(place) : place.name;
  return areaCityNames(region).includes(city);
}

export function coveringPreference(
  place: Place,
  higherChoices: readonly Place[],
) {
  return higherChoices.find(
    (higher) =>
      place.modes.every((mode) => higher.modes.includes(mode)) &&
      containsPlace(higher, place),
  );
}

export function placeSearchWords(value: string) {
  return foldPlace(value).match(/[\p{L}\p{N}]+/gu) ?? [];
}

export function searchPlaces(
  groups: PlaceGroup[],
  nationwide: PlaceOption | undefined,
  value: string,
) {
  const words = placeSearchWords(value);
  if (!words.length) return [];
  const query = words.join(" ");
  const compact = words.join("");
  const priority = ["Nationwide", "States", "Areas", "Cities"];
  const sources = nationwide
    ? [{ label: "Nationwide", options: [nationwide] }, ...groups]
    : groups;

  return sources
    .flatMap(({ label, options }) =>
      options.flatMap((option) => {
        const nameWords = placeSearchWords(option.label);
        const name = nameWords.join(" ");
        const compactName = nameWords.join("");
        const rank =
          name === query || compactName === compact
            ? 0
            : name.startsWith(query) || compactName.startsWith(compact)
              ? 1
              : name.includes(query) || compactName.includes(compact)
                ? 2
                : words.every((word) => name.includes(word))
                  ? 3
                  : words.every((word) => option.searchText.includes(word))
                    ? 4
                    : null;
        return rank === null
          ? []
          : [{ option, rank, priority: priority.indexOf(label) }];
      }),
    )
    .sort((a, b) => a.rank - b.rank || a.priority - b.priority)
    .map(({ option }) => option);
}

export function placeSearchCities(place: PlaceIdentity): readonly string[] {
  if (place.kind === "municipality") {
    return [place.state ? `${place.name}, ${place.state}` : place.name];
  }
  const area = Object.entries(areaExamples).find(
    ([name]) => name === place.name,
  );
  if (area) return area[1];
  const state = Object.entries(statesByCode).find(
    ([, name]) => name === place.name,
  );
  return state
    ? citiesByStateCode[Number(state[0])].split("|", 3)
    : [place.name];
}
