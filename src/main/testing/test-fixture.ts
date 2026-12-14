import { readFile } from "node:fs/promises";
import type { Posting, SessionResult } from "../../shared/types.js";
import type { SessionRunner } from "../integrations/models/subscription.js";
import type { Transport } from "../integrations/job-sources/sources.js";

export async function loadTestFixture(path: string) {
  const jobs = JSON.parse(await readFile(path, "utf8")) as Posting[];
  const xing = jobs.filter((job) => job.source === "xing");
  const xingPage = (state: Record<string, unknown>) =>
    new Response(
      `<script>window.crate=${JSON.stringify({ serverData: { APOLLO_STATE: state } }).replaceAll("<", "\\u003c")}</script>`,
    );
  const transport: Transport = async (url) => {
    const href = new URL(
      typeof url === "string" ? url : url instanceof URL ? url.href : url.url,
    );
    if (
      href.hostname === "www.arbeitnow.com" &&
      href.pathname === "/api/job-board-api"
    ) {
      return Response.json({
        links: {},
        data: jobs
          .filter((job) => job.source !== "xing")
          .map((job) => ({
            slug: job.externalId,
            title: job.title,
            company_name: job.company,
            url: job.url,
            description: job.description,
            location: job.places.join(", "),
            created_at: job.postedAt ? Date.parse(job.postedAt) / 1000 : null,
            job_types: [job.opportunity],
          })),
      });
    }
    if (href.hostname === "www.xing.com") {
      if (href.pathname === "/jobs/search/ki") {
        const records = xing.map(
          (job) => [`VisibleJob:${job.externalId}.fixture`, job] as const,
        );
        return xingPage({
          ROOT_QUERY: {
            "jobSearchByQuery({})": {
              total: records.length,
              collection: records.map(([ref]) => ({
                jobDetail: { __ref: ref },
              })),
            },
          },
          ...Object.fromEntries(
            records.map(([ref, job]) => [
              ref,
              {
                id: `${job.externalId}.fixture`,
                url: job.url,
                title: job.title,
                companyInfo: { companyNameOverride: job.company },
                locations: job.places.map((city) => ({ city })),
                employmentType: { localizationValue: job.opportunity },
                application: { applyUrl: job.route },
                refreshedAt: job.postedAt,
              },
            ]),
          ),
        });
      }
      const job = xing.find(
        ({ url }) => new URL(url).pathname === href.pathname,
      );
      if (job)
        return xingPage({
          [`VisibleJob:${job.externalId}.fixture`]: {
            description: { content: job.description },
          },
        });
      return new Response("", { status: 404 });
    }
    if (href.hostname === "www.stellenwerk.de") {
      if (href.pathname === "/standorte")
        return new Response(
          '<div class="grid"><a data-button-root href="/dortmund">Dortmund</a></div>',
        );
      if (href.pathname === "/dortmund/__data.json")
        return Response.json({
          nodes: [
            {
              data: [
                { portal: 1, jobs: 2, pagination: 3 },
                "dortmund",
                [],
                { start: 4, limit: 5, total: 4 },
                0,
                10,
              ],
            },
          ],
        });
    }
    if (href.hostname === "jobs.example.com" && href.pathname === "/apply")
      return new Response(
        '<form action="/apply"><label for="pay">Expected gross earnings per year</label><input id="pay" required></form>',
      );
    if (href.hostname === "jobs.example.com")
      return new Response(
        '<h1>Fixture posting</h1><a href="/apply">Apply now</a>',
      );
    throw new Error("The desktop fixture has no matching request.");
  };
  const runner: SessionRunner = async (
    { provider, models },
    prompt,
    schema,
    setup,
  ) => {
    const documentsSession = "desktop-documents-fixture";
    const matching = JSON.stringify(schema).includes('"matches"');
    const resume = JSON.stringify(schema).includes('"sections"');
    if (JSON.stringify(schema).includes('"tex"')) {
      const source = prompt.match(/<source>\n([\s\S]*?)\n<\/source>/)?.[1];
      if (!source) throw new Error("Missing LaTeX fixture source.");
      return {
        output: JSON.stringify({
          tex: source.replace("Software Engineer", "Softwareentwickler"),
        }),
        id: "desktop-latex-fixture",
        model: models[provider],
        usage: { input: 120, cached: null, output: 22 },
      };
    }
    if (resume) {
      const translation = prompt.startsWith("Translate");
      if (
        setup &&
        (models[provider] !== "gpt-6.2-sol" ||
          (translation
            ? setup.resume !== documentsSession
            : !setup.images?.length))
      )
        throw new Error(
          "Expected a page image for CV extraction and the same session for translation.",
        );
      const expected = translation
        ? '"firstName":"Alex","lastName":"Example"'
        : "CV text:\nAlex Example";
      if (!prompt.includes(expected)) throw new Error("Unexpected fixture CV.");
      return {
        output: JSON.stringify({
          language: translation ? "de" : "en",
          firstName: translation ? "Alex" : "Alex Example",
          lastName: translation ? "Example" : "",
          headline: translation ? "Softwareentwickler" : "",
          email: "alex@example.test",
          phone: "",
          location: "",
          links: [],
          sections: [
            {
              heading: translation ? "Berufserfahrung" : "Work Experience",
              kind: "experience",
              entries: [
                {
                  id: "locked",
                  title: translation ? "Praktikant" : "Data Engineering Intern",
                  subtitle: "Example Systems",
                  rightTitle: "Dortmund",
                  rightSubtitle: "2024",
                  titleEmphasis: "bold",
                  subtitleEmphasis: "italic",
                  bullets: ["Built a public dashboard in Python."],
                  paragraphIndexes: [],
                  links: [],
                  locked: false,
                  mandatory: false,
                },
              ],
            },
            {
              heading: translation ? "Profil" : "Profile",
              kind: "other",
              entries: [
                {
                  id: "profile",
                  title: "",
                  subtitle: "",
                  bullets: [
                    translation
                      ? "Entwickelt Datenprodukte mit Python."
                      : "Builds data products with Python.",
                  ],
                  paragraphIndexes: [0],
                  links: [],
                  locked: false,
                  mandatory: false,
                },
              ],
            },
            {
              heading: translation ? "Ausbildung" : "Education",
              kind: "other",
              entries: [
                {
                  id: "education",
                  title: "Example University",
                  subtitle: "",
                  bullets: [
                    "M.Sc. in Data Science, 2024.",
                    "Database Systems coursework.",
                    "Graduated with distinction.",
                  ],
                  paragraphIndexes: [0, 2],
                  links: [],
                  locked: false,
                  mandatory: false,
                },
              ],
            },
          ],
        }),
        id: setup ? documentsSession : "desktop-fixture",
        model: models[provider],
        usage: { input: 120, cached: null, output: 22 },
      };
    }
    const coverLetter = [
      "Dear hiring team,",
      "I built a public metrics dashboard in Python and PostgreSQL.",
      "Alex Example",
    ];
    const value = matching
      ? { matches: ["annualSalary"] }
      : JSON.stringify(schema).includes("coverLetter")
        ? {
            ...(JSON.stringify(schema).includes("selections") && {
              profile: "Python and PostgreSQL data engineering experience.",
              selections: [{ id: "locked", bullets: [], subtitle: "" }],
              libraryHeadings: [],
              reserveIds: [],
            }),
            coverLetter: prompt.includes("Return an empty coverLetter array.")
              ? []
              : coverLetter,
          }
        : {
            verdict: "Strong match",
            reason: "The fixture aligns with Python experience.",
            passages: [1],
          };
    if (
      matching
        ? !prompt.includes("Expected gross earnings per year")
        : !prompt.includes("Python")
    )
      throw new Error("Unexpected fixture prompt.");
    return {
      output: JSON.stringify(value),
      id: "desktop-fixture",
      model: models[provider],
      usage: { input: 120, cached: null, output: 22 },
    } satisfies SessionResult;
  };
  const modelApiTransport: typeof fetch = async (target, init) => {
    const url = new URL(target instanceof Request ? target.url : target);
    if (url.hostname === "models.dev") {
      const openai = url.pathname.endsWith("/openai.json");
      const provider = openai ? "openai" : "anthropic";
      const protocol = openai ? "responses" : "messages";
      const names = openai
        ? [
            ["gpt-6-luna", "GPT-6 Luna", "gpt-luna"],
            ["gpt-6.2-sol", "GPT-6.2 Sol", "gpt-sol"],
            ["gpt-6.1-terra", "GPT-6.1 Terra", "gpt-terra"],
          ]
        : [
            ["claude-haiku-5-5", "Claude Haiku 5.5", "claude-haiku"],
            ["claude-sonnet-5-5", "Claude Sonnet 5.5", "claude-sonnet"],
          ];
      return Response.json({
        id: provider,
        models: Object.fromEntries(names.map(([id, name, family]) => [id, {
          id,
          name,
          family,
          release_date: "2026-11-17",
          type: "chat",
          api: { [protocol]: {} },
          capabilities: { structured_output: true },
          modalities: { input: ["text", "image"], output: ["text"] },
          cost: { text: { input: { price: 1 }, output: { price: 1 } } },
        }])),
      });
    }
    const openai = url.hostname === "api.openai.com";
    if (!openai && url.hostname !== "api.anthropic.com")
      throw new Error("The model fixture has no matching provider.");
    if (url.pathname === "/v1/models") return Response.json({ data: [] });
    const request = JSON.parse(String(init?.body));
    const input = openai ? request.input : request.messages[0].content;
    const blocks =
      openai && typeof input !== "string" ? input[0].content : input;
    const prompt = typeof blocks === "string" ? blocks : blocks[0].text;
    const schema = openai
      ? request.text.format.schema
      : request.output_config.format.schema;
    const result = await runner(
      {
        provider: openai ? "codex" : "claude",
        models: { codex: request.model, claude: request.model },
      },
      prompt,
      schema,
    );
    const usage = {
      input_tokens: result.usage.input,
      output_tokens: result.usage.output,
    };
    return Response.json(
      openai
        ? {
            id: result.id,
            status: "completed",
            usage,
            output: [
              {
                type: "message",
                content: [{ type: "output_text", text: result.output }],
              },
            ],
          }
        : {
            id: result.id,
            stop_reason: "end_turn",
            usage,
            content: [{ type: "text", text: result.output }],
          },
    );
  };
  return { transport, runner, modelApiTransport };
}
