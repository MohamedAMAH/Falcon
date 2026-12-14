import { existsSync } from "node:fs";
import { delimiter, join } from "node:path";
import type { BrowserStatus } from "../../../shared/types.js";
import { appInfo } from "../../app-info.js";
import { cli } from "../models/subscription.js";

export async function neoEndpoint() {
  try {
    const result = await cli(
      "codex",
      ["mcp", "get", "browseros-neo", "--json"],
      { timeout: 5000 },
    );
    if (result.code !== 0) return null;
    const configuration = JSON.parse(result.stdout) as {
      transport?: {
        url?: string;
        bearer_token_env_var?: string;
        http_headers?: unknown;
        env_http_headers?: unknown;
        http_headers_helper?: unknown;
      };
    };
    const transport = configuration.transport;
    if (
      !transport?.url ||
      transport.bearer_token_env_var ||
      transport.http_headers ||
      transport.env_http_headers ||
      transport.http_headers_helper
    )
      return null;
    const url = new URL(transport.url);
    return url.protocol === "http:" &&
      ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname) &&
      !url.username &&
      !url.password
      ? url
      : null;
  } catch {
    return null;
  }
}

export async function detectBrowser(): Promise<BrowserStatus> {
  const configured = await neoEndpoint();
  try {
    await connectNeo(configured, 3000);
    return "ready";
  } catch {
    const installed =
      ["LOCALAPPDATA", "PROGRAMFILES", "PROGRAMFILES(X86)"].some((variable) => {
        const directory = process.env[variable];
        return (
          directory &&
          ["BrowserClaw", "BrowserOS Neo"].some((product) =>
            existsSync(join(directory, product, "Application", "chrome.exe")),
          )
        );
      }) ||
      (process.env.PATH ?? "")
        .split(delimiter)
        .filter(Boolean)
        .some((directory) =>
          ["browseros-neo", "browserclaw"].some((name) =>
            existsSync(join(directory, name)),
          ),
        );
    return installed ? "installed" : "not-detected";
  }
}

type Envelope = {
  result?: Record<string, unknown>;
  error?: { message?: string };
};
type NeoReply = {
  isError?: boolean;
  _meta?: Record<string, string>;
  structuredContent?: Record<string, unknown>;
  content?: { type: string; text?: string }[];
};

export type NeoSession = {
  transport?: string;
  protocol?: string;
  task?: string;
};

export async function connectNeo(
  configured?: URL | null,
  timeout = 30_000,
  resume?: NeoSession,
) {
  const endpoint =
    (configured === undefined ? await neoEndpoint() : configured) ??
    new URL("http://127.0.0.1:9011/mcp");
  const headers: Record<string, string> = {
    Accept: "application/json, text/event-stream",
    "Content-Type": "application/json",
  };
  if (resume?.transport) headers["Mcp-Session-Id"] = resume.transport;
  if (resume?.protocol) headers["MCP-Protocol-Version"] = resume.protocol;
  let requestId = 0;
  let taskHandle: unknown = resume?.task;
  async function rpc(
    method: string,
    params: Record<string, unknown> = {},
    notification = false,
  ) {
    const id = ++requestId;
    const response = await fetch(endpoint, {
      method: "POST",
      headers,
      redirect: "error",
      signal: AbortSignal.timeout(timeout),
      body: JSON.stringify({
        jsonrpc: "2.0",
        method,
        params,
        ...(notification ? {} : { id }),
      }),
    });
    if (!response.ok)
      throw new Error(`BrowserOS Neo returned HTTP ${response.status}.`);
    const transport = response.headers.get("mcp-session-id");
    if (transport) headers["Mcp-Session-Id"] = transport;
    if (notification) return undefined;
    const raw = await response.text();
    const sse = raw
      .split(/\r?\n/)
      .filter((line) => line.startsWith("data:"))
      .map((line) => line.slice(5).trim())
      .filter(Boolean);
    const result = JSON.parse(sse.at(-1) ?? raw) as Envelope;
    if (result.error)
      throw new Error("BrowserOS Neo could not process this request.");
    return result.result;
  }
  if (!resume?.transport) {
    const info = await rpc("initialize", {
      protocolVersion: "2025-03-26",
      clientInfo: { name: appInfo.name, version: appInfo.version },
      capabilities: {},
    });
    if (
      (info?.serverInfo as { name?: string } | undefined)?.name !==
      "browseros-neo"
    )
      throw new Error("The local endpoint is not BrowserOS Neo.");
    if (typeof info?.protocolVersion === "string")
      headers["MCP-Protocol-Version"] = info.protocolVersion;
    await rpc("notifications/initialized", {}, true);
  }
  const call = async (
    name: string,
    args: Record<string, unknown>,
  ): Promise<unknown> => {
    const result = (await rpc("tools/call", {
      name,
      arguments: { ...args, ...(taskHandle ? { session: taskHandle } : {}) },
    })) as NeoReply | undefined;
    taskHandle =
      result?._meta?.["com.browseros.neo/session"] ??
      result?.structuredContent?.session ??
      taskHandle;
    if (result?.isError)
      throw new Error("BrowserOS Neo could not complete the selected action.");
    if (result?.structuredContent) return result.structuredContent;
    const part = result?.content?.find((item) => item.type === "text")?.text;
    if (part) {
      try {
        return JSON.parse(part) as unknown;
      } catch {
        /* Plain tab and snapshot results. */
      }
    }
    return part;
  };
  return Object.assign(call, {
    session: (): NeoSession => ({
      transport: headers["Mcp-Session-Id"],
      protocol: headers["MCP-Protocol-Version"],
      task: typeof taskHandle === "string" ? taskHandle : undefined,
    }),
  });
}

export async function openApplicationInNeo(url: string) {
  const browser = await connectNeo();
  await browser("name_session", {
    name: "Falcon application",
    category: "research",
    summary: "Open the selected public application entry",
  });
  await browser("tabs", { action: "list" });
  await browser("tabs", { action: "new", url });
}
