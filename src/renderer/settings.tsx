import { useState } from "react";
import { Check, ExternalLink, RefreshCw, Upload } from "lucide-react";
import { DOCUMENT_KINDS, kindLabel } from "../shared/documents";
import { entryTextRuns } from "../shared/resume";
import { BROWSEROS_DOWNLOAD_URL } from "../shared/types";
import type {
  Connection,
  DocumentRecord,
  Link,
  Provider,
  Resume,
  Section,
} from "../shared/types";
import { Dropdown } from "./dropdown";
import { modelChoices, selectedModels } from "./model-choices";
import {
  date,
  Field,
  languageName,
  Panel,
  SaveActions,
  SaveButton,
  type ScreenProps,
} from "./ui";

export function ProviderSettings({ data, run }: ScreenProps) {
  const [form, setForm] = useState(data.settings);
  const [checking, setChecking] = useState(false);
  const [saved, setSaved] = useState(false);
  const providerNames: Record<Provider, string> = {
    codex: "Codex",
    claude: "Claude Code",
  };
  const provider = data.providers[form.provider];
  const choices = modelChoices(form, provider);
  return (
    <Panel
      title="Subscription provider"
      action={
        <button
          disabled={checking}
          onClick={async () => {
            setChecking(true);
            await run({ type: "detect" });
            setChecking(false);
          }}
        >
          <RefreshCw size={15} />
          {checking ? "Checking…" : "Check again"}
        </button>
      }
    >
      <form
        className="stack"
        onSubmit={async (event) => {
          event.preventDefault();
          const patch = {
            provider: form.provider,
            ...selectedModels(form, choices),
            concurrency: form.concurrency,
            contextChars: form.contextChars,
          };
          setSaved(await run({ type: "settings", patch }));
        }}
      >
        <div className="provider-options">
          {(["codex", "claude"] as const).map((provider) => (
            <label
              key={provider}
              className={`radio-card ${form.provider === provider ? "selected" : ""}`}
            >
              <input
                type="radio"
                name="provider"
                checked={form.provider === provider}
                onChange={() => {
                  setSaved(false);
                  setForm({ ...form, provider });
                }}
              />
              <strong>{providerNames[provider]}</strong>
              <small>
                {data.providers[provider]?.detail ?? "Sign-in check pending"}
              </small>
            </label>
          ))}
        </div>
        <div className="fields">
          {choices.map(({ key, label, hint, value, options, placeholder }) => (
            <Field key={key} label={label + " model"} note={hint}>
              <Dropdown
                value={value}
                options={checking ? [] : options}
                placeholder={placeholder}
                onChange={(value) => {
                  setSaved(false);
                  setForm({
                    ...form,
                    [key]: { ...form[key], [form.provider]: value },
                  });
                }}
              />
            </Field>
          ))}
        </div>
        <div className="fields">
          <Field
            label="Concurrent sorting sessions"
            note="Run 1–8 job reviews at once. Lower this if you hit subscription limits."
          >
            <input
              type="number"
              min="1"
              max="8"
              value={form.concurrency}
              onChange={(event) => {
                setSaved(false);
                setForm({ ...form, concurrency: Number(event.target.value) });
              }}
              required
            />
          </Field>
          <Field
            label="Model capacity in characters"
            note="Limit the size of each request. Falcon flags oversized requests for review."
          >
            <input
              type="number"
              min="1000"
              max="2000000"
              value={form.contextChars}
              onChange={(event) => {
                setSaved(false);
                setForm({ ...form, contextChars: Number(event.target.value) });
              }}
              required
            />
          </Field>
        </div>
        <div className="actions">
          <button className="primary" type="submit">
            Save provider
          </button>
          {saved && (
            <span className="muted" role="status">
              Saved
            </span>
          )}
        </div>
      </form>
    </Panel>
  );
}

export function JevSettings({ data, run }: ScreenProps) {
  const [key, setKey] = useState("");
  const [busy, setBusy] = useState(false);
  const connected = data.connections.some(({ kind }) => kind === "typesafe");
  const enabled = data.settings.jev ?? { sorting: false, inbox: false };
  return (
    <Panel title="Jev by TypeSafe">
      <div className="stack">
        <p className="muted">
          Sorting sends posting and CV details to TypeSafe. Inbox matching sends
          excerpts from new messages to check for application replies.
        </p>
        <form
          className="stack"
          onSubmit={async (event) => {
            event.preventDefault();
            const secret = key.trim();
            if (!secret || busy) return;
            setBusy(true);
            if (
              await run({
                type: "connection",
                kind: "typesafe",
                label: "TypeSafe",
                secret,
              })
            )
              setKey("");
            setBusy(false);
          }}
        >
          <Field label="TypeSafe API key">
            <input
              type="password"
              autoComplete="off"
              value={key}
              placeholder={connected ? "API key saved" : undefined}
              onChange={(event) => setKey(event.target.value)}
            />
          </Field>
          <div className="actions">
            <button type="submit" disabled={busy || !key.trim()}>
              Save API key
            </button>
            {connected && (
              <button
                type="button"
                disabled={busy}
                onClick={async () => {
                  setBusy(true);
                  await run({ type: "disconnect", id: "typesafe" });
                  setBusy(false);
                }}
              >
                Remove API key
              </button>
            )}
          </div>
        </form>
        {(
          [
            ["sorting", "Use Jev for job sorting"],
            ["inbox", "Use Jev for inbox matching"],
          ] as const
        ).map(([task, label]) => (
          <label className="check" key={task}>
            <input
              type="checkbox"
              checked={connected && enabled[task]}
              disabled={!connected || busy}
              onChange={async (event) => {
                const checked = event.target.checked;
                setBusy(true);
                await run({
                  type: "settings",
                  patch: { jev: { ...enabled, [task]: checked } },
                });
                setBusy(false);
              }}
            />
            {label}
          </label>
        ))}
      </div>
    </Panel>
  );
}

export function BrowserSetup({ data, run }: ScreenProps) {
  const [checking, setChecking] = useState(false);
  const status = data.browser;
  return (
    <Panel
      title="BrowserOS Neo connection"
      action={
        <button
          disabled={checking}
          onClick={async () => {
            setChecking(true);
            try {
              await run({ type: "detect-browser" });
            } finally {
              setChecking(false);
            }
          }}
        >
          <RefreshCw size={15} />
          {checking ? "Checking…" : "Check again"}
        </button>
      }
    >
      <div className="stack">
        <div role="status" aria-live="polite">
          <span className="tag">
            {checking || status === null
              ? "Checking…"
              : status === "ready"
                ? "Installed and connected"
                : status === "installed"
                  ? "Installed · Connection unavailable"
                  : "Installation not detected"}
          </span>
        </div>
        {status === "ready" ? (
          <p className="muted">
            Falcon can open application pages in BrowserOS Neo.
          </p>
        ) : status === "installed" ? (
          <p className="muted">
            Open BrowserOS Neo and select <strong>Check again</strong>. If
            Falcon still cannot connect, check Neo’s MCP connections.
          </p>
        ) : (
          status !== null && (
            <p className="muted">
              Install BrowserOS Neo for your operating system, open it, and
              select <strong>Check again</strong>.
            </p>
          )
        )}
        <div className="actions">
          <a
            className="external-link"
            href={BROWSEROS_DOWNLOAD_URL}
            onClick={(event) => {
              event.preventDefault();
              void run({ type: "browser-download" });
            }}
          >
            <ExternalLink size={15} /> Download BrowserOS Neo
          </a>
        </div>
      </div>
    </Panel>
  );
}

function LinkRows({
  value,
  change,
  label,
}: {
  value: Link[];
  change: (links: Link[]) => void;
  label: string;
}) {
  if (!value.length) return null;
  const edit = (index: number, patch: Partial<Link>) =>
    change(
      value.map((link, i) => (i === index ? { ...link, ...patch } : link)),
    );
  return (
    <div className="cv-links" role="group" aria-label={label}>
      <span className="cv-label">{label}</span>
      {value.map((link, index) => (
        <div className="cv-link" key={index}>
          <input
            aria-label="Link name"
            value={link.label}
            onChange={(event) => edit(index, { label: event.target.value })}
          />
          <input
            type="url"
            aria-label="Link address"
            value={link.url}
            onChange={(event) => edit(index, { url: event.target.value })}
          />
        </div>
      ))}
    </div>
  );
}

function EntryText({
  value,
  index,
  paragraph,
  numbered,
  change,
}: {
  value: string;
  index: number;
  paragraph: boolean;
  numbered: boolean;
  change: (value: string) => void;
}) {
  return (
    <textarea
      className="cv-body-text"
      rows={1}
      aria-label={`${paragraph ? "Paragraph" : numbered ? "List item" : "Bullet"} ${index + 1}`}
      value={value}
      onKeyDown={(event) => {
        if (event.key === "Enter") event.preventDefault();
      }}
      onChange={(event) =>
        change(event.target.value.replace(/\s*\n+\s*/g, " "))
      }
    />
  );
}

export function ResumeSectionsEditor({
  original,
  value,
  change,
}: {
  original: Section[];
  value: Section[];
  change: (sections: Section[]) => void;
}) {
  return (
    <div className="cv-sections">
      {value.map((section, index) => {
        const update = (next: Section) =>
          change(value.map((item, i) => (i === index ? next : item)));
        return (
          <section className="cv-section" key={index}>
            {original[index].heading && (
              <input
                className="cv-heading"
                aria-label="Heading"
                value={section.heading}
                onChange={(event) =>
                  update({ ...section, heading: event.target.value })
                }
              />
            )}
            {section.divider && section.divider !== "none" && (
              <div
                className={`cv-source-divider cv-source-divider-${section.divider}`}
                aria-hidden="true"
              />
            )}
            {section.entries.map((entry, entryIndex) => {
              const source = original[index].entries[entryIndex];
              const edit = (patch: Partial<typeof entry>) =>
                update({
                  ...section,
                  entries: section.entries.map((row) =>
                    row.id === entry.id ? { ...row, ...patch } : row,
                  ),
                });
              return (
                <article className="cv-entry" key={entry.id}>
                  {(source.title || source.rightTitle) && (
                    <div
                      className={
                        source.rightTitle ? "cv-aligned-row" : undefined
                      }
                    >
                      {source.title && (
                        <input
                          className="cv-title"
                          aria-label="Title"
                          value={entry.title}
                          onChange={(event) =>
                            edit({ title: event.target.value })
                          }
                        />
                      )}
                      {source.rightTitle && (
                        <input
                          className="cv-aligned-detail"
                          aria-label="Detail aligned with title"
                          value={entry.rightTitle ?? ""}
                          onChange={(event) =>
                            edit({ rightTitle: event.target.value })
                          }
                        />
                      )}
                    </div>
                  )}
                  {(source.subtitle || source.rightSubtitle) && (
                    <div
                      className={
                        source.rightSubtitle ? "cv-aligned-row" : undefined
                      }
                    >
                      {source.subtitle && (
                        <input
                          className="cv-subtitle"
                          aria-label="Employer, dates or context"
                          value={entry.subtitle}
                          onChange={(event) =>
                            edit({ subtitle: event.target.value })
                          }
                        />
                      )}
                      {source.rightSubtitle && (
                        <input
                          className="cv-aligned-detail"
                          aria-label="Detail aligned with subtitle"
                          value={entry.rightSubtitle ?? ""}
                          onChange={(event) =>
                            edit({ rightSubtitle: event.target.value })
                          }
                        />
                      )}
                    </div>
                  )}
                  {entryTextRuns(entry).map(({ paragraph, lines }) => {
                    const numbered = entry.listStyle === "numbered";
                    const Group = paragraph ? "div" : numbered ? "ol" : "ul";
                    const Line = paragraph ? "div" : "li";
                    const label = numbered ? "Numbered list" : "Bullets";
                    return (
                      <div className="cv-body-group" key={lines[0].index}>
                        {!paragraph && (
                          <span className="cv-label">{label}</span>
                        )}
                        <Group
                          className={
                            paragraph
                              ? "cv-prose"
                              : numbered
                                ? "cv-bullets cv-numbered"
                                : "cv-bullets"
                          }
                          aria-label={paragraph ? undefined : label}
                        >
                          {lines.map(({ text, index }) => (
                            <Line key={index}>
                              <EntryText
                                value={text}
                                index={index}
                                paragraph={paragraph}
                                numbered={numbered}
                                change={(updated) =>
                                  edit({
                                    bullets: entry.bullets.map((item, i) =>
                                      i === index ? updated : item,
                                    ),
                                  })
                                }
                              />
                            </Line>
                          ))}
                        </Group>
                      </div>
                    );
                  })}
                  <LinkRows
                    value={entry.links}
                    change={(links) => edit({ links })}
                    label="Links in this entry"
                  />
                  <div className="cv-options">
                    <label className="check">
                      <input
                        type="checkbox"
                        checked={entry.locked}
                        onChange={(event) =>
                          edit({ locked: event.target.checked })
                        }
                      />
                      Lock wording
                    </label>
                    <label className="check">
                      <input
                        type="checkbox"
                        checked={entry.mandatory}
                        onChange={(event) =>
                          edit({ mandatory: event.target.checked })
                        }
                      />
                      Always include
                    </label>
                  </div>
                </article>
              );
            })}
          </section>
        );
      })}
    </div>
  );
}

function Detail({
  label,
  value,
  change,
  type = "text",
  autoComplete,
}: {
  label: string;
  value: string;
  change: (value: string) => void;
  type?: string;
  autoComplete?: string;
}) {
  return (
    <label className="cv-detail">
      <span className="cv-label">{label}</span>
      <input
        type={type}
        value={value}
        autoComplete={autoComplete}
        onChange={(event) => change(event.target.value)}
      />
    </label>
  );
}

const cvDetails = [
  ["firstName", "First name", "given-name", "text"],
  ["lastName", "Last name", "family-name", "text"],
  ["headline", "Professional title", "organization-title", "text"],
  ["email", "Email", "email", "email"],
  ["phone", "Phone", "tel", "tel"],
  ["location", "City and country", "address-level2", "text"],
] as const;

export function ResumeContactEditor({
  original,
  value,
  change,
}: {
  original: Resume;
  value: Resume;
  change: (resume: Resume) => void;
}) {
  return (
    <>
      <div className="cv-person">
        {cvDetails
          .filter(([key]) => original[key]?.trim())
          .map(([key, label, autoComplete, type]) => (
            <Detail
              key={key}
              label={label}
              value={value[key] ?? ""}
              autoComplete={autoComplete}
              type={type}
              change={(text) => change({ ...value, [key]: text })}
            />
          ))}
      </div>
      <LinkRows
        value={value.links}
        change={(links) => change({ ...value, links })}
        label="Profile links"
      />
    </>
  );
}

export const cleanResume = (resume: Resume): Resume => ({
  ...resume,
  sections: resume.sections.map((section) => ({
    ...section,
    entries: section.entries.map((entry) => ({
      ...entry,
      bullets: entry.bullets.map((bullet) => bullet.trim()),
    })),
  })),
});

export function MasterEditor({
  value,
  draft,
  approved,
  onSave,
  onDraft,
  disabled,
  reviewTitle,
}: {
  value: Resume;
  draft?: Resume;
  approved: boolean;
  onSave: (value: Resume, approve: boolean) => Promise<void>;
  onDraft?: (value: Resume) => void;
  disabled?: boolean;
  reviewTitle?: string;
}) {
  const [form, setForm] = useState(draft ?? value);
  function set(next: Resume) {
    setForm(next);
    onDraft?.(next);
  }
  const language = languageName[value.language];
  return (
    <section className="master cv-display">
      <header className="panel-heading">
        <h3 tabIndex={reviewTitle ? -1 : undefined}>
          {reviewTitle ?? `${language} CV details`}
        </h3>
        {approved && !reviewTitle && (
          <span className="tag">
            <Check size={13} /> Confirmed
          </span>
        )}
      </header>
      <form
        className="stack"
        onSubmit={(event) => {
          event.preventDefault();
          if (!disabled) void onSave(cleanResume(form), true);
        }}
      >
        <ResumeContactEditor original={value} value={form} change={set} />
        <ResumeSectionsEditor
          original={value.sections}
          value={form.sections}
          change={(sections) => set({ ...form, sections })}
        />
        {reviewTitle ? (
          <div className="cv-review-actions">
            <SaveButton
              type="submit"
              className="sp-primary sp-small"
              disabled={disabled}
            >
              Save
            </SaveButton>
          </div>
        ) : (
          <SaveActions>
            <SaveButton
              type="button"
              disabled={disabled}
              onClick={() => void onSave(cleanResume(form), false)}
            >
              Save for review
            </SaveButton>
            <SaveButton type="submit" className="primary" disabled={disabled}>
              Confirm {language} CV details
            </SaveButton>
          </SaveActions>
        )}
      </form>
    </section>
  );
}

export function ProfileSettings({ data, run }: ScreenProps) {
  const profile = data.settings.profile;
  const [kind, setKind] = useState<DocumentRecord["kind"]>("cv");
  const [busy, setBusy] = useState("");
  const [message, setMessage] = useState("");
  const original = profile.originalLanguage;
  const second = original === "en" ? "de" : "en";
  return (
    <div className="stack">
      <Panel title="Original documents">
        <div className="inline-entry">
          <Field
            label="Document type"
            note="Falcon attaches it when an employer asks for this kind of document."
          >
            <Dropdown
              value={kind}
              options={[...DOCUMENT_KINDS]}
              onChange={setKind}
            />
          </Field>
          <button
            disabled={!!busy}
            onClick={async () => {
              setBusy("upload");
              const added = await run({ type: "import", kind });
              if (added && kind === "cv") {
                setBusy("analyze");
                await run({ type: "extract" });
              }
              setBusy("");
            }}
          >
            <Upload size={16} /> Upload PDF
          </button>
        </div>
        {busy === "analyze" && (
          <p role="status" className="muted">
            Analyzing your CV…
          </p>
        )}
        <ul className="rows">
          {data.documents.map((item) => (
            <li key={item.id} className="list-row">
              <div>
                <strong>{item.filename}</strong>
                <small>
                  {kindLabel(item.kind)} · {date(item.imported)}
                </small>
              </div>
              <div className="actions">
                <button
                  onClick={() =>
                    void run({
                      type: "open-file",
                      group: "originals",
                      id: item.id,
                    })
                  }
                >
                  Open original
                </button>
                {item.kind === "cv" && item.id !== profile.source && (
                  <button
                    disabled={!!busy}
                    onClick={async () => {
                      setBusy("analyze");
                      await run({ type: "extract", id: item.id });
                      setBusy("");
                    }}
                  >
                    Use this CV
                  </button>
                )}
              </div>
            </li>
          ))}
        </ul>
      </Panel>
      <Panel
        title="CV details"
        action={
          profile.approved[original] &&
          !profile.masters[second] &&
          busy !== "translate" ? (
            <button
              disabled={!!busy}
              onClick={async () => {
                setBusy("translate");
                await run({ type: "translate" });
                setBusy("");
              }}
            >
              {`Translate to ${languageName[second]} again`}
            </button>
          ) : undefined
        }
      >
        {!profile.masters[original] ? (
          <p className="muted">
            Upload your CV as a PDF. Falcon analyzes it right away.
          </p>
        ) : (
          <div className="master-grid">
            {[profile.masters[original], profile.masters[second]].map(
              (resume) =>
                resume && (
                  <MasterEditor
                    key={resume.language + JSON.stringify(resume)}
                    value={resume}
                    approved={Boolean(profile.approved[resume.language])}
                    onSave={async (value, approved) => {
                      setMessage("");
                      if (
                        await run({
                          type: "save-master",
                          resume: value,
                          approved,
                        })
                      ) {
                        setMessage(
                          `${languageName[value.language]} CV details ${approved ? "confirmed" : "saved for review"}.`,
                        );
                        if (approved && value.language === original) {
                          setBusy("translate");
                          await run({ type: "translate" });
                          setBusy("");
                        }
                      }
                    }}
                  />
                ),
            )}
          </div>
        )}
        {busy === "translate" && (
          <p role="status" className="muted">
            Translating your CV into {languageName[second]}…
          </p>
        )}
        {message && busy !== "translate" && (
          <p role="status" className="muted">
            {message}
          </p>
        )}
      </Panel>
    </div>
  );
}

export function Connections({
  data,
  run,
  inboxOnly = false,
}: ScreenProps & { inboxOnly?: boolean }) {
  const [kind, setKind] = useState<Connection["kind"]>(
    inboxOnly ? "gmail" : "apify",
  );
  const [label, setLabel] = useState("");
  const [identity, setIdentity] = useState("");
  const [secret, setSecret] = useState("");
  const [busy, setBusy] = useState(false);
  return (
    <Panel title={inboxOnly ? "Gmail inboxes" : "Service connections"}>
      <ul className="rows">
        {data.connections
          .filter((item) => !inboxOnly || item.kind === "gmail")
          .map((item) => (
            <li key={item.id} className="list-row">
              <div>
                <strong>{item.label}</strong>
                <small>
                  {item.gmailReconnectReason
                    ? "Reconnect needed"
                    : (item.identity ??
                      (item.kind === "gmail"
                        ? "Read-only Gmail"
                        : item.kind === "apify"
                          ? "Apify"
                          : item.kind === "typesafe"
                            ? "TypeSafe API key"
                            : "Career-site identity"))}
                </small>
                {item.gmailReconnectReason && (
                  <small>{item.gmailReconnectReason}</small>
                )}
              </div>
              <div className="actions">
                {item.gmailReconnectReason && (
                  <button
                    disabled={busy}
                    onClick={async () => {
                      setBusy(true);
                      await run({ type: "gmail-reconnect", id: item.id });
                      setBusy(false);
                    }}
                  >
                    Reconnect
                  </button>
                )}
                <button
                  onClick={() => void run({ type: "disconnect", id: item.id })}
                >
                  Disconnect
                </button>
              </div>
            </li>
          ))}
      </ul>
      <form
        className="stack"
        onSubmit={async (event) => {
          event.preventDefault();
          setBusy(true);
          const ok =
            kind === "gmail"
              ? await run({
                  type: "gmail-connect",
                  clientId: label,
                  clientSecret: secret,
                })
              : await run({
                  type: "connection",
                  kind,
                  label: kind === "apify" ? "Apify" : label,
                  identity,
                  secret,
                });
          if (ok) {
            setSecret("");
            setLabel("");
            setIdentity("");
          }
          setBusy(false);
        }}
      >
        {!inboxOnly && (
          <Field
            label="Connection type"
            note="Choose the service or account you want to connect."
          >
            <Dropdown
              value={kind}
              options={[
                { value: "apify", label: "Apify" },
                { value: "gmail", label: "Gmail" },
                { value: "site", label: "Career-site login" },
              ]}
              onChange={(value) => {
                setKind(value);
                setLabel("");
                setIdentity("");
                setSecret("");
              }}
            />
          </Field>
        )}
        {kind === "gmail" && (
          <>
            <p className="muted">
              Link a read-only inbox with a Google OAuth desktop client.
            </p>
            <Field
              label="Google OAuth client ID"
              note="Paste the client ID from your Google Cloud OAuth desktop app."
            >
              <input
                value={label}
                onChange={(event) => setLabel(event.target.value)}
                required
              />
            </Field>
          </>
        )}
        {kind === "site" && (
          <div className="fields">
            <Field
              label="Career site"
              note="Enter the site you use to sign in to this employer’s portal."
            >
              <input
                value={label}
                onChange={(event) => setLabel(event.target.value)}
                required
              />
            </Field>
            <Field
              label="Application identity"
              note="Enter the email address or username you use on this site."
            >
              <input
                value={identity}
                onChange={(event) => setIdentity(event.target.value)}
                required
              />
            </Field>
          </div>
        )}
        <Field
          label={
            kind === "gmail"
              ? "Google OAuth client secret"
              : kind === "apify"
                ? "Apify token"
                : "Password"
          }
          note={
            kind === "gmail"
              ? "Use the secret from the same Google Cloud OAuth desktop app."
              : "Falcon stores this value in your operating system’s secure storage."
          }
        >
          <input
            type="password"
            autoComplete="off"
            value={secret}
            onChange={(event) => setSecret(event.target.value)}
            required
          />
        </Field>
        <div>
          <button type="submit" className="primary" disabled={busy}>
            {busy
              ? "Connecting…"
              : kind === "gmail"
                ? "Authorize Gmail"
                : "Save connection"}
          </button>
        </div>
      </form>
    </Panel>
  );
}
