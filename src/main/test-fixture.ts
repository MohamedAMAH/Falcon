import { readFile } from "node:fs/promises";
import type { Posting, SessionResult } from "../shared/types.js";
import type { SessionRunner } from "./subscription.js";
import type { Transport } from "./sources.js";

export async function loadTestFixture(path: string) {
  const jobs = JSON.parse(await readFile(path, "utf8")) as Posting[];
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
        data: jobs.map((job) => ({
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
    if (href.hostname === "jobs.example.com" && href.pathname === "/apply")
      return new Response(
        '<form action="/apply"><label for="schedule">Hours you can commit per week</label><input id="schedule" required></form>',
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
    const tailoringSession = "desktop-tailoring-fixture";
    const rulesSession = "desktop-rules-fixture";
    const matching = JSON.stringify(schema).includes('"matches"');
    const resume = JSON.stringify(schema).includes('"sections"');
    if (JSON.stringify(schema).includes('"acknowledged"')) {
      if (
        !setup ||
        (setup.resume !== undefined && setup.resume !== tailoringSession) ||
        models[provider] !== "gpt-6.2-sol" ||
        !prompt.includes('"headline":"Softwareentwicklung"') ||
        !prompt.includes('"tailoring"')
      )
        throw new Error(
          "Expected the separate tailoring session and confirmed CV versions.",
        );
      return {
        output: '{"acknowledged":true}',
        id: tailoringSession,
        model: models[provider],
        usage: { input: 120, cached: null, output: 22 },
      };
    }
    if (
      JSON.stringify(schema).includes('"response"') &&
      JSON.stringify(schema).includes('"rules"')
    ) {
      if (
        setup &&
        ((setup.resume !== undefined && setup.resume !== rulesSession) ||
          !prompt.includes('"headline":"Softwareentwicklung"') ||
          !prompt.includes('"approvedSetup"'))
      )
        throw new Error(
          "Expected the current setup context in the rules session.",
        );
      return {
        output: JSON.stringify({
          response: "I’ve suggested a rule for you to review.",
          rules: ["Show B2 German when the posting asks for German."],
          ...(!setup && { corrections: [], examples: [] }),
        }),
        id: setup ? rulesSession : "desktop-fixture",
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
    const value = matching
      ? { matches: ["weeklyHours"] }
      : JSON.stringify(schema).includes("coverLetter")
        ? {
            profile: "Python and PostgreSQL data engineering experience.",
            selections: [{ id: "locked", bullets: [], subtitle: "" }],
            libraryHeadings: [],
            coverLetter: [
              "Dear hiring team,",
              "I built a public metrics dashboard in Python and PostgreSQL.",
              "Alex Example",
            ],
          }
        : {
            verdict: "Strong match",
            reason: "The fixture aligns with Python experience.",
            evidence: ["Python"],
          };
    if (
      matching
        ? !prompt.includes("Hours you can commit per week")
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
  return { transport, runner };
}
