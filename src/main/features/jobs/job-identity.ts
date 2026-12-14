// Rules for recognizing the same job when two postings have different links.

const slug = (value: string) =>
  value
    .normalize("NFKD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, "-")
    .replace(/^-|-$/g, "");

const genderWords = new Set([
  "m",
  "w",
  "f",
  "d",
  "x",
  "i",
  "a",
  "div",
  "divers",
  "diverse",
  "gn",
  "mwd",
  "wmd",
  "mfd",
  "mfx",
  "fmd",
  "dmw",
  "mwx",
  "all",
  "alle",
  "gender",
  "genders",
  "geschlechter",
]);
const isGenderTag = (inner: string) => {
  const words = inner
    .toLowerCase()
    .split(/[\s/|,*.:-]+|\bund\b|\band\b/)
    .filter(Boolean);
  return words.length > 0 && words.every((word) => genderWords.has(word));
};

/** The title without gender tags such as (m/w/d), (w/m/d), (gn*) or Entwickler*in. */
export function plainTitle(title: string) {
  return title
    .replace(/[([]([^)\]]{1,30})[)\]]/g, (tag, inner: string) =>
      isGenderTag(inner) ? " " : tag,
    )
    .replace(
      /(^|[\s,–-])[mwfdx]\s*\/\s*[mwfdx](?:\s*\/\s*[mwfdxi])*\*?(?=$|[\s,])/gi,
      "$1",
    )
    .replace(/(\p{Ll})[*:_/]in(?:nen)?(?=$|[^\p{L}])/gu, "$1");
}

const legalForms = new Set([
  "gmbh",
  "mbh",
  "ag",
  "se",
  "kg",
  "kgaa",
  "ug",
  "haftungsbeschrankt",
  "ev",
  "eg",
  "ohg",
  "gbr",
  "co",
  "inc",
  "incorporated",
  "llc",
  "ltd",
  "limited",
  "plc",
  "corp",
  "corporation",
  "bv",
  "nv",
  "sa",
  "sas",
  "sarl",
  "spa",
  "ab",
  "oy",
  "pty",
  "lp",
  "llp",
  "deutschland",
  "germany",
]);

/** The company name without legal forms and a trailing country, such as GmbH & Co. KG. */
export function plainCompany(company: string) {
  const words = slug(
    company.replace(/\b(\p{L})\.\s?(\p{L})\.?(?=\s|$|,)/gu, "$1$2"),
  ).split("-");
  while (words.length > 1 && legalForms.has(words.at(-1)!)) words.pop();
  return words.join("-");
}

/** Company and title, the part of a job's identity that must match exactly. */
export function jobKey(company: string, title: string) {
  if (!company.trim() || !title.trim()) return "";
  const key = [plainCompany(company), slug(plainTitle(title))];
  return key.every(Boolean) ? key.join("|") : "";
}

export function atsRequisition(raw: string | null) {
  if (!raw || !URL.canParse(raw)) return;
  const url = new URL(raw);
  const [board, middle, id] = url.pathname.split("/").filter(Boolean);
  if (!board) return;
  if (["boards.greenhouse.io", "job-boards.greenhouse.io", "job-boards.eu.greenhouse.io"].includes(url.hostname) &&
    middle === "jobs" && /^\d+$/.test(id ?? "")) {
    return `greenhouse:${url.hostname.includes(".eu.") ? "eu:" : ""}${board}:${id}`;
  }
  if (["jobs.lever.co", "jobs.eu.lever.co"].includes(url.hostname) &&
    /^[a-f0-9-]{36}$/i.test(middle ?? "")) {
    return `lever:${url.hostname.includes(".eu.") ? "eu:" : ""}${board}:${middle.toLowerCase()}`;
  }
}

const nowhere =
  /^(?:remote|hybrid|home-?office|mobil(?:es-arbeiten)?|deutschland|germany|bundesweit|deutschlandweit|de|europe|europa|eu)$/;

/** City names only: no postal codes, regions after a comma, countries or remote markers. */
export function jobPlaces(places: string[]) {
  return new Set(
    places
      .map((place) =>
        slug(
          place
            .split(",")[0]
            .replace(/\b\d{4,5}\b/g, "")
            .replace(/\((?:remote|hybrid|home.?office)[^)]*\)/gi, ""),
        ),
      )
      .filter((place) => place && !nowhere.test(place)),
  );
}

const comparableDescription = (description: string) =>
  description.normalize("NFC").toLowerCase().replace(/\s+/gu, " ").trim();

/** Match copies with the same description and compatible locations. */
export function sameJob(
  places: string[],
  description: string,
  candidates: { id: number; places: string[]; description: string }[],
) {
  const text = comparableDescription(description);
  if (!text) return undefined;
  const wanted = jobPlaces(places);
  const matchingText = candidates
    .filter((candidate) => comparableDescription(candidate.description) === text)
    .map(({ id, places }) => ({ id, places: jobPlaces(places) }));
  const overlapping = matchingText.filter(({ places }) =>
    [...places].some((place) => wanted.has(place)),
  );
  if (overlapping.length === 1) return overlapping[0].id;
  if (matchingText.length === 1 && (!wanted.size || !matchingText[0].places.size))
    return matchingText[0].id;
}
