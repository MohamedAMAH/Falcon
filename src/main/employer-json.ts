import {
  address,
  german,
  items,
  jsonPost,
  parseJson,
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
import {
  eightfoldFeed,
  smartRecruitersFeed,
  workdayFeed,
} from "./employer-platforms.js";

const amazon = "https://www.amazon.jobs";
const pwc = "https://jobs.pwc.de";
const uber = "https://jobs.uber.com";
const ibmFields = [
  "title",
  "url",
  "body",
  "dcdate",
  ...[5, 8, 17, 18, 19, 20].map(
    (id) => `field_keyword_${String(id).padStart(2, "0")}`,
  ),
];

function suffixCities(values: string[]) {
  return values.flatMap((location) => {
    const parts = location.split(",").map((part) => part.trim());
    return german(parts.at(-1)) ? [parts.slice(0, -1).join(", ")] : [];
  });
}

export const jsonFeeds = {
  amazon: {
    pages: 20,
    async list(reader, page) {
      const size = 100;
      const data = await reader.json(
        address(`${amazon}/en/search.json`, {
          "normalized_country_code[]": "DEU",
          result_limit: size,
          offset: page * size,
          sort: "recent",
        }),
      );
      return result(
        data.jobs,
        (job) => {
          const locations = items(job.locations)
            .flatMap((value) => {
              try {
                return [
                  record(typeof value === "string" ? parseJson(value) : value),
                ];
              } catch {
                return [];
              }
            })
            .filter(
              (place) =>
                german(place.countryIso3a) ||
                german(place.normalizedCountryCode),
            );
          if (!locations.length && !german(job.country_code)) return null;
          const id = string(job.id_icims || job.id);
          const description = sections(
            job.description,
            job.basic_qualifications &&
              `Basic qualifications\n${job.basic_qualifications}`,
            job.preferred_qualifications &&
              `Preferred qualifications\n${job.preferred_qualifications}`,
          );
          return {
            id,
            url: new URL(
              string(job.job_path) || `/en/jobs/${encodeURIComponent(id)}`,
              amazon,
            ).href,
            title: string(job.title),
            company:
              job.business_category === "aws"
                ? "Amazon Web Services"
                : "Amazon",
            places: locations.length
              ? locations.map((place) =>
                  string(place.normalizedCityName || place.city),
                )
              : [string(job.city)],
            workMode: locations.some((place) =>
              /^(?:virtual|remote)$/i.test(string(place.type)),
            )
              ? "remote"
              : "",
            postedAt: published(job.posted_date),
            description,
            employment: [string(job.job_schedule_type)],
          };
        },
        items(data.jobs).length >= size &&
          (page + 1) * size < (Number(data.hits) || Infinity),
      );
    },
  },
  accenture: workdayFeed(
    "accenture.wd103.myworkdayjobs.com",
    "accenture",
    "AccentureCareers",
  ),
  capgemini: {
    pages: 10,
    async list(reader, page) {
      const size = 100;
      const data = await reader.json(
        address(
          "https://cg-job-search-microservices.azurewebsites.net/api/job-search",
          {
            country_code: "de-de",
            page: page + 1,
            size,
          },
        ),
      );
      return result(
        data.data,
        (job) => ({
          id: string(job.ref || job.id),
          url: string(job.apply_job_url),
          title: string(job.title),
          company: string(job.brand),
          places: string(job.location)
            .split(/[,;]/)
            .filter((part) => !/remote|home.?office/i.test(part)),
          workMode: string(job.location).match(/remote|home.?office/i)?.[0],
          description: string(job.description),
          postedAt: published(job.indexed_at),
          employment: [string(job.contract_type)],
        }),
        items(data.data).length >= size &&
          (page + 1) * size < (Number(data.count) || Infinity),
      );
    },
  },
  sap: smartRecruitersFeed("SAPITBusinessSysteme"),
  microsoft: eightfoldFeed(
    "https://apply.careers.microsoft.com",
    "microsoft.com",
  ),
  ibm: {
    pages: 10,
    async list(reader, page) {
      const size = 50;
      const data = record(
        (
          await reader.json(
            "https://www-api.ibm.com/search/api/v2",
            jsonPost({
              appId: "careers",
              scopes: ["careers2"],
              query: { bool: { must: [] } },
              post_filter: { term: { field_keyword_05: "Germany" } },
              size,
              from: page * size,
              lang: "zz",
              sm: { query: "", lang: "zz" },
              _source: ibmFields,
            }),
          )
        ).hits,
      );
      return result(
        data.hits,
        (row) => {
          const job = record(row._source);
          const id = string(job.url).match(/[?&]jobId=(\d+)/)?.[1];
          if (!id || !german(job.field_keyword_05)) return null;
          const places = regions(job.field_keyword_19).flatMap((part) => {
            const city = part.match(/^(.+),\s*DE$/)?.[1];
            return city
              ? [city]
              : /,|multiple cities/i.test(part)
                ? []
                : [part];
          });
          const body = string(job.body);
          const facts = ibmFields
            .slice(4, -1)
            .map((key) => string(job[key]))
            .filter(Boolean)
            .join(" ");
          const start = facts ? body.lastIndexOf(facts) : -1;
          return {
            id,
            title: string(job.title),
            url: `https://careers.ibm.com/careers/JobDetail?jobId=${id}`,
            places,
            description: start < 0 ? body : body.slice(0, start),
            workMode: string(job.field_keyword_17),
            postedAt: published(job.dcdate),
            employment: [string(job.field_keyword_18)],
          };
        },
        items(data.hits).length >= size &&
          (page + 1) * size < (Number(record(data.total).value) || Infinity),
      );
    },
  },
  pwc: {
    pages: 20,
    async list(reader, page) {
      const size = 100;
      const data = record(
        (
          await reader.json(
            `${pwc}/widgets`,
            jsonPost({
              lang: "en_de",
              deviceType: "desktop",
              country: "de",
              pageName: "search-results",
              ddoKey: "refineSearch",
              from: page * size,
              size,
              jobs: true,
              counts: true,
              all_fields: ["category", "country", "city"],
              siteType: "external",
              keywords: "",
              global: true,
              selected_fields: {},
              locationData: {},
              sortBy: "",
              subsearch: "",
              clearAll: false,
              jdsource: "facets",
              isSliderEnable: false,
              pageId: "page20",
            }),
          )
        ).refineSearch,
      );
      const jobs = record(data.data).jobs;
      return result(
        jobs,
        (job) => {
          const places = suffixCities(
            strings(job.multi_location).length
              ? strings(job.multi_location)
              : [string(job.location)],
          );
          if (!places.length) return null;
          const id = string(job.jobId);
          return {
            id,
            title: string(job.title),
            url: `${pwc}/de/en/job/${encodeURIComponent(id)}`,
            places,
            employment: [string(job.type || job.timeType)],
            postedAt: published(job.postedDate),
          };
        },
        items(jobs).length >= size &&
          (page + 1) * size < (Number(data.totalHits) || Infinity),
      );
    },
  },
  uber: {
    pages: 10,
    async list(reader, page) {
      const data = await reader.json(
        address(`${uber}/api/jobs/search/`, {
          location: "Berlin",
          page: page + 1,
        }),
      );
      return result(
        data.jobs,
        (job) => {
          const locations = records(job.Locations).filter((place) =>
            german(place.Country),
          );
          if (!locations.length) return null;
          const id = string(job.Id);
          return {
            id,
            title: string(job.Title),
            url: new URL(
              string(records(job.Urls)[0]?.Url) ||
                `/en/jobs/${encodeURIComponent(id)}/`,
              uber,
            ).href,
            places: locations.map((place) => string(place.City)),
            workMode: job.Remote ? "remote" : "",
            description: string(job.Description),
            postedAt: published(job.DisplayDate),
            employment: [string(job.ContractType), string(job.WorkPattern)],
          };
        },
        page + 1 < (Number(data.totalPages) || 1),
      );
    },
  },
} satisfies Record<string, EmployerFeed>;
