import { fieldFor } from "../shared/occupations.js";
import {
  areaCityNames,
  coveringPreference,
  nationwidePlace,
  placeSearchCities,
  stateCityNames,
} from "../shared/places.js";
import type { Place } from "../shared/types.js";

const fieldSearches: Readonly<
  Record<
    string,
    {
      categories: string[];
      keywords: string[];
    }
  >
> = {
  "software-engineering": {
    categories: [
      "Softwareentwicklung und Programmierung",
      "Informatik",
      "IT-Systemanalyse, -Anwendungsberatung und -Vertrieb",
    ],
    keywords: [
      "Softwareentwickler",
      "Software Engineer",
      "Anwendungsentwickler",
      "Programmierer",
      "Backend Developer",
    ],
  },
  "data-and-analytics": {
    categories: ["Informatik", "Mathematik und Statistik"],
    keywords: [
      "Data Engineer",
      "Data Scientist",
      "Datenanalyst",
      "Business Intelligence",
      "Geoinformatik",
    ],
  },
  "ai-and-perception": {
    categories: ["Informatik", "Technische Forschung und Entwicklung"],
    keywords: [
      "Machine Learning",
      "KI-Entwickler",
      "Computer Vision",
      "Bildverarbeitung",
      "Perception Engineer",
      "Spracherkennung",
    ],
  },
  "robotics-and-automation": {
    categories: ["Mechatronik und Automatisierungstechnik", "Elektrotechnik"],
    keywords: [
      "Robotik",
      "Robotics Engineer",
      "SPS-Programmierung",
      "Sensorfusion",
      "Roboterprogrammierung",
    ],
  },
  "infrastructure-and-security": {
    categories: [
      "IT-Netzwerktechnik, -Administration, -Organisation",
      "Informatik",
    ],
    keywords: [
      "DevOps",
      "Cloud Engineer",
      "IT-Sicherheit",
      "Systemadministrator",
    ],
  },
  "hardware-and-electronics": {
    categories: ["Elektrotechnik", "Technische Forschung und Entwicklung"],
    keywords: ["FPGA", "Halbleitertechnik", "Elektronikentwicklung"],
  },
};

export function agencyQueries(occupations: readonly string[]) {
  const categories = new Set<string>();
  const keywords = new Set<string>();
  for (const occupation of occupations) {
    const field = fieldFor(occupation);
    const search = field && fieldSearches[field.id];
    if (!search) {
      if (occupation.trim()) keywords.add(occupation.trim());
      continue;
    }
    search.categories.forEach((category) => categories.add(category));
    search.keywords.forEach((keyword) => keywords.add(keyword));
  }
  if (!categories.size && !keywords.size) categories.add("Informatik");
  return [
    ...Array.from(categories, (category) => ["berufsfeld", category] as const),
    ...Array.from(keywords, (keyword) => ["was", keyword] as const),
  ];
}

export type AgencyLocation = {
  location: string;
  radius: number;
};

export function agencyLocationKey({ location, radius }: AgencyLocation) {
  return `${radius}:${location}`;
}

function locationQueries(place: Place): AgencyLocation[] {
  if (
    place.kind === nationwidePlace.kind &&
    place.name === nationwidePlace.name
  ) {
    if (place.modes.length === 1 && place.modes[0] === "remote") return [];
    return [{ location: "", radius: 0 }];
  }
  const area = areaCityNames(place).length > 0;
  const cities =
    area || place.kind === "municipality"
      ? placeSearchCities(place)
      : [place.name];
  return cities.map((location) => ({
    location,
    radius: area ? 25 : 0,
  }));
}

export function agencyLocations(places: Place[]) {
  const states = places.filter((place) => stateCityNames(place).length);
  const planned = new Map<
    string,
    AgencyLocation & { fallback: AgencyLocation[] }
  >();
  for (const place of places.length
    ? places
    : [{ ...nationwidePlace, modes: [] }]) {
    const state = coveringPreference(place, states);
    for (const scope of locationQueries(state ?? place)) {
      const key = agencyLocationKey(scope);
      const entry = planned.get(key) ?? { ...scope, fallback: [] };
      if (state) entry.fallback.push(...locationQueries(place));
      planned.set(key, entry);
    }
  }
  return [...planned.values()].map(({ fallback, ...scope }) => ({
    ...scope,
    fallback: [
      ...new Map(
        fallback.map((entry) => [agencyLocationKey(entry), entry]),
      ).values(),
    ],
  }));
}
