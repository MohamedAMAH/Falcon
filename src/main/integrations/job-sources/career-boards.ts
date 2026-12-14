import { germanPostingCity } from "../../../shared/places.js";
import type { SourceConfig } from "../../../shared/types.js";

type Board = { platform: "greenhouse" | "lever"; token: string; eu: boolean };
type Row = Record<string, unknown>;

const row = (value: unknown): Row =>
  value && typeof value === "object" ? (value as Row) : {};
const str = (value: unknown) => (typeof value === "string" ? value.trim() : "");

function boardFromUrl(raw: string): Board | undefined {
  try {
    const url = new URL(raw);
    if (url.protocol !== "https:" || url.port || url.username || url.password)
      return;
    const parts = url.pathname.split("/").filter(Boolean);
    if (parts.length !== 1 || !/^[a-z0-9][a-z0-9_-]*$/i.test(parts[0])) return;
    const token = parts[0];
    if (
      [
        "boards.greenhouse.io",
        "job-boards.greenhouse.io",
        "job-boards.eu.greenhouse.io",
      ].includes(url.hostname)
    )
      return {
        platform: "greenhouse",
        token,
        eu: url.hostname.includes(".eu."),
      };
    if (["jobs.lever.co", "jobs.eu.lever.co"].includes(url.hostname))
      return { platform: "lever", token, eu: url.hostname.includes(".eu.") };
  } catch {
    return undefined;
  }
}

export function careerSource(raw: string): SourceConfig | undefined {
  const board = typeof raw === "string" ? boardFromUrl(raw) : undefined;
  if (!board) return;
  return {
    id: `career-${board.platform}-${board.eu ? "eu-" : ""}${board.token.toLowerCase()}`,
    label: `${board.token} careers`,
    careerUrl: new URL(raw).origin + "/" + board.token,
    enabled: true,
    paid: false,
    budget: 0,
  };
}

export async function readCareerBoard(
  careerUrl: string,
  get: (url: string) => Promise<unknown>,
) {
  const board = boardFromUrl(careerUrl);
  if (!board)
    throw new Error("The source has an unsupported careers board URL.");
  const { platform, token, eu } = board;
  const payload = await get(
    platform === "greenhouse"
      ? `https://boards-api${eu ? ".eu" : ""}.greenhouse.io/v1/boards/${token}/jobs?content=true`
      : `https://api${eu ? ".eu" : ""}.lever.co/v0/postings/${token}?mode=json&limit=100`,
  );
  const jobs = platform === "greenhouse" ? row(payload).jobs : payload;
  if (!Array.isArray(jobs))
    throw new Error("The source returned an unexpected page format.");
  return {
    capped: jobs.length > 100 || (platform === "lever" && jobs.length === 100),
    jobs: jobs
      .flatMap((item) => {
        const job = row(item);
        const categories = row(job.categories);
        const location =
          str(row(job.location).name) || str(categories.location);
        const names = [
          location,
          ...(Array.isArray(categories.allLocations)
            ? categories.allLocations
            : []),
        ].flatMap((name) =>
          str(name)
            .split(/[,;|]/)
            .map((part) => part.trim()),
        );
        const places = [
          ...new Set(
            names.flatMap(
              (name) =>
                germanPostingCity(name) ??
                (/^(germany|deutschland)$/i.test(name) ? "Deutschland" : []),
            ),
          ),
        ];
        if (!places.length) return [];
        const sourceText =
          str(job.content) || str(job.description) || str(job.descriptionPlain);
        const mode = str(job.workplaceType).toLowerCase();
        return [
          {
            externalId: String(job.id ?? ""),
            url: str(job.absolute_url) || str(job.hostedUrl),
            title: str(job.title) || str(job.text),
            company: token,
            places,
            sourceText,
            mode:
              mode === "remote" || mode === "hybrid" || mode === "on-site"
                ? mode
                : null,
            opportunity: str(categories.commitment),
            postedAt: str(job.first_published),
            sourceUpdatedAt: str(job.updated_at) || undefined,
          },
        ] as const;
      })
      .slice(0, 100),
  };
}
