import { occupationSearchTerms } from "../../../shared/occupations.js";
import {
  areaCityNames,
  coveringPreference,
  nationwidePlace,
  placeSearchCities,
  stateCityNames,
} from "../../../shared/places.js";
import type { Place } from "../../../shared/types.js";

export function agencyQueries(occupations: readonly string[]) {
  return occupationSearchTerms(occupations).map((term) => ["was", term] as const);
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
