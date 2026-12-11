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

const kuka = "https://www.kuka.com";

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
  zeiss: workdayFeed(
    "zeissgroup.wd3.myworkdayjobs.com",
    "zeissgroup",
    "External",
  ),
} satisfies Record<string, EmployerFeed>;
