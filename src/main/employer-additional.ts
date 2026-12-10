import { load } from "cheerio";
import {
  address,
  german,
  jobPosting,
  published,
  result,
  string,
  strings,
  type EmployerFeed,
} from "./employer-feed.js";
import {
  eightfoldFeed,
  greenhouseFeed,
  smartRecruitersFeed,
  workdayFeed,
} from "./employer-platforms.js";

const serviceNow = "https://careers.servicenow.com";
const kuka = "https://www.kuka.com";

const serviceNowFeed: EmployerFeed = {
  pages: 15,
  async list(reader, page) {
    const $ = load(
      await reader.text(
        address(`${serviceNow}/jobs/`, {
          orderby: 0,
          pagesize: 20,
          page: page + 1,
          radius: 100,
          country: "Germany",
        }),
      ),
    );
    const cards = $(".card-job").toArray();
    if (!cards.length && !$("#results").length)
      throw new Error(
        "The source returned an unrecognized ServiceNow jobs page.",
      );
    const more = $('a[href*="page="]')
      .toArray()
      .some((node) => {
        const link = new URL($(node).attr("href")!, serviceNow);
        return (
          link.origin === serviceNow &&
          link.pathname === "/jobs/" &&
          link.searchParams.get("page") === String(page + 2)
        );
      });
    const jobs = cards.flatMap((card) => {
      const row = $(card);
      const link = row.find(".card-title a.js-view-job").first();
      const path = link.attr("href") || "";
      const id = /^\/jobs\/([^/]+)\//i.exec(path)?.[1];
      if (!id) return [];
      return [
        {
          id,
          title: link.text().trim(),
          url: new URL(path, serviceNow).href,
          places: row
            .find(".job-location-item")
            .map((_, item) => $(item).text().trim())
            .get(),
        },
      ];
    });
    return { jobs, more: jobs.length > 0 && more };
  },
  async detail(reader, job) {
    const html = await reader.text(job.url);
    const data = jobPosting(html);
    const description =
      string(data.description) ||
      load(html)("main article.cms-content").first().html() ||
      "";
    return {
      description,
      postedAt: published(data.datePosted),
      validThrough: published(data.validThrough),
      employment:
        typeof data.employmentType === "string"
          ? [data.employmentType]
          : strings(data.employmentType),
      workMode: string(data.jobLocationType),
    };
  },
};

const kukaFeed: EmployerFeed = {
  pages: 1,
  includeOlder: true,
  async list(reader) {
    const data = await reader.json(
      address(`${kuka}/en-de/api/job/getjobs`, {
        searchrootpath: "DCB6206EA76F4CCFAAC81F77D8E1FFC2",
        q: "",
        filters:
          "566D20CC38E347DCB896F0D8EA6A5F0D|F62D929300DE46BA8932E14D5F5A2894",
      }),
    );
    return result(
      data.items,
      (job) => {
        const [location, company, workMode] = strings(job.facetsTop);
        const parts = (location ?? "").split(",").map((part) => part.trim());
        if (!german(parts.at(-1))) return null;
        const url = string(job.href);
        if (!url) return null;
        return {
          id: string(job.item_id),
          title: string(job.headline),
          url: new URL(url, kuka).href,
          places: parts.slice(0, -1),
          company,
          workMode,
          postedAt: published(job.date),
          employment: strings(job.facetsBottom),
        };
      },
      false,
    );
  },
  async detail(reader, job) {
    const html = await reader.text(job.url);
    const data = jobPosting(html);
    const $ = load(html);
    const description =
      string(data.description) ||
      $(".mod-jobprofile__text")
        .toArray()
        .map((node) => $(node).html() || "")
        .join("\n\n");
    return { description, validThrough: published(data.validThrough) };
  },
};

export const additionalEmployerFeeds = {
  abb: workdayFeed("abb.wd3.myworkdayjobs.com", "abb", "External_Career_Page"),
  bosch: smartRecruitersFeed("BoschGroup"),
  celonis: greenhouseFeed("celonis"),
  databricks: greenhouseFeed("databricks"),
  jetbrains: greenhouseFeed("jetbrains"),
  kuka: kukaFeed,
  nvidia: eightfoldFeed("https://jobs.nvidia.com", "nvidia.com"),
  servicenow: serviceNowFeed,
  zeiss: workdayFeed(
    "zeissgroup.wd3.myworkdayjobs.com",
    "zeissgroup",
    "External",
  ),
} satisfies Record<string, EmployerFeed>;
