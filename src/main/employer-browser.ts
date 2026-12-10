import { connectNeo } from "./browser.js";

type BrowserEmployer = "uber" | "servicenow";
const origins: Record<BrowserEmployer, string> = {
  uber: "https://jobs.uber.com",
  servicenow: "https://careers.servicenow.com",
};

export function canReadEmployerInBrowser(id: string): id is BrowserEmployer {
  return id === "uber" || id === "servicenow";
}

function readPublicCareersPage(origin: string) {
  if (location.origin !== origin) return "";
  if (location.origin === "https://jobs.uber.com") {
    return (
      document.querySelector("pre")?.textContent?.trim() ??
      document.body.innerText.trim()
    );
  }
  if (/^\/jobs\/?$/.test(location.pathname)) {
    const cards = Array.from(document.querySelectorAll(".card-job"));
    if (!cards.length && !document.querySelector("#results")) return "";
    const pages = Array.from(
      document.querySelectorAll<HTMLAnchorElement>('a[href*="page="]'),
    ).filter((link) => new URL(link.href).origin === origin);
    return `<div id="results">${[...cards, ...pages].map((node) => node.outerHTML).join("")}</div>`;
  }
  return Array.from(
    document.querySelectorAll(
      'script[type="application/ld+json"], main article.cms-content',
    ),
  )
    .map((node) => node.outerHTML)
    .join("");
}

export function employerBrowser(employer: BrowserEmployer) {
  const origin = origins[employer];
  let call: Awaited<ReturnType<typeof connectNeo>> | undefined;
  let tab: number | undefined;
  return {
    async read(url: string) {
      if (new URL(url).origin !== origin)
        throw new Error("The source redirected outside its careers site.");
      try {
        if (!call) {
          call = await connectNeo(undefined, 20_000);
          await call("name_session", {
            name: `Falcon ${employer === "uber" ? "Uber" : "ServiceNow"} jobs`,
            category: "research",
            summary: "Read public careers listings",
          });
          await call("tabs", { action: "list" });
        }
        const answer = (await call("run", {
          code: `
            const page = ${tab === undefined ? `await browser.open(${JSON.stringify(url)})` : `browser.page(${tab})`};
            const owned = (await browser.pages.list()).find(item => item.pageId === page.id);
            if (owned?.ownership !== "mine") throw new Error("The careers tab is no longer available.");
            ${tab === undefined ? "" : `await page.goto(${JSON.stringify(url)});`}
            const result = await page.evaluateInPage(${readPublicCareersPage.toString()}, ${JSON.stringify(origin)});
            return { page: page.id, text: typeof result.value === "string" && result.value.length <= 110000 ? result.value : "" };
          `,
          maxChars: 150_000,
        })) as
          | { ok?: boolean; value?: { page?: number; text?: string } }
          | undefined;
        if (typeof answer?.value?.page === "number") tab = answer.value.page;
        if (!answer?.ok || !answer.value?.text)
          throw new Error("Careers content was unavailable.");
        return answer.value.text;
      } catch {
        throw new Error(
          "The source requires a public careers page that BrowserOS Neo could not read.",
        );
      }
    },
    async close() {
      if (!call || tab === undefined) return;
      try {
        const reply = (await call("tabs", { action: "list" })) as {
          pages?: { page: number; ownership: string }[];
        };
        if (
          reply.pages?.some(
            (page) => page.page === tab && page.ownership === "mine",
          )
        )
          await call("tabs", { action: "close", page: tab });
      } catch {
        // A tab the user took over should stay open.
      }
    },
  };
}
