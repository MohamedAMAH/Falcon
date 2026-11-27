import { useState } from "react";
import {
  Check,
  ExternalLink,
  Plus,
  RefreshCw,
  Save,
  Trash2,
  Upload,
} from "lucide-react";
import { DOCUMENT_KINDS, kindLabel } from "../shared/documents";
import { entryTextRuns } from "../shared/resume";
import { BROWSEROS_DOWNLOAD_URL } from "../shared/types";
import type {
  Connection,
  DocumentRecord,
  Link,
  Profile,
  Provider,
  Resume,
  Section,
  Settings,
  WorkMode,
} from "../shared/types";
import {
  modelDefaults,
  occupations,
  opportunities,
  places,
} from "../main/defaults";
import { Dropdown } from "./dropdown";
import {
  date,
  Field,
  languageName,
  lines,
  numeric,
  Panel,
  type ScreenProps,
} from "./ui";

type SetupFormProps = ScreenProps & {
  onContinue?: (patch: Partial<Settings>) => Promise<void>;
};

export function ProviderSettings({ data, run, onContinue }: SetupFormProps) {
  const [form, setForm] = useState(data.settings);
  const [checking, setChecking] = useState(false);
  const [saved, setSaved] = useState(false);
  const providerNames: Record<Provider, string> = {
    codex: "Codex",
    claude: "Claude Code",
  };
  const provider = data.providers[form.provider];
  const options = (provider?.models ?? []).map(({ id, label }) => ({
    value: id,
    label,
  }));
  const modelFields = [
    {
      key: "models",
      label: "Sorting and tailoring model",
      use: "Used to sort jobs and prepare tailored documents.",
    },
    {
      key: "applyingModels",
      label: "Applying model",
      use: "Matches form questions to saved answers.",
    },
  ] as const;
  const choices = modelFields.map((field) => {
    const preferred = modelDefaults[field.key][form.provider];
    const savedModel = form[field.key][form.provider];
    const recommended = options.find((option) => option.value === preferred.id);
    const selected =
      options.find((option) => option.value === savedModel) ??
      recommended ??
      options[0];
    const hint =
      checking || !provider
        ? "Checking available models…"
        : provider.signIn !== "subscription"
          ? `Sign in to ${providerNames[form.provider]}, then select Check again.`
          : !options.length
            ? "Model list unavailable. Select Check again to reload it."
            : recommended
              ? `${recommended.label} is recommended. ${field.use}`
              : `${preferred.label} is unavailable with this subscription. ${field.use}`;
    return { ...field, hint, selected, savedModel, preferred };
  });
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
        id={onContinue ? "setup-form" : undefined}
        className="stack"
        onSubmit={async (event) => {
          event.preventDefault();
          const patch = {
            provider: form.provider,
            models: {
              ...form.models,
              [form.provider]:
                choices[0].selected?.value ?? choices[0].savedModel,
            },
            applyingModels: {
              ...form.applyingModels,
              [form.provider]:
                choices[1].selected?.value ?? choices[1].savedModel,
            },
            concurrency: form.concurrency,
            contextChars: form.contextChars,
          };
          if (onContinue) await onContinue(patch);
          else setSaved(await run({ type: "settings", patch }));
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
          {choices.map(
            ({ key, label, hint, selected, savedModel, preferred }) => (
              <Field key={key} label={label} note={hint}>
                <Dropdown
                  value={selected?.value ?? savedModel}
                  options={options}
                  placeholder={
                    savedModel === preferred.id ? preferred.label : savedModel
                  }
                  onChange={(value) => {
                    setSaved(false);
                    setForm({
                      ...form,
                      [key]: { ...form[key], [form.provider]: value },
                    });
                  }}
                />
              </Field>
            ),
          )}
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
        {!onContinue && (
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
        )}
      </form>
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

const modeLabels: Record<WorkMode, string> = {
  "on-site": "On site",
  hybrid: "Hybrid",
  remote: "Remote",
};
const holidays = [
  ["NW", "North Rhine-Westphalia"],
  ["BW", "Baden-Württemberg"],
  ["BY", "Bavaria"],
  ["BE", "Berlin"],
  ["BB", "Brandenburg"],
  ["HB", "Bremen"],
  ["HH", "Hamburg"],
  ["HE", "Hesse"],
  ["MV", "Mecklenburg-Western Pomerania"],
  ["NI", "Lower Saxony"],
  ["RP", "Rhineland-Palatinate"],
  ["SL", "Saarland"],
  ["SN", "Saxony"],
  ["ST", "Saxony-Anhalt"],
  ["SH", "Schleswig-Holstein"],
  ["TH", "Thuringia"],
];

export function PreferenceSettings({ data, run, onContinue }: SetupFormProps) {
  const [prefs, set] = useState(data.settings.preferences);
  const [holidayRegion, setHoliday] = useState(data.settings.holidayRegion);
  const [place, setPlace] = useState("");
  const [occupation, setOccupation] = useState("");
  const [saved, setSaved] = useState(false);
  const patch = (change: Partial<typeof prefs>) => {
    setSaved(false);
    set({ ...prefs, ...change });
  };
  function addPlace() {
    const name = place.trim();
    if (name && !prefs.places.some((item) => item.name === name)) {
      patch({
        places: [
          ...prefs.places,
          {
            name,
            kind: ["Ruhrgebiet", "Nordrhein-Westfalen", "Deutschland"].includes(
              name,
            )
              ? "region"
              : "municipality",
            modes: ["on-site", "hybrid", "remote"],
            required: false,
          },
        ],
      });
      setPlace("");
    }
  }
  return (
    <Panel title="Search criteria">
      <form
        id={onContinue ? "setup-form" : undefined}
        className="stack"
        onSubmit={async (event) => {
          event.preventDefault();
          const patch = { preferences: prefs, holidayRegion };
          if (onContinue) await onContinue(patch);
          else setSaved(await run({ type: "settings", patch }));
        }}
      >
        <div className="inline-entry">
          <Field
            label="Occupations"
            note="Add the German job titles you want Falcon to search for."
          >
            <input
              list="occupations"
              value={occupation}
              onChange={(event) => setOccupation(event.target.value)}
            />
          </Field>
          <button
            type="button"
            onClick={() => {
              const name = occupation.trim();
              if (name && !prefs.occupations.includes(name))
                patch({ occupations: [...prefs.occupations, name] });
              setOccupation("");
            }}
          >
            <Plus size={15} /> Add occupation
          </button>
        </div>
        <datalist id="occupations">
          {occupations.map((name) => (
            <option key={name} value={name} />
          ))}
        </datalist>
        {!!prefs.occupations.length && (
          <div className="actions">
            {prefs.occupations.map((name) => (
              <button
                key={name}
                type="button"
                aria-label={`Remove ${name}`}
                onClick={() =>
                  patch({
                    occupations: prefs.occupations.filter(
                      (item) => item !== name,
                    ),
                  })
                }
              >
                {name} <span aria-hidden="true">×</span>
              </button>
            ))}
          </div>
        )}
        <fieldset>
          <legend>Opportunity types</legend>
          <div className="actions">
            {opportunities.map((kind) => (
              <label key={kind} className="check">
                <input
                  type="checkbox"
                  checked={prefs.opportunities.includes(kind)}
                  onChange={(event) =>
                    patch({
                      opportunities: event.target.checked
                        ? [...prefs.opportunities, kind]
                        : prefs.opportunities.filter((item) => item !== kind),
                    })
                  }
                />
                {kind}
              </label>
            ))}
          </div>
          <label className="check">
            <input
              type="checkbox"
              checked={prefs.opportunityRequired}
              onChange={(event) =>
                patch({ opportunityRequired: event.target.checked })
              }
            />
            Require one of these types
          </label>
        </fieldset>
        <div className="inline-entry">
          <Field
            label="Municipalities and regions"
            note="Add a place, then choose which work modes you’d accept there."
          >
            <input
              list="places"
              value={place}
              onChange={(event) => setPlace(event.target.value)}
            />
          </Field>
          <button type="button" onClick={addPlace}>
            <Plus size={15} /> Add place
          </button>
        </div>
        <datalist id="places">
          {places.map((name) => (
            <option value={name} key={name} />
          ))}
        </datalist>
        {prefs.places.map((item, index) => {
          const updatePlace = (change: Partial<typeof item>) =>
            patch({
              places: prefs.places.map((value, i) =>
                i === index ? { ...value, ...change } : value,
              ),
            });
          return (
            <fieldset key={item.name}>
              <legend>{item.name}</legend>
              <div className="actions">
                <Field
                  label={`Place type for ${item.name}`}
                  note="Choose Region for an area that covers more than one town or city."
                >
                  <Dropdown
                    value={item.kind}
                    options={[
                      { value: "municipality", label: "Municipality" },
                      { value: "region", label: "Region" },
                    ]}
                    onChange={(kind) => updatePlace({ kind })}
                  />
                </Field>
                {(Object.keys(modeLabels) as WorkMode[]).map((mode) => (
                  <label className="check" key={mode}>
                    <input
                      type="checkbox"
                      checked={item.modes.includes(mode)}
                      onChange={(event) =>
                        updatePlace({
                          modes: event.target.checked
                            ? [...item.modes, mode]
                            : item.modes.filter((value) => value !== mode),
                        })
                      }
                    />
                    {modeLabels[mode]}
                  </label>
                ))}
                <label className="check">
                  <input
                    type="checkbox"
                    checked={item.required}
                    onChange={(event) =>
                      updatePlace({ required: event.target.checked })
                    }
                  />
                  Required
                </label>
                <button
                  type="button"
                  aria-label={`Remove ${item.name}`}
                  onClick={() =>
                    patch({
                      places: prefs.places.filter(
                        (value) => value.name !== item.name,
                      ),
                    })
                  }
                >
                  <Trash2 size={15} />
                </button>
              </div>
            </fieldset>
          );
        })}
        <fieldset>
          <legend>Weekly hours</legend>
          <div className="fields">
            <Field
              label="Minimum"
              note="Leave blank if there’s no lower limit."
            >
              <input
                type="number"
                min="0"
                max="168"
                value={prefs.hoursMin ?? ""}
                onChange={(event) =>
                  patch({ hoursMin: numeric(event.target.value) })
                }
              />
            </Field>
            <Field
              label="Maximum"
              note="Leave blank if there’s no upper limit."
            >
              <input
                type="number"
                min="0"
                max="168"
                value={prefs.hoursMax ?? ""}
                onChange={(event) =>
                  patch({ hoursMax: numeric(event.target.value) })
                }
              />
            </Field>
          </div>
          <label className="check">
            <input
              type="checkbox"
              checked={prefs.hoursRequired}
              onChange={(event) =>
                patch({ hoursRequired: event.target.checked })
              }
            />
            Require this range
          </label>
        </fieldset>
        <Field
          label="Dealbreakers"
          note="Write one reason to rule out a job per line, such as mandatory relocation."
        >
          <textarea
            rows={3}
            defaultValue={prefs.dealbreakers.join("\n")}
            onChange={(event) =>
              patch({ dealbreakers: lines(event.target.value) })
            }
          />
        </Field>
        <div className="fields">
          <Field
            label="Search again after this many minutes"
            note="Falcon checks sources again while it’s running. The minimum is 15 minutes."
          >
            <input
              type="number"
              min="15"
              value={prefs.intervalMinutes}
              onChange={(event) =>
                patch({ intervalMinutes: Number(event.target.value) })
              }
              required
            />
          </Field>
          <Field
            label="Public holidays for reminders"
            note="Follow-up reminders skip public holidays in this region."
          >
            <Dropdown
              value={holidayRegion}
              options={holidays.map(([value, label]) => ({ value, label }))}
              onChange={(value) => {
                setHoliday(value);
                setSaved(false);
              }}
            />
          </Field>
        </div>
        {!onContinue && (
          <div className="actions">
            <button className="primary" type="submit">
              Save search
            </button>
            {saved && (
              <span className="muted" role="status">
                Saved
              </span>
            )}
          </div>
        )}
      </form>
    </Panel>
  );
}

export function SourceSettings({ data, run, onContinue }: SetupFormProps) {
  const [sources, setSources] = useState(data.settings.sources);
  const [saved, setSaved] = useState(false);
  const latest = data.searches[0];
  return (
    <Panel title="Enabled sources">
      <form
        id={onContinue ? "setup-form" : undefined}
        className="stack"
        onSubmit={async (event) => {
          event.preventDefault();
          if (onContinue) await onContinue({ sources });
          else setSaved(await run({ type: "settings", patch: { sources } }));
        }}
      >
        <ul className="rows">
          {sources.map((source, index) => {
            const progress = latest?.results.find(
              (item) => item.source === source.id,
            );
            return (
              <li className="list-row" key={source.id}>
                <div>
                  <label className="check">
                    <input
                      type="checkbox"
                      checked={source.enabled}
                      onChange={(event) => {
                        setSaved(false);
                        setSources(
                          sources.map((item, i) =>
                            i === index
                              ? { ...item, enabled: event.target.checked }
                              : item,
                          ),
                        );
                      }}
                    />
                    <strong>{source.label}</strong>
                  </label>
                  <small>
                    {source.paid ? "Uses your Apify account" : "Public source"}
                    {progress &&
                      ` · ${progress.state} · ${progress.count} postings · ${progress.pages} pages`}
                  </small>
                  {progress?.message && (
                    <small
                      className={progress.state === "failed" ? "failure" : ""}
                    >
                      {progress.message}
                    </small>
                  )}
                </div>
                {source.paid && (
                  <Field
                    label="Results per run"
                    note="Cap results from this paid source. Set 0 to skip paid calls."
                  >
                    <input
                      className="short"
                      type="number"
                      min="0"
                      max="10000"
                      value={source.budget}
                      onChange={(event) => {
                        setSaved(false);
                        setSources(
                          sources.map((item, i) =>
                            i === index
                              ? { ...item, budget: Number(event.target.value) }
                              : item,
                          ),
                        );
                      }}
                    />
                  </Field>
                )}
              </li>
            );
          })}
        </ul>
        {!onContinue && (
          <div className="actions">
            <button type="submit" className="primary">
              Save sources
            </button>
            {saved && (
              <span className="muted" role="status">
                Saved
              </span>
            )}
          </div>
        )}
      </form>
    </Panel>
  );
}

/* The CV details are shown as found in the PDF. Every value can be corrected,
   but nothing can be added or removed. */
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

function Sections({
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

export function MasterEditor({
  value,
  approved,
  onSave,
  disabled,
  reviewTitle,
}: {
  value: Resume;
  approved: boolean;
  onSave: (value: Resume, approve: boolean) => Promise<void>;
  disabled?: boolean;
  reviewTitle?: string;
}) {
  const [form, set] = useState(value);
  const language = languageName[value.language];
  const clean = (resume: Resume): Resume => ({
    ...resume,
    sections: resume.sections.map((section) => ({
      ...section,
      entries: section.entries.map((entry) => ({
        ...entry,
        bullets: entry.bullets.map((bullet) => bullet.trim()),
      })),
    })),
  });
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
          if (!disabled) void onSave(clean(form), true);
        }}
      >
        <div className="cv-person">
          {cvDetails
            .filter(([key]) => value[key]?.trim())
            .map(([key, label, autoComplete, type]) => (
              <Detail
                key={key}
                label={label}
                value={form[key] ?? ""}
                autoComplete={autoComplete}
                type={type}
                change={(text) => set({ ...form, [key]: text })}
              />
            ))}
        </div>
        <LinkRows
          value={form.links}
          change={(links) => set({ ...form, links })}
          label="Profile links"
        />
        <Sections
          original={value.sections}
          value={form.sections}
          change={(sections) => set({ ...form, sections })}
        />
        {reviewTitle ? (
          <div className="cv-review-actions">
            <button
              type="submit"
              className="sp-primary sp-small"
              disabled={disabled}
            >
              <Save size={15} aria-hidden="true" /> Save
            </button>
          </div>
        ) : (
          <div className="actions">
            <button
              type="button"
              disabled={disabled}
              onClick={() => void onSave(clean(form), false)}
            >
              Save for review
            </button>
            <button type="submit" className="primary" disabled={disabled}>
              Confirm {language} CV details
            </button>
          </div>
        )}
      </form>
    </section>
  );
}

type ProfileSection = "documents" | "library" | "conversation" | "answers";

export function ProfileSettings({
  data,
  run,
  section,
  onContinue,
}: SetupFormProps & { section?: ProfileSection }) {
  const profile = data.settings.profile;
  const [kind, setKind] = useState<DocumentRecord["kind"]>("cv");
  const [tab, setTab] = useState<ProfileSection>("documents");
  const active = section ?? tab;
  const [busy, setBusy] = useState("");
  const [message, setMessage] = useState("");
  const save = (patch: Partial<Profile>) =>
    run({ type: "settings", patch: { profile: { ...profile, ...patch } } });
  const original = profile.originalLanguage;
  const second = original === "en" ? "de" : "en";
  return (
    <div className="stack">
      {!section && (
        <div className="segmented" aria-label="Profile sections">
          {(
            [
              ["documents", "Documents"],
              ["library", "Tailoring library"],
              ["conversation", "Profile conversation"],
              ["answers", "Application answers"],
            ] as const
          ).map(([key, label]) => (
            <button
              type="button"
              key={key}
              aria-pressed={tab === key}
              onClick={() => setTab(key)}
            >
              {label}
            </button>
          ))}
        </div>
      )}
      {active === "documents" && (
        <>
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
        </>
      )}
      {active === "library" && (
        <Library
          key={profile.updatedAt}
          profile={profile}
          save={save}
          onContinue={onContinue}
        />
      )}
      {active === "conversation" && (
        <Conversation
          profile={profile}
          run={run}
          save={save}
          onContinue={onContinue}
        />
      )}
      {active === "answers" && (
        <AnswerSettings
          settings={data.settings}
          run={run}
          onContinue={onContinue}
        />
      )}
    </div>
  );
}

function Library({
  profile,
  save,
  onContinue,
}: {
  profile: Profile;
  save: (patch: Partial<Profile>) => Promise<boolean>;
  onContinue?: SetupFormProps["onContinue"];
}) {
  const [library, setLibrary] = useState(profile.library);
  const [limit, setLimit] = useState(profile.pageLimit);
  const [language, setLanguage] = useState(profile.preferredLanguage);
  return (
    <Panel title="Tailoring library">
      <form
        id={onContinue ? "setup-form" : undefined}
        className="stack"
        onSubmit={(event) => {
          event.preventDefault();
          const patch = {
            library,
            pageLimit: limit,
            preferredLanguage: language,
          };
          if (onContinue)
            void onContinue({ profile: { ...profile, ...patch } });
          else void save(patch);
        }}
      >
        <div className="fields">
          <Field
            label="CV page limit"
            note="Set the maximum length of a tailored CV, from 1 to 10 pages."
          >
            <input
              type="number"
              min="1"
              max="10"
              value={limit}
              onChange={(event) => setLimit(Number(event.target.value))}
              required
            />
          </Field>
          <Field
            label="Document language"
            note="Apply this choice to the tailored CV and cover letter."
          >
            <Dropdown
              value={language}
              options={[
                {
                  value: "posting",
                  label: "Match the employer or posting language",
                },
                { value: "en", label: languageName.en },
                { value: "de", label: languageName.de },
              ]}
              onChange={setLanguage}
            />
          </Field>
        </div>
        <Sections
          original={profile.library}
          value={library}
          change={setLibrary}
        />
        {!onContinue && (
          <div>
            <button className="primary" type="submit">
              Save tailoring library
            </button>
          </div>
        )}
      </form>
    </Panel>
  );
}

function Conversation({
  profile,
  run,
  save,
  onContinue,
}: {
  profile: Profile;
  run: ScreenProps["run"];
  save: (patch: Partial<Profile>) => Promise<boolean>;
  onContinue?: SetupFormProps["onContinue"];
}) {
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [rule, setRule] = useState("");
  const [corrections, setCorrections] = useState(
    profile.corrections.join("\n"),
  );
  const [examples, setExamples] = useState(profile.examples.join("\n"));
  return (
    <>
      <Panel
        title="Profile conversation"
        action={
          <button
            disabled={busy}
            onClick={async () => {
              setBusy(true);
              await run({ type: "import-instructions" });
              setBusy(false);
            }}
          >
            Import old instructions
          </button>
        }
      >
        {profile.chat.length ? (
          <ol className="chat">
            {profile.chat.map((turn, index) => (
              <li key={index}>
                <strong>{turn.role === "user" ? "You" : "Falcon"}</strong>
                <p>{turn.text}</p>
              </li>
            ))}
          </ol>
        ) : (
          <p className="muted">
            Describe work, projects or application preferences you want to keep.
          </p>
        )}
        <form
          className="stack"
          onSubmit={async (event) => {
            event.preventDefault();
            setBusy(true);
            if (await run({ type: "chat", text: message })) setMessage("");
            setBusy(false);
          }}
        >
          <Field
            label="Message"
            note="Share a work example or correction, then review what Falcon proposes to save."
          >
            <textarea
              value={message}
              onChange={(event) => setMessage(event.target.value)}
              rows={3}
              required
            />
          </Field>
          <div>
            <button className="primary" type="submit" disabled={busy}>
              {busy
                ? "Waiting for the subscription…"
                : "Send to profile conversation"}
            </button>
          </div>
        </form>
      </Panel>
      <Panel title="Standing rules">
        <ul className="rows">
          {profile.rules.map((item) => (
            <li className="list-row" key={item.id}>
              <div>
                {item.text}
                <small>
                  {item.approved ? "Approved" : "Awaiting approval"}
                </small>
              </div>
              <div className="actions">
                <button
                  onClick={() =>
                    void save({
                      rules: profile.rules.map((other) =>
                        other.id === item.id
                          ? { ...other, approved: !other.approved }
                          : other,
                      ),
                    })
                  }
                >
                  {item.approved ? "Unapprove" : "Approve exact rule"}
                </button>
                <button
                  onClick={() =>
                    void save({
                      rules: profile.rules.filter(
                        (other) => other.id !== item.id,
                      ),
                    })
                  }
                >
                  Remove
                </button>
              </div>
            </li>
          ))}
        </ul>
        <div className="inline-entry">
          <Field
            label="Write a rule"
            note="Add a preference to apply to future drafts, such as keeping a project title unchanged."
          >
            <input
              value={rule}
              onChange={(event) => setRule(event.target.value)}
            />
          </Field>
          <button
            disabled={!rule.trim()}
            onClick={async () => {
              if (
                await save({
                  rules: [
                    ...profile.rules,
                    {
                      id: crypto.randomUUID(),
                      text: rule.trim(),
                      approved: false,
                    },
                  ],
                })
              )
                setRule("");
            }}
          >
            Add for approval
          </button>
        </div>
      </Panel>
      <Panel title="Corrections and examples">
        <form
          id={onContinue ? "setup-form" : undefined}
          className="stack"
          onSubmit={(event) => {
            event.preventDefault();
            const patch = {
              corrections: lines(corrections),
              examples: lines(examples),
            };
            if (onContinue)
              void onContinue({ profile: { ...profile, ...patch } });
            else void save(patch);
          }}
        >
          <Field
            label="Factual corrections"
            note="Correct details such as job dates or tools used. Enter one correction per line."
          >
            <textarea
              rows={4}
              value={corrections}
              onChange={(event) => setCorrections(event.target.value)}
            />
          </Field>
          <Field
            label="One-off examples"
            note="Save examples you can draw on for employer questions. Enter one per line."
          >
            <textarea
              rows={4}
              value={examples}
              onChange={(event) => setExamples(event.target.value)}
            />
          </Field>
          {!onContinue && (
            <div>
              <button className="primary" type="submit">
                Save corrections and examples
              </button>
            </div>
          )}
        </form>
      </Panel>
    </>
  );
}

function AnswerSettings({
  settings,
  run,
  onContinue,
}: {
  settings: Settings;
  run: ScreenProps["run"];
  onContinue?: SetupFormProps["onContinue"];
}) {
  const [answer, set] = useState(settings.answers);
  const [saved, setSaved] = useState(false);
  const patch = (change: Partial<typeof answer>) => {
    set({ ...answer, ...change });
    setSaved(false);
  };
  const numbers = [
    [
      "weeklyHours",
      "Weekly hours",
      "Enter the hours you’d give an employer as your expected workload.",
    ],
    [
      "annualSalary",
      "Full-time annual salary in euros",
      "Enter your expected gross annual pay for full-time roles.",
    ],
    [
      "hourlySalary",
      "Werkstudent hourly salary in euros",
      "Enter your expected gross hourly pay for student roles.",
    ],
  ] as const;
  return (
    <Panel title="Application answers">
      <form
        id={onContinue ? "setup-form" : undefined}
        className="stack"
        onSubmit={async (event) => {
          event.preventDefault();
          if (onContinue) await onContinue({ answers: answer });
          else
            setSaved(
              await run({ type: "settings", patch: { answers: answer } }),
            );
        }}
      >
        <div className="fields">
          <Field
            label="Availability"
            note="Choose how Falcon should answer questions about your start date."
          >
            <Dropdown
              value={answer.availability}
              options={[
                { value: "", label: "Choose availability" },
                { value: "immediate", label: "Immediately" },
                { value: "relative", label: "After a number of weeks" },
              ]}
              onChange={(availability) => patch({ availability })}
            />
          </Field>
          {answer.availability === "relative" && (
            <Field
              label="Weeks until you can start"
              note="Falcon counts these weeks from the day it prepares the application."
            >
              <input
                type="number"
                min="0"
                value={answer.relativeWeeks ?? ""}
                onChange={(event) =>
                  patch({ relativeWeeks: numeric(event.target.value) })
                }
                required
              />
            </Field>
          )}
        </div>
        <div className="fields">
          <Field
            label="Enrollment"
            note="Describe your current student status as you’d report it to an employer."
          >
            <input
              value={answer.enrollment}
              onChange={(event) => patch({ enrollment: event.target.value })}
            />
          </Field>
          <Field
            label="Work authorization"
            note="State where you can work and whether you need sponsorship."
          >
            <input
              value={answer.authorization}
              onChange={(event) => patch({ authorization: event.target.value })}
            />
          </Field>
        </div>
        <div className="fields">
          {numbers.map(([key, label, note]) => (
            <Field key={key} label={label} note={note}>
              <input
                type="number"
                min="0"
                step="any"
                value={answer[key] ?? ""}
                onChange={(event) =>
                  patch({ [key]: numeric(event.target.value) })
                }
              />
            </Field>
          ))}
        </div>
        <Field
          label="Personal-example questions"
          note="Choose whether Falcon can reuse a saved experience when an employer asks for an example."
        >
          <Dropdown
            value={answer.examples}
            options={[
              { value: "ask", label: "Pause and ask me" },
              { value: "use", label: "Use saved experiences" },
            ]}
            onChange={(examples) => patch({ examples })}
          />
        </Field>
        {!onContinue && (
          <div className="actions">
            <button className="primary" type="submit">
              Save application answers
            </button>
            {saved && (
              <span role="status" className="muted">
                Saved
              </span>
            )}
          </div>
        )}
      </form>
    </Panel>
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
                  {item.identity ??
                    (item.kind === "gmail"
                      ? "Read-only Gmail"
                      : item.kind === "apify"
                        ? "Apify"
                        : "Career-site identity")}
                </small>
              </div>
              <button
                onClick={() => void run({ type: "disconnect", id: item.id })}
              >
                Disconnect
              </button>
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
