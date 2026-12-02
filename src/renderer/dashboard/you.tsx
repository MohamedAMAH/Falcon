/* The "You" section: what Falcon knows about you and how it writes for you.
   Design preview: it reads your real CV and places, but edits stay on this
   screen and are not saved yet. Settings keeps the working versions. */
import { useState } from "react";
import { FileText, Plus, Trash2 } from "lucide-react";
import { kindLabel } from "../../shared/documents";
import { fieldFor } from "../../shared/occupations";
import { opportunityLabel } from "../../shared/opportunities";
import { placeLabel } from "../../shared/places";
import { Switch } from "../setup/steps";
import { date } from "../ui";
import { modeList } from "./live";
import { cx, useDash } from "./state";
import { Panel } from "./ui";

function PreviewHead({ title, note }: { title: string; note: string }) {
  return (
    <header className="db-head">
      <div>
        <h1>{title}</h1>
        <p>{note}</p>
      </div>
      <span
        className="db-you-preview"
        title="Edits on this page are not saved yet"
      >
        Preview · not saved yet
      </span>
    </header>
  );
}

type Rule = { id: number; text: string; on: boolean };
let nextId = 1;
const rules = (...texts: string[]): Rule[] =>
  texts.map((text) => ({ id: nextId++, text, on: true }));

/* A list of plain sentences, each with a switch, editable in place. */
function RuleList({
  initial,
  placeholder,
  label,
}: {
  initial: Rule[];
  placeholder: string;
  label: string;
}) {
  const [items, setItems] = useState(initial);
  const [draft, setDraft] = useState("");
  const update = (id: number, change: Partial<Rule>) =>
    setItems((list) =>
      list.map((item) => (item.id === id ? { ...item, ...change } : item)),
    );
  const add = () => {
    const text = draft.trim();
    if (!text) return;
    setItems((list) => [...list, { id: nextId++, text, on: true }]);
    setDraft("");
  };
  return (
    <div className="db-rules">
      <ol className="db-rule-list" aria-label={label}>
        {items.map((item, index) => (
          <li key={item.id} className={cx(!item.on && "is-off")}>
            <span className="db-rule-number">{index + 1}</span>
            <input
              className="db-rule-text"
              value={item.text}
              aria-label={`${label} ${index + 1}`}
              onChange={(event) =>
                update(item.id, { text: event.target.value })
              }
            />
            <Switch
              on={item.on}
              label={`Use rule ${index + 1}`}
              onChange={(on) => update(item.id, { on })}
            />
            <button
              type="button"
              className="db-icon-button"
              aria-label={`Delete rule ${index + 1}`}
              onClick={() =>
                setItems((list) => list.filter(({ id }) => id !== item.id))
              }
            >
              <Trash2 size={15} />
            </button>
          </li>
        ))}
      </ol>
      <form
        className="db-rule-add"
        onSubmit={(event) => {
          event.preventDefault();
          add();
        }}
      >
        <input
          className="db-rule-text"
          value={draft}
          placeholder={placeholder}
          aria-label={`New ${label.toLowerCase()}`}
          onChange={(event) => setDraft(event.target.value)}
        />
        <button
          type="submit"
          className="db-button db-button-small"
          disabled={!draft.trim()}
        >
          <Plus size={14} /> Add
        </button>
      </form>
    </div>
  );
}

/* Profile and CV */
export function ProfileScreen() {
  const { data, run } = useDash();
  const profile = data.settings.profile;
  const resume = profile.masters[profile.originalLanguage];
  const cv = data.documents.find((item) => item.id === profile.source);
  const others = data.documents.filter(
    (item) => item.kind !== "cv" && item.kind !== "cover_letter",
  );
  const [header, setHeader] = useState({
    name: resume ? `${resume.firstName} ${resume.lastName}`.trim() : "",
    title: resume?.headline || "Software Engineer",
    email: resume?.email ?? "",
    phone: resume?.phone ?? "",
    location: resume?.location ?? "",
  });
  const links = resume?.links ?? [];
  const open = (id: string) =>
    void run({ type: "open-file", group: "originals", id });
  return (
    <div className="db-page">
      <PreviewHead
        title="Profile and CV"
        note="What Falcon tailors from: your CV, your attachments and the facts it may use."
      />
      <div className="db-you-grid">
        <Panel
          title="Your CV"
          note="The base every tailored CV is written from"
        >
          {cv ? (
            <div className="db-you-file">
              <FileText size={18} aria-hidden="true" />
              <span>
                <strong>{cv.filename}</strong>
                <small>Imported {date(cv.imported)}</small>
              </span>
              <button
                type="button"
                className="db-button db-button-small"
                onClick={() => open(cv.id)}
              >
                Open
              </button>
            </div>
          ) : (
            <p className="db-you-empty">No CV yet. Add one in Settings.</p>
          )}
          <h3 className="db-you-sub">Attachments</h3>
          {others.length ? (
            <ul className="db-you-files">
              {others.map((item) => (
                <li key={item.id} className="db-you-file">
                  <FileText size={16} aria-hidden="true" />
                  <span>
                    <strong>{item.filename}</strong>
                    <small>{kindLabel(item.kind)}</small>
                  </span>
                  <button
                    type="button"
                    className="db-button db-button-small"
                    onClick={() => open(item.id)}
                  >
                    Open
                  </button>
                </li>
              ))}
            </ul>
          ) : (
            <p className="db-you-empty">
              No references or certificates attached yet.
            </p>
          )}
        </Panel>

        <Panel
          title="CV header"
          note="Printed at the top of every CV and letter, exactly like this"
        >
          <div className="db-you-header-preview" aria-hidden="true">
            <strong>{header.name || "Your name"}</strong>
            <span>{header.title}</span>
            <small>
              {[header.email, header.phone, header.location]
                .filter(Boolean)
                .join("  ·  ")}
            </small>
            {links.length > 0 && (
              <small>{links.map((link) => link.label).join("  ·  ")}</small>
            )}
          </div>
          <div className="db-you-fields">
            {(
              [
                ["name", "Name"],
                ["title", "Title", "The same on every CV"],
                ["email", "Email"],
                ["phone", "Phone"],
                ["location", "City and country"],
              ] as const
            ).map(([key, label, hint]) => (
              <label key={key} className="db-you-field">
                <span>{label}</span>
                <input
                  value={header[key]}
                  onChange={(event) =>
                    setHeader({ ...header, [key]: event.target.value })
                  }
                />
                {hint && <small>{hint}</small>}
              </label>
            ))}
          </div>
        </Panel>

        <Panel
          title="Facts Falcon may use"
          note="True things missing from the CV or written differently there. Falcon never invents beyond the CV and these."
          className="db-you-wide"
        >
          <RuleList
            label="Fact"
            initial={[]}
            placeholder="For example: German at B1, currently taking a B2 course"
          />
        </Panel>
      </div>
    </div>
  );
}

/* Tailoring rules */
export function TailoringScreen() {
  const [hideStudent, setHideStudent] = useState(true);
  const [studentDates, setStudentDates] = useState("2024 – Present");
  const [otherDates, setOtherDates] = useState("2024 – 2026");
  return (
    <div className="db-page">
      <PreviewHead
        title="Tailoring rules"
        note="How Falcon writes your CV and cover letter for each job."
      />
      <div className="db-you-grid">
        <Panel
          title="Level per job"
          note="Which level the CV shows. The first rule that matches wins, and you can still change it on any job."
        >
          <ul className="db-you-levels">
            {[
              ["Werkstudent, thesis or internship", "Master's student"],
              ["Junior or entry level", "Software Engineer"],
              ["Anything else", "Software Engineer"],
            ].map(([when, show], index) => (
              <li key={when}>
                <span className="db-rule-number">{index + 1}</span>
                <span>
                  <small>When the job is</small>
                  <strong>{when}</strong>
                </span>
                <span>
                  <small>Show as</small>
                  <strong>{show}</strong>
                </span>
              </li>
            ))}
          </ul>
        </Panel>

        <Panel
          title="Degree dates"
          note="How the CV dates the degree you are still finishing, per kind of job."
        >
          <div className="db-you-fields">
            <label className="db-you-field">
              <span>Student jobs</span>
              <input
                value={studentDates}
                onChange={(event) => setStudentDates(event.target.value)}
              />
              <small>Werkstudent, thesis, internship</small>
            </label>
            <label className="db-you-field">
              <span>Other jobs</span>
              <input
                value={otherDates}
                onChange={(event) => setOtherDates(event.target.value)}
              />
              <small>Full and part time</small>
            </label>
          </div>
          <div className="db-you-toggle">
            <span>
              <strong>Hide student wording</strong>
              <small>On other jobs, the CV never says “student”.</small>
            </span>
            <Switch
              on={hideStudent}
              onChange={setHideStudent}
              label="Hide student wording"
            />
          </div>
        </Panel>

        <Panel
          title="CV writing rules"
          note="Plain sentences Falcon follows on every CV. Switch one off to pause it."
        >
          <RuleList
            label="CV rule"
            placeholder="Add a rule for every CV"
            initial={rules(
              "Keep the title Software Engineer on every CV.",
              "Fill one page to the bottom with what fits the job best.",
              "Never add facts that are not in the CV or the facts list.",
              "Lead each role with the work closest to the posting.",
            )}
          />
        </Panel>

        <Panel
          title="Cover letter rules"
          note="Falcon follows these on every letter."
        >
          <RuleList
            label="Letter rule"
            placeholder="Add a rule for every letter"
            initial={rules(
              "One page, at most four short paragraphs.",
              "Name the team or product from the posting in the first lines.",
              "No dashes or hyphens inside sentences.",
              "Write in the posting's language.",
            )}
          />
        </Panel>
      </div>
    </div>
  );
}

/* Preferences */
export function PreferencesScreen() {
  const { data, rankedPlaces, go } = useDash();
  const prefs = data.settings.preferences;
  return (
    <div className="db-page">
      <PreviewHead
        title="Preferences"
        note="What Falcon looks for, and how it sorts the jobs it finds."
      />
      <div className="db-you-grid">
        <Panel
          title="Places, in your order"
          note="Every job is placed in one of these, first choice first"
          action={
            <button
              type="button"
              className="db-link"
              onClick={() => go("settings", "search")}
            >
              Edit in Settings
            </button>
          }
        >
          <ol className="db-you-places">
            {prefs.places.map((place, index) => (
              <li key={index}>
                <span
                  className={cx(
                    "db-rank",
                    rankedPlaces[index]?.tone ?? "p-other",
                  )}
                >
                  {index + 1}
                </span>
                <strong>{placeLabel(place)}</strong>
                <small>{modeList(place.modes)}</small>
              </li>
            ))}
          </ol>
        </Panel>

        <Panel
          title="Fields and job types"
          note="What kind of work Falcon collects"
          action={
            <button
              type="button"
              className="db-link"
              onClick={() => go("settings", "search")}
            >
              Edit in Settings
            </button>
          }
        >
          <h3 className="db-you-sub">Fields</h3>
          <div className="db-you-chips">
            {prefs.occupations.length ? (
              prefs.occupations.map((field) => (
                <span key={field} className="db-tag">
                  {fieldFor(field)?.label ?? field}
                </span>
              ))
            ) : (
              <span className="db-you-empty">All fields</span>
            )}
          </div>
          <h3 className="db-you-sub">Job types</h3>
          <div className="db-you-chips">
            {prefs.opportunities.map((type) => (
              <span key={type} className="db-tag">
                {opportunityLabel(type)}
              </span>
            ))}
          </div>
        </Panel>

        <Panel
          title="Sorting rules"
          note="Your own rules for Strong, Possible and Filtered out. They win over Falcon's built in judgement."
          className="db-you-wide"
        >
          <RuleList
            label="Sorting rule"
            placeholder="For example: filter out jobs that need a driving licence"
            initial={rules(
              "Hands-on coding as a Werkstudent, thesis or up to 2 years experience is a strong match.",
              "Only filter for German when the posting asks for C1, fluent or native.",
              "3 or more years of experience, or Senior and Lead roles, are too senior.",
              "Support, admin, low code and manual testing roles are filtered out.",
              "Project management, consulting, SAP functional and PhD positions are filtered out.",
            )}
          />
        </Panel>
      </div>
    </div>
  );
}
