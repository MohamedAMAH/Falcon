import { load } from "cheerio";
import { germanPostingCity } from "../../../shared/places.js";
import {
  address,
  german,
  items,
  jobPosting,
  jsonObjectAt,
  jsonPost,
  parseJson,
  published,
  record,
  records,
  result,
  sections,
  string,
  strings,
  type EmployerFeed,
  type EmployerJob,
} from "./employer-feed.js";

const apple = "https://jobs.apple.com/en-us";
const google = "https://www.google.com/about/careers/applications/jobs/results";
const zalando = "https://jobs.zalando.com/en/jobs";
const materna = "https://karriere.materna.de/stellenmarkt";
const siemens = "https://jobs.siemens.com/en_US/externaljobs";
const deloitte = "https://job.deloitte.com";
const meta = "https://www.metacareers.com";
const kpmgBundle = "https://csbep-kpmg-prod.firebaseapp.com/build/";

function hydration(html: string) {
  const json = html.match(
    /window\.__staticRouterHydrationData\s*=\s*JSON\.parse\(("(?:[^"\\]|\\.)*")\)/s,
  )?.[1];
  return json
    ? record(record(parseJson(string(parseJson(json)))).loaderData)
    : {};
}

function flight(html: string) {
  return Array.from(
    html.matchAll(/self\.__next_f\.push\(\[1,("(?:[^"\\]|\\.)*")\]\)/g),
    ([, chunk]) => string(parseJson(chunk)),
  ).join("");
}

function ldDescription(html: string) {
  const ad = jobPosting(html);
  return {
    description: sections(
      ...[
        ad.description,
        ad.responsibilities,
        ad.qualifications,
        ad.preferredQualifications,
        ad.jobBenefits,
      ].flatMap((value) => (Array.isArray(value) ? strings(value) : [value])),
    ),
    postedAt: published(ad.datePosted),
    validThrough: published(ad.validThrough),
    employment:
      typeof ad.employmentType === "string"
        ? [ad.employmentType]
        : strings(ad.employmentType),
    workMode: string(ad.jobLocationType),
  };
}

function successFactors(
  base: string,
  search: string,
  size: number,
  label: string,
): EmployerFeed {
  return {
    pages: 45,
    dateOrdered: true,
    async list(reader, page) {
      const $ = load(
        await reader.text(
          address(new URL(search, base).href, {
            q: "",
            optionsFacetsDD_country: "DE",
            sortColumn: "referencedate",
            sortDirection: "desc",
            startrow: page * size,
            ...(label === "EY" && { locationsearch: "Germany" }),
          }),
        ),
      );
      const rows = $("tr.data-row").toArray();
      if (
        !rows.length &&
        !$(
          ".paginationLabel, #search-wrapper, form[action*='search'], .searchResultsShell",
        ).length
      )
        throw new Error("The source returned an unrecognized job listing.");
      const total = Number(
        $(".paginationLabel b").last().text().replace(/\D/g, ""),
      );
      return {
        more: rows.length >= size && (page + 1) * size < (total || Infinity),
        jobs: rows.flatMap((row) => {
          const link = $(row).find("a.jobTitle-link").first();
          const path = link.attr("href") || "";
          const id = path.match(/\/(\d+)\/?(?:\?|$)/)?.[1];
          const parts = $(row)
            .find(".jobLocation")
            .text()
            .split(",")
            .map((part) => part.trim());
          if (
            !id ||
            !link.text().trim() ||
            (parts.length > 1 &&
              parts.some((part) => /^[A-Z]{2}$/.test(part)) &&
              !parts.includes("DE"))
          )
            return [];
          return [
            {
              id,
              title: link.text().trim(),
              url: new URL(path, base).href,
              places: [parts[0]].filter(Boolean),
              postedAt: published($(row).find(".jobDate").text()),
            },
          ];
        }),
      };
    },
    async detail(reader, job) {
      const html = await reader.text(job.url);
      const $ = load(html);
      const organization = $('meta[itemprop="hiringOrganization"]').attr(
        "content",
      );
      const body = $('[itemprop="description"], .jobdescription')
        .first()
        .html();
      const countries = new Set<string>();
      const places = $('[itemprop="address"]')
        .toArray()
        .flatMap((node) => {
          const address = $(node);
          const locality =
            address.find('[itemprop="addressLocality"]').attr("content") ??
            address.find('[itemprop="addressLocality"]').text();
          const country =
            address.find('[itemprop="addressCountry"]').attr("content") ??
            address.find('[itemprop="addressCountry"]').text();
          if (country) countries.add(country);
          if (german(country) && locality) return [locality];
          const parts = address
            .text()
            .trim()
            .split(",")
            .map((part) => part.trim());
          return parts.some(german) && !german(parts[0]) ? [parts[0]] : [];
        });
      const structured = ldDescription(html);
      return {
        ...structured,
        description: body || structured.description,
        company: organization || label,
        places: places.length ? places : job.places,
        postedAt:
          published($('[data-careersite-propertyid="date"]').first().text()) ??
          job.postedAt,
        inGermany: !countries.size || [...countries].some(german),
      };
    },
  };
}

function selectedDescription(html: string) {
  const $ = load(html);
  return $("#section1__content").first().html() || "";
}

export const htmlFeeds = {
  apple: {
    pages: 15,
    dateOrdered: true,
    async list(reader, page) {
      const data = record(
        hydration(
          await reader.text(
            address(`${apple}/search`, {
              location: "germany-DEU",
              page: page + 1,
            }),
          ),
        ).search,
      );
      return result(
        data.searchResults,
        (job) => {
          const locations = records(job.locations).filter(
            (value) => german(value.countryID) || german(value.countryName),
          );
          if (!locations.length) return null;
          const id = string(job.positionId);
          return {
            id,
            url: `${apple}/details/${encodeURIComponent(id)}`,
            title: string(job.postingTitle),
            places: locations
              .filter((place) => place.level !== 1)
              .map((place) => string(place.city || place.name)),
            workMode: job.homeOffice ? "remote" : "",
            postedAt: published(job.postDateInGMT),
          };
        },
        items(data.searchResults).length >= 20 &&
          (page + 1) * 20 < (Number(data.totalRecords) || Infinity),
      );
    },
    async detail(reader, job) {
      const data = record(
        record(hydration(await reader.text(job.url)).jobDetails).jobsData,
      );
      return {
        description: sections(
          data.jobSummary,
          data.description,
          data.responsibilities,
          data.minimumQualifications &&
            `Minimum qualifications\n${data.minimumQualifications}`,
          data.preferredQualifications &&
            `Preferred qualifications\n${data.preferredQualifications}`,
        ),
      };
    },
  },
  google: {
    pages: 15,
    async list(reader, page) {
      const html = await reader.text(
        address(google, { location: "Germany", page: page + 1 }),
      );
      const block = html.match(
        /AF_initDataCallback\(\{key: 'ds:1', hash: '\d+', data:(.*?), sideChannel: \{\}\}\);/s,
      )?.[1];
      if (!block)
        throw new Error(
          "The source returned an unrecognized Google jobs page.",
        );
      const [jobs, , total] = items(parseJson(block));
      if (!Array.isArray(jobs))
        throw new Error(
          "The source returned an unrecognized Google jobs page.",
        );
      const rows = jobs.flatMap((value): EmployerJob[] => {
        const job = items(value);
        const locations = items(job[9])
          .map(items)
          .filter((place) => german(place[5]));
        const id = string(job[0]);
        const title = string(job[1]);
        if (!id || !title || !locations.length) return [];
        return [
          {
            id,
            title,
            url: `${google}/${encodeURIComponent(id)}`,
            company: string(job[7]),
            places: locations.map((place) => string(place[2])),
            postedAt: published(items(job[12])[0]),
            description: sections(
              items(job[10])[1],
              items(job[3])[1],
              items(job[4])[1],
            ),
          },
        ];
      });
      return {
        jobs: rows,
        more:
          jobs.length >= 20 && (page + 1) * 20 < (Number(total) || Infinity),
      };
    },
  },
  zalando: {
    pages: 30,
    async list(reader, page) {
      const data = flight(
        await reader.text(
          address(zalando, { location: "Germany", page: page + 1 }),
        ),
      );
      const listing = jsonObjectAt(data, data.indexOf('{"data":['));
      return result(
        listing.data,
        (job) => {
          const locations = strings(job.offices)
            .map((office) => office.split(" - ").at(-1) || "")
            .filter((office) => german(office) || germanPostingCity(office));
          if (!locations.length) return null;
          const id = string(job.id);
          return {
            id,
            title: string(job.title),
            url: `${zalando}/${encodeURIComponent(id)}`,
            company: string(job.entity),
            places: locations,
            workMode: locations.some(german)
              ? "remote"
              : strings(job.offices).includes("Remote Work")
                ? "hybrid"
                : "",
            postedAt: published(job.updated_at),
            employment: [string(job.experience_level)],
          };
        },
        Boolean(listing.next),
      );
    },
    async detail(reader, job) {
      const data = flight(await reader.text(job.url));
      const marker = data.indexOf('"job":{');
      const detail =
        marker < 0 ? {} : jsonObjectAt(data, marker + '"job":'.length);
      const content = string(detail.content);
      const ref = /^\$([a-f0-9]+)$/i.exec(content);
      if (!ref) return { description: content };
      const header = new RegExp(`(?:^|\\n)${ref[1]}:T([a-f0-9]+),`, "i").exec(
        data,
      );
      return {
        description: header
          ? Buffer.from(data.slice(header.index + header[0].length))
              .subarray(0, parseInt(header[1], 16))
              .toString("utf8")
          : "",
      };
    },
  },
  atos: successFactors("https://jobs.atos.net", "/search/", 25, "Atos"),
  ey: successFactors("https://careers.ey.com", "/ey/search/", 25, "EY"),
  deloitte: {
    pages: 120,
    async list(reader, page) {
      const $ = load(
        await reader.text(address(`${deloitte}/search`, { page: page + 1 })),
      );
      const listing = $("li.job-list-item-josi").toArray();
      if (!listing.length && !$('form[action*="search"], .job-list').length)
        throw new Error(
          "The source returned an unrecognized Deloitte jobs page.",
        );
      return {
        more: Boolean($(`a[href="/search?page=${page + 2}"]`).length),
        jobs: listing.flatMap((node) => {
          const row = $(node);
          const link = row.find("h2 a, h3 a").first();
          const id = row
            .find("[data-favorite-job-id]")
            .first()
            .attr("data-favorite-job-id");
          const path = link.attr("href");
          const places = row
            .find('a[href^="/search?city="]')
            .map((_, city) => $(city).text().trim())
            .get()
            .filter((city) => germanPostingCity(city));
          if (!id || !path || !places.length) return [];
          return [
            {
              id,
              url: new URL(path, deloitte).href,
              title: link.text().trim(),
              places,
              employment: row
                .find('a[href^="/search?jobtypecluster="]')
                .map((_, level) => $(level).text())
                .get(),
            },
          ];
        }),
      };
    },
    async detail(reader, job) {
      return ldDescription(await reader.text(job.url));
    },
  },
  materna: {
    pages: 30,
    async list(reader, page) {
      const $ = load(
        await reader.text(
          address(`${materna}/stellenangebote.html`, { start: page * 10 }),
        ),
      );
      const listing = $(".joboffer_container").toArray();
      if (!listing.length && !$(".joboffer, #content, main").length)
        throw new Error(
          "The source returned an unrecognized Materna jobs page.",
        );
      return {
        more: listing.length >= 10,
        jobs: listing.flatMap((node) => {
          const row = $(node);
          const link = row.find('a[href*="/stellenmarkt/"]').first();
          const path = link.attr("href") || "";
          const id = path.match(/\/stellenmarkt\/([^/]+)\.html/)?.[1];
          if (!id) return [];
          const places = row
            .find(".joboffer_informations.joboffer_box")
            .first()
            .text()
            .split(",");
          return [
            {
              id,
              title: link.text().trim(),
              url: new URL(path, materna).href,
              company: row.find(".abteilung").first().text().trim(),
              places: places.filter(
                (part) => !/home.?office|remote|mobil/i.test(part),
              ),
              workMode: places.find((part) =>
                /home.?office|remote|mobil/i.test(part),
              ),
            },
          ];
        }),
      };
    },
    async detail(reader, job) {
      return ldDescription(await reader.text(job.url));
    },
  },
  siemens: {
    pages: 120,
    async list(reader, page) {
      const $ = load(
        await reader.text(
          address(`${siemens}/SearchJobs/`, {
            "3_277_3": '["812132"]',
            "3_277_3_format": 17546,
            folderRecordsPerPage: 6,
            folderSort: "postedDate",
            folderSortDirection: "DESC",
            folderOffset: page * 6,
          }),
        ),
      );
      const listing = $("article.article--result").toArray();
      if (
        !listing.length &&
        !$('form[action*="SearchJobs"], .article--no-results').length
      )
        throw new Error(
          "The source returned an unrecognized Siemens jobs page.",
        );
      return {
        more: listing.length >= 6,
        jobs: listing.flatMap((node) => {
          const row = $(node);
          const link = row.find('a[href*="/JobDetail/"]').first();
          const id = link.attr("href")?.match(/\/JobDetail\/(\d+)/)?.[1];
          if (!id) return [];
          return [
            {
              id,
              url: `${siemens}/JobDetail/${id}`,
              title: link.text().trim(),
              places: german(row.find(".list-item-jobCountry").text())
                ? [row.find(".list-item-jobCity").text()]
                : [],
            },
          ];
        }),
      };
    },
    async detail(reader, job) {
      const html = await reader.text(job.url);
      const $ = load(html);
      const fields = new Map<string, { text: string; locations: string[] }>();
      $('[class$="field__label"]').each((_, node) => {
        const field = $(node).next();
        fields.set($(node).text().trim(), {
          text: field.text().trim(),
          locations: field
            .find("li")
            .map((_, item) => $(item).text().trim())
            .get(),
        });
      });
      const facts = fields.get("Location(s)")?.locations ?? [];
      const places = facts
        .filter((value) => german(value.split(" - ").at(-1)))
        .map((value) => value.split(" - ")[0]);
      const structured = ldDescription(html);
      return {
        ...structured,
        description: selectedDescription(html) || structured.description,
        workMode: fields.get("Work mode")?.text,
        postedAt: published(fields.get("Posted since")?.text),
        employment: [
          fields.get("Experience level")?.text ?? "",
          fields.get("Job type")?.text ?? "",
        ],
        places,
        inGermany: !facts.length || !!places.length,
      };
    },
  },
  pwc: {
    async detail(
      reader: Parameters<NonNullable<EmployerFeed["detail"]>>[0],
      job: EmployerJob,
    ) {
      const html = await reader.text(job.url);
      const start = "phApp.ddo = ";
      const index = html.indexOf(start);
      const data = index < 0 ? {} : jsonObjectAt(html, index + start.length);
      const detail = record(record(record(data.jobDetail).data).job);
      return {
        ...ldDescription(html),
        description:
          string(detail.description) || ldDescription(html).description,
      };
    },
  },
  kpmg: {
    pages: 20,
    dateOrdered: true,
    async list(reader, page) {
      const config = await reader.text(kpmgBundle + "csb.esm.js");
      const chunk = config.match(/from\s*["']\.\/(p-[\w-]+\.js)["']/)?.[1];
      const bundle = /apiKey:/.test(config)
        ? config
        : chunk
          ? await reader.text(kpmgBundle + chunk)
          : "";
      const publicKey = bundle.match(/apiKey:\s*["'](pk_[^"']+)["']/)?.[1];
      if (!publicKey)
        throw new Error(
          "The source could not read KPMG’s public job search configuration.",
        );
      const size = 100;
      const data = await reader.json(
        "https://production.api.recruiting-solutions.org/search",
        jsonPost(
          {
            count: true,
            filter: "isActive eq true and isInternal eq false",
            search: "*",
            orderby: "datePosted desc",
            skip: page * size,
            top: size,
          },
          { customerId: "kpmg-prod", "x-api-key": publicKey },
        ),
      );
      return result(
        data.value,
        (job) => {
          const places = records(job.addresses)
            .filter((location) => german(location.country))
            .map((location) => string(location.city));
          if (!places.length) return null;
          const id = string(job.jobId);
          return {
            id,
            title: string(job.title),
            places,
            company: string(record(job.hiringOrganisation).name),
            url:
              string(job.link) ||
              `https://jobs.kpmg.de/job-invite/${encodeURIComponent(id)}/?locale=de_DE`,
            description: sections(job.description, job.tasks, job.profile),
            postedAt: published(job.datePosted),
            employment: [...strings(job.jobTypes), string(job.workHours)],
          };
        },
        items(data.value).length >= size &&
          (page + 1) * size < (Number(data["@odata.count"]) || Infinity),
      );
    },
  },
  meta: {
    pages: 1,
    async list(reader) {
      const page = await reader.text(`${meta}/jobsearch/`);
      const token = page.match(/"LSD",\[\],\{"token":"([^"]+)"/)?.[1];
      const query = "CareersJobSearchResultsDataQuery";
      if (!token)
        throw new Error(
          "The source could not read Meta’s public careers search.",
        );
      const response = await reader.text(`${meta}/graphql`, {
        method: "POST",
        headers: { "x-fb-lsd": token },
        body: new URLSearchParams({
          lsd: token,
          fb_api_req_friendly_name: query,
          doc_id: "27506805582236862",
          variables: JSON.stringify({
            search_input: {
              q: null,
              divisions: [],
              offices: [],
              roles: [],
              leadership_levels: [],
              saved_jobs: [],
              saved_searches: [],
              sub_teams: [],
              teams: [],
              is_leadership: false,
              is_remote_only: false,
              sort_by_new: false,
              results_per_page: null,
            },
            isLoggedIn: false,
          }),
        }),
      });
      const data = record(
        record(parseJson(response.replace(/^for \(;;\);/, ""))).data,
      );
      return result(
        record(data.job_search_with_featured_jobs).all_jobs,
        (job) => {
          const locations = strings(job.locations)
            .map((location) => location.split(",").map((part) => part.trim()))
            .filter((parts) => german(parts.at(-1)));
          if (!locations.length) return null;
          const id = string(job.id);
          return {
            id,
            url: `${meta}/jobs/${encodeURIComponent(id)}/`,
            title: string(job.title),
            places: locations
              .map(([city]) => city)
              .filter((city) => !/^remote$/i.test(city)),
            workMode: locations.some(([city]) => /^remote$/i.test(city))
              ? "remote"
              : "",
          };
        },
        false,
      );
    },
    async detail(reader, job) {
      return ldDescription(await reader.text(job.url));
    },
  },
} satisfies { pwc: Pick<EmployerFeed, "detail"> } & Record<
  string,
  EmployerFeed | Pick<EmployerFeed, "detail">
>;
