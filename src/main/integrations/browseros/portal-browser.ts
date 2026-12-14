import { connectNeo, type NeoSession } from "./browser.js";

export interface PortalTab {
  page: number;
  session?: NeoSession;
}

interface PortalField {
  label: string;
  key: string;
  type: string;
  autocomplete: string;
  required: boolean;
  filled: boolean;
  invalid: boolean;
  options: { value: string; label: string }[];
  form?: number;
}

export interface PortalSnapshot {
  url: string;
  text: string;
  refs: { ref: string; role: string; name: string }[];
  fields: PortalField[];
  formActions: string[];
  partial?: boolean;
}

export interface ApplicationBrowser {
  open: (url: string) => Promise<PortalTab>;
  navigate: (tab: PortalTab, url: string) => Promise<void>;
  snapshot: (tab: PortalTab) => Promise<PortalSnapshot>;
  receipt?: (tab: PortalTab) => Promise<string>;
  fill: (
    tab: PortalTab,
    ref: string,
    value: string,
    select: boolean,
  ) => Promise<void>;
  upload: (tab: PortalTab, ref: string, file: string) => Promise<void>;
  click: (tab: PortalTab, ref: string) => Promise<void>;
}

// The accessibility tree omits properties such as native file-input types,
// checkbox requirements, and the actual values accepted by HTML selects.
function readFormMetadata() {
  const forms = Array.from(document.forms);
  const visible = (node: Element) =>
    node.getClientRects().length > 0 &&
    getComputedStyle(node).visibility !== "hidden";
  const fields = Array.from(document.querySelectorAll("input,select,textarea"))
    .filter(
      (
        field,
      ): field is HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement =>
        (field instanceof HTMLInputElement ||
          field instanceof HTMLSelectElement ||
          field instanceof HTMLTextAreaElement) &&
        visible(field) &&
        !field.matches(":disabled") &&
        !["hidden", "submit", "reset", "button", "image"].includes(field.type),
    )
    .slice(0, 150)
    .map((field) => ({
      label:
        Array.from(field.labels ?? [])
          .map((label) => label.textContent)
          .join(" ")
          .trim() ||
        field.getAttribute("aria-label") ||
        field.getAttribute("placeholder") ||
        "",
      key: field.name || field.id,
      form: field.form ? forms.indexOf(field.form) : undefined,
      type: field.type,
      autocomplete: field.getAttribute("autocomplete") || "",
      required:
        field.required || field.getAttribute("aria-required") === "true",
      filled:
        field.type === "checkbox" || field.type === "radio"
          ? (field as HTMLInputElement).checked
          : field.type === "file"
            ? !!(field as HTMLInputElement).files?.length
            : !!field.value,
      invalid: !field.validity.valid,
      options:
        field instanceof HTMLSelectElement
          ? Array.from(field.options)
              .filter((option) => !option.disabled && option.value)
              .map(({ value, label }) => ({ value, label }))
          : [],
    }));
  const formActions = forms.filter(visible).map((form) => form.action);
  return { fields, formActions };
}

export async function neoApplicationBrowser(
  resume?: PortalTab,
): Promise<ApplicationBrowser> {
  const call = await connectNeo(undefined, 30_000, resume?.session);
  return {
    async open(url) {
      await call("name_session", {
        name: "Falcon application",
        category: "form-filling",
        summary: "Complete a selected job application",
      });
      await call("tabs", { action: "list" });
      const result = (await call("tabs", { action: "new", url })) as
        { page?: number } | undefined;
      if (!result || !Number.isSafeInteger(result.page))
        throw new Error("BrowserOS Neo did not open an application tab.");
      return { page: result.page!, session: call.session() };
    },
    async navigate(tab, url) {
      await call("navigate", { page: tab.page, url });
      tab.session = call.session();
    },
    async snapshot(tab) {
      if (!Number.isSafeInteger(tab.page))
        throw new Error("The saved BrowserOS tab is unavailable.");
      const result = (await call("run", {
        code: `const page = browser.page(${tab.page});
          const pageInfo = (await browser.pages.list()).find(tab => tab.pageId === page.id);
          if (pageInfo?.ownership !== "mine") throw new Error("The application tab is no longer available to Falcon.");
          const snapshot = await page.snapshot();
          const metadata = await page.evaluateInPage(${readFormMetadata.toString()});
          return { ...snapshot, ...metadata.value };`,
        maxChars: 250000,
      })) as { ok?: boolean; value?: PortalSnapshot } | undefined;
      const value = result?.value;
      if (
        !result?.ok ||
        !value ||
        !Array.isArray(value.fields) ||
        !Array.isArray(value.refs) ||
        !Array.isArray(value.formActions) ||
        typeof value.url !== "string" ||
        typeof value.text !== "string"
      )
        throw new Error("BrowserOS Neo could not read the employer’s form.");
      tab.session = call.session();
      return value;
    },
    async receipt(tab) {
      if (!Number.isSafeInteger(tab.page)) return "";
      const result = (await call("run", {
        code: `const page = browser.page(${tab.page}); return (await page.read()).slice(0, 24000);`,
        maxChars: 30000,
      })) as { ok?: boolean; value?: unknown } | undefined;
      return result?.ok && typeof result.value === "string" ? result.value : "";
    },
    async fill(tab, ref, value, select) {
      await call("act", {
        page: tab.page,
        kind: select ? "select" : "fill",
        ref,
        value,
        sensitive: true,
        diff: "none",
      });
    },
    async upload(tab, ref, file) {
      await call("upload", { page: tab.page, ref, file });
    },
    async click(tab, ref) {
      await call("act", {
        page: tab.page,
        kind: "click",
        ref,
        diff: "summary",
      });
    },
  };
}
