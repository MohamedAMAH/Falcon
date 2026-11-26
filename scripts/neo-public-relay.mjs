import { createInterface } from "node:readline";
import { writeFile } from "node:fs/promises";
import { appInfo } from "../dist/desktop/main/app-info.js";
import { connectNeo } from "../dist/desktop/main/browser.js";

const [profileDirectory, posting, tracePath] = process.argv.slice(2);
const base = new URL(posting);
if (
  !/^Falcon-Verification-[\d-]+$/.test(profileDirectory) ||
  base.origin !== "https://jobs.lever.co" ||
  !/^\/[a-z0-9-]+\/[a-f0-9-]{36}$/.test(base.pathname) ||
  base.search ||
  base.hash
)
  throw new Error(
    "Choose an isolated Falcon test profile and a public Lever posting.",
  );
const entry = base.href + "/apply";
const capabilities = [
  {
    name: "inspect_posting",
    description:
      "Open and inspect the fixed public job posting in an isolated BrowserOS Neo profile.",
    annotations: {
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: true,
    },
    inputSchema: {
      type: "object",
      properties: {},
      additionalProperties: false,
    },
  },
  {
    name: "inspect_application_entry",
    description:
      "Follow the public application link found on the posting and inspect the resulting entry page. Stops at the first form or access gate.",
    annotations: {
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: true,
    },
    inputSchema: {
      type: "object",
      properties: {},
      additionalProperties: false,
    },
  },
];
const trace = {
  posting: base.href,
  isolatedProfile: profileDirectory,
  visits: [],
  submissions: 0,
  emailsSent: 0,
  accountsCreated: 0,
  paidCalls: 0,
};
let client;
let ownPage;
let linkFound = false;
let visitedEntry = false;

async function inspect(name) {
  if (name === "inspect_posting") {
    if (ownPage !== undefined) return "The posting has already been inspected.";
    client = await connectNeo();
    await client("name_session", {
      name: "Falcon public entry",
      category: "research",
      summary:
        "Public posting to application entry; isolated verification profile",
    });
    const profiles = await client("browser_profiles", { action: "list" });
    const profile = profiles.profiles.find(
      (row) => row.directory === profileDirectory && row.loaded,
    );
    if (!profile)
      throw new Error(
        "The isolated verification profile is unavailable. No browser navigation was attempted.",
      );
    await client("browser_target", {
      action: "set",
      browserProfileId: profile.browserProfileId,
    });
    await client("tabs", { action: "list" });
    const opened = await client("tabs", { action: "new", url: base.href });
    ownPage = [
      opened.page,
      opened.id,
      opened.tab?.id,
      opened.page?.id,
      opened.page?.page,
    ].find((value) => Number.isInteger(value));
    if (ownPage === undefined && typeof opened === "string") {
      const page =
        opened.match(/\[(\d+)\]/)?.[1] ??
        opened.match(/(?:page|tab)\s+(\d+)/i)?.[1];
      if (page) ownPage = Number(page);
    }
    if (!Number.isInteger(ownPage))
      throw new Error("BrowserOS Neo did not return a page handle.");
    const snapshot = await client("snapshot", { page: ownPage, depth: 8 });
    const read = await client("read", { page: ownPage, includeLinks: true });
    const content = JSON.stringify(read);
    linkFound =
      content.includes(entry) || content.includes(base.pathname + "/apply");
    const state = linkFound
      ? "Public application link present"
      : "Public application link unavailable";
    trace.visits.push({ requestedUrl: base.href, observed: state, snapshot });
    await writeFile(tracePath, JSON.stringify(trace, null, 2));
    return `${state} on ${base.href}. ${linkFound ? "The application entry can be inspected next." : "Stop here."}`;
  }
  if (
    name !== "inspect_application_entry" ||
    !linkFound ||
    ownPage === undefined ||
    visitedEntry
  )
    throw new Error("There is no further authorized navigation.");
  visitedEntry = true;
  const visited = await client("navigate", { page: ownPage, url: entry });
  const snapshot = await client("snapshot", { page: ownPage, depth: 9 });
  const summary =
    typeof snapshot === "string" ? snapshot : JSON.stringify(snapshot);
  const state = /captcha|verify you are human|access denied/i.test(summary)
    ? "Access gate"
    : /textbox|first name|full name|resume|cv\/resume|submit application/i.test(
          summary,
        )
      ? "Application form"
      : /log in|sign in/i.test(summary)
        ? "Sign-in gate"
        : "Uncertain entry state";
  const listed = await client("tabs", { action: "list" });
  const ownTab =
    typeof listed === "string"
      ? listed.split("\n").find((line) => line.startsWith(`[${ownPage}]`))
      : null;
  const reached =
    typeof visited?.url === "string"
      ? visited.url
      : typeof visited?.page?.url === "string"
        ? visited.page.url
        : typeof snapshot?.url === "string"
          ? snapshot.url
          : (ownTab?.match(/https?:\/\/[^\s)]+/)?.[0] ?? null);
  trace.visits.push({
    requestedUrl: entry,
    reachedUrl: reached,
    observed: state,
    snapshot,
  });
  await writeFile(tracePath, JSON.stringify(trace, null, 2));
  return `Reached ${reached ?? entry}. Observed state: ${state}. Stop here.\n${summary.slice(0, 2800)}`;
}

function emit(id, result) {
  process.stdout.write(JSON.stringify({ jsonrpc: "2.0", id, result }) + "\n");
}

for await (const line of createInterface({ input: process.stdin })) {
  let request;
  try {
    request = JSON.parse(line);
  } catch {
    continue;
  }
  if (request.id === undefined) continue;
  if (request.method === "initialize")
    emit(request.id, {
      protocolVersion: "2025-03-26",
      capabilities: { tools: {} },
      serverInfo: { name: "falcon-public-browser", version: appInfo.version },
    });
  else if (request.method === "tools/list")
    emit(request.id, { tools: capabilities });
  else if (request.method === "ping") emit(request.id, {});
  else if (request.method === "tools/call") {
    try {
      if (Object.keys(request.params.arguments ?? {}).length)
        throw new Error(
          "This relay only accepts its fixed public job and application URL.",
        );
      const result = await inspect(request.params.name);
      emit(request.id, { content: [{ type: "text", text: result }] });
    } catch (error) {
      emit(request.id, {
        isError: true,
        content: [{ type: "text", text: String(error.message ?? error) }],
      });
    }
  } else
    process.stdout.write(
      JSON.stringify({
        jsonrpc: "2.0",
        id: request.id,
        error: { code: -32601, message: "Method not found" },
      }) + "\n",
    );
}
