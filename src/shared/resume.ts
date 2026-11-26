import type { Entry, Link, Resume, Section } from "./types.js";

export const fullName = (resume: Pick<Resume, "firstName" | "lastName">) =>
  [resume.firstName, resume.lastName]
    .map((part) => part.trim())
    .filter(Boolean)
    .join(" ");

export const contactLine = (
  resume: Pick<Resume, "email" | "phone" | "location">,
) =>
  [resume.email, resume.phone, resume.location]
    .map((part) => part.trim())
    .filter(Boolean)
    .join(" · ");

export function entryTextRuns(entry: Entry) {
  const runs: {
    paragraph: boolean;
    lines: { text: string; index: number }[];
  }[] = [];
  entry.bullets.forEach((text, index) => {
    const paragraph = entry.paragraphIndexes?.includes(index) ?? false;
    const previous = runs.at(-1);
    if (previous?.paragraph === paragraph) {
      previous.lines.push({ text, index });
    } else {
      runs.push({ paragraph, lines: [{ text, index }] });
    }
  });
  return runs;
}

const text = (value: unknown) => (typeof value === "string" ? value : "");
const links = (value: unknown): Link[] =>
  Array.isArray(value)
    ? value.flatMap((link) =>
        link && typeof link.url === "string"
          ? [{ label: text(link.label) || link.url, url: link.url }]
          : [],
      )
    : [];

/* Splits a name and contact line saved before the separate fields existed. */
function legacyContact(name: string, contact: string) {
  const words = name.trim().split(/\s+/).filter(Boolean);
  const email = /[^\s·|,;]+@[^\s·|,;]+\.[^\s·|,;]+/.exec(contact)?.[0] ?? "";
  const phone = /\+?\d[\d\s()/.-]{6,}\d/.exec(contact)?.[0]?.trim() ?? "";
  const location = contact
    .replace(email, "")
    .replace(phone, "")
    .split(/[·|;]/)
    .map((part) => part.trim().replace(/^,|,$/g, "").trim())
    .filter(Boolean)
    .join(", ");
  return {
    firstName:
      words.length > 1 ? words.slice(0, -1).join(" ") : (words[0] ?? ""),
    lastName: words.length > 1 ? words[words.length - 1] : "",
    email,
    phone,
    location,
  };
}

export function normalizeEntry(entry: Entry): Entry {
  return { ...entry, links: links((entry as Partial<Entry>).links) };
}

export function normalizeSections(sections: Section[]): Section[] {
  return sections.map((section) => ({
    ...section,
    entries: section.entries.map(normalizeEntry),
  }));
}

export function normalizeResume(value: Resume): Resume {
  const legacy = value as Resume & { name?: unknown; contact?: unknown };
  const contact =
    typeof legacy.firstName === "string"
      ? {
          firstName: legacy.firstName,
          lastName: text(legacy.lastName),
          email: text(legacy.email),
          phone: text(legacy.phone),
          location: text(legacy.location),
        }
      : legacyContact(text(legacy.name), text(legacy.contact));
  const { name: _name, contact: _contact, ...rest } = legacy;
  void _name;
  void _contact;
  return {
    ...rest,
    ...contact,
    links: links(legacy.links),
    sections: normalizeSections(legacy.sections ?? []),
  };
}
