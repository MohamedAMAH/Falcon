import { germanPostingCity } from "../../../shared/places.js";
import {
  address,
  german,
  items,
  jsonPost,
  published,
  record,
  records,
  regions,
  result,
  sections,
  string,
  strings,
  type EmployerFeed,
} from "./employer-feed.js";

const germanyFacet = "dcc5b7608d8644b3a93716604e78e995";
const day = 86_400_000;

function germanOffice(value: string) {
  if (german(value)) return "Deutschland";
  const parts = value.split(/\s*[,]\s*|\s+-\s+/);
  if (parts.some(german) || /\bgermany\b/i.test(value)) {
    return parts.map(germanPostingCity).find(Boolean) ?? "Deutschland";
  }
  if (parts.length === 1) return germanPostingCity(value);
}

export function workdayFeed(
  host: string,
  tenant: string,
  site: string,
): EmployerFeed {
  const base = `https://${host}`;
  const api = `${base}/wday/cxs/${tenant}/${site}`;
  return {
    pages: 40,
    async list(reader, page) {
      const size = 20;
      const data = await reader.json(
        `${api}/jobs`,
        jsonPost({
          appliedFacets: { locationCountry: [germanyFacet] },
          limit: size,
          offset: page * size,
          searchText: "",
        }),
      );
      return result(
        data.jobPostings,
        (job) => {
          const path = string(job.externalPath);
          if (!path.startsWith("/job/")) return null;
          const time = string(job.postedOn);
          const age = /today/i.test(time)
            ? 0
            : /yesterday/i.test(time)
              ? 1
              : Number(time.match(/\d+/)?.[0]);
          const date =
            Number.isFinite(age) && !time.includes("+")
              ? new Date(reader.searchStart - age * day)
                  .toISOString()
                  .slice(0, 10)
              : null;
          const location = string(job.locationsText);
          const city = germanOffice(location);
          return {
            id: path.split("_").at(-1) || path,
            title: string(job.title),
            url: `${base}/en-US/${site}${path}`,
            detail: api + path,
            places: city ? [city] : [],
            workMode: /remote/i.test(location) ? "remote" : "",
            postedAt: date ? `${date}T00:00:00.000Z` : null,
          };
        },
        items(data.jobPostings).length >= size &&
          (page + 1) * size < (Number(data.total) || Infinity),
      );
    },
    async detail(reader, job) {
      const detail = record((await reader.json(job.detail!)).jobPostingInfo);
      const locations = [
        string(detail.location),
        ...strings(detail.additionalLocations),
      ].filter(Boolean);
      const places = locations
        .map((place) => germanOffice(place) ?? germanPostingCity(place))
        .filter((value): value is string => Boolean(value));
      return {
        description: string(detail.jobDescription),
        workMode: string(detail.remoteType),
        places,
        inGermany:
          !locations.length ||
          Boolean(places.length) ||
          Boolean(job.places?.length),
        employment: [string(detail.timeType)],
        postedAt: published(detail.startDate) ?? job.postedAt,
      };
    },
  };
}

export function smartRecruitersFeed(tenant: string): EmployerFeed {
  const api = `https://api.smartrecruiters.com/v1/companies/${tenant}/postings`;
  return {
    pages: 25,
    dateOrdered: true,
    async list(reader, page) {
      const limit = 100;
      const data = await reader.json(
        address(api, { country: "de", limit, offset: page * limit }),
      );
      return result(
        data.content,
        (job) => {
          const location = record(job.location);
          if (!german(location.country)) return null;
          const id = encodeURIComponent(string(job.id));
          const company = records(job.customField).find(
            (field) => field.fieldLabel === "Company",
          );
          return {
            id: string(job.id),
            url: `https://jobs.smartrecruiters.com/${tenant}/${id}`,
            detail: `${api}/${id}`,
            title: string(job.name),
            company: string(company?.valueLabel || record(job.company).name),
            places: regions(location.city),
            workMode: location.remote
              ? "remote"
              : location.hybrid
                ? "hybrid"
                : "",
            postedAt: published(job.releasedDate),
            employment: [string(record(job.typeOfEmployment).label)],
          };
        },
        items(data.content).length >= limit &&
          (page + 1) * limit < (Number(data.totalFound) || Infinity),
      );
    },
    async detail(reader, job) {
      const ad = record((await reader.json(job.detail!)).jobAd);
      return {
        description: sections(
          ...Object.values(record(ad.sections)).map((value) => {
            const section = record(value);
            return section.text ? sections(section.title, section.text) : "";
          }),
        ),
      };
    },
  };
}

export function greenhouseFeed(board: string): EmployerFeed {
  const api = `https://boards-api.greenhouse.io/v1/boards/${board}/jobs`;
  return {
    pages: 1,
    includeOlder: true,
    async list(reader) {
      const data = await reader.json(api);
      return result(
        data.jobs,
        (job) => {
          const locations = regions(record(job.location).name);
          const places = locations
            .map(germanOffice)
            .filter((value): value is string => Boolean(value));
          if (!places.length) return null;
          const employment = records(job.metadata).flatMap(({ name, value }) =>
            /employment type|job type/i.test(string(name))
              ? [string(value)]
              : [],
          );
          return {
            id: string(job.id),
            title: string(job.title),
            url: string(job.absolute_url),
            detail: `${api}/${encodeURIComponent(string(job.id))}`,
            places,
            workMode: locations.some(
              (location) => /remote/i.test(location) && germanOffice(location),
            )
              ? "remote"
              : "",
            postedAt: published(job.first_published),
            validThrough: published(job.application_deadline),
            version: published(job.updated_at) ?? undefined,
            employment,
          };
        },
        false,
      );
    },
    async detail(reader, job) {
      const detail = await reader.json(job.detail!);
      // Greenhouse returns an HTML document encoded as HTML entities.
      const content = string(detail.content);
      const description = content.replace(
        /&(?:lt|gt|quot|apos|amp|#39);/g,
        (entity) =>
          ({
            "&lt;": "<",
            "&gt;": ">",
            "&quot;": '"',
            "&apos;": "'",
            "&#39;": "'",
            "&amp;": "&",
          })[entity] ?? entity,
      );
      return {
        description,
        validThrough: published(detail.application_deadline),
      };
    },
  };
}

export function eightfoldFeed(base: string, domain: string): EmployerFeed {
  return {
    pages: 30,
    async list(reader, page) {
      const size = 10;
      const data = record(
        (
          await reader.json(
            address(`${base}/api/pcsx/search`, {
              domain,
              query: "",
              location: "Germany",
              start: page * size,
              num: size,
            }),
          )
        ).data,
      );
      return result(
        data.positions,
        (job) => {
          const locations = strings(job.locations);
          const listedCountries = strings(job.standardizedLocations);
          const places = locations
            .map(germanOffice)
            .filter((value): value is string => Boolean(value));
          if (!places.length && !listedCountries.some(german)) return null;
          const id = string(job.id);
          return {
            id,
            url: new URL(
              string(job.positionUrl) ||
                `/careers/job/${encodeURIComponent(id)}`,
              base,
            ).href,
            title: string(job.name),
            places,
            workMode:
              string(job.workLocationOption) ||
              (locations.some(
                (place) => /remote/i.test(place) && germanOffice(place),
              )
                ? "remote"
                : ""),
            postedAt: published(job.postedTs),
            detail: address(`${base}/api/pcsx/position_details`, {
              position_id: id,
              domain,
              hl: "en",
            }),
          };
        },
        items(data.positions).length >= size &&
          (page + 1) * size < (Number(data.count) || Infinity),
      );
    },
    async detail(reader, job) {
      const data = record((await reader.json(job.detail!)).data);
      return {
        description: string(data.jobDescription),
        workMode:
          string(data.workLocationOption) ||
          strings(data.efcustomTextWorkSite).join(" "),
        employment: [
          ...strings(data.efcustomTextEmploymentType),
          ...strings(data.efcustomTextTimeType),
          string(data.efcustomTextTimeType),
        ],
      };
    },
  };
}
