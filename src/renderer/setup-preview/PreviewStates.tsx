import {
  createContext,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from "react";
import { RotateCcw, SlidersHorizontal, X } from "lucide-react";

/* Preview only. Switches that stand in for what the desktop process would
   detect, so every state of the setup can be seen without wiring. */

export const FIRST_PREVIEW_STEP = 4;
export type Chat = "new" | "idle" | "thinking" | "limit";
export type Gmail = "none" | "waiting" | "connected" | "failed";
export type RulesImport = "idle" | "reading" | "done" | "failed";
export interface Source {
  name: string;
  note: string;
  on: boolean;
  paid: boolean;
  budget: number;
}

export interface PreviewState {
  library: "filled" | "empty";
  ownRules: "some" | "none";
  rulesImport: RulesImport;
  chat: Chat;
  occupations: string[];
  sources: Source[];
  apifyToken: boolean;
  secretStore: boolean;
  googleClient: boolean;
  gmail: Gmail;
}

export const OCCUPATIONS = [
  "Softwareentwickler",
  "Data Engineer",
  "Machine Learning Engineer",
];
const SOURCES: Source[] = [
  {
    name: "Arbeitnow",
    note: "Free · public job board",
    on: true,
    paid: false,
    budget: 0,
  },
  {
    name: "Bundesagentur für Arbeit",
    note: "Free · federal job search",
    on: true,
    paid: false,
    budget: 0,
  },
  {
    name: "LinkedIn",
    note: "Through Apify · paid per result",
    on: false,
    paid: true,
    budget: 50,
  },
  {
    name: "Indeed",
    note: "Through Apify · paid per result",
    on: false,
    paid: true,
    budget: 50,
  },
  {
    name: "StepStone",
    note: "Through Apify · paid per result",
    on: false,
    paid: true,
    budget: 50,
  },
];

export const initialState: PreviewState = {
  library: "filled",
  ownRules: "some",
  rulesImport: "idle",
  chat: "idle",
  occupations: OCCUPATIONS,
  sources: SOURCES,
  apifyToken: false,
  secretStore: true,
  googleClient: false,
  gmail: "none",
};

/* Preview steps in order, starting at FIRST_PREVIEW_STEP. */
export const PREVIEW_STEPS = [
  "Tailoring",
  "Rules",
  "Conversation",
  "Answers",
  "Search",
  "Sources",
  "Inbox",
] as const;

type Store = {
  state: PreviewState;
  set: (patch: Partial<PreviewState>) => void;
};
const Context = createContext<Store>({ state: initialState, set: () => {} });
export const usePreview = () => useContext(Context);

export function PreviewProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState(initialState);
  const set = (patch: Partial<PreviewState>) =>
    setState((current) => ({ ...current, ...patch }));
  return <Context.Provider value={{ state, set }}>{children}</Context.Provider>;
}

/* What the real setup would refuse on each step, from the same rules. */
export function blocked(step: number, state: PreviewState): string | null {
  const name = PREVIEW_STEPS[step - FIRST_PREVIEW_STEP];
  if (name === "Search" && !state.occupations.length)
    return "Add at least one occupation before continuing.";
  if (name === "Sources" && !state.sources.some((source) => source.on))
    return "Turn on at least one source before continuing.";
  return null;
}

function Choice<T extends string | boolean>({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: T;
  options: [T, string][];
  onChange: (value: T) => void;
}) {
  return (
    <div className="ps-row">
      <span>{label}</span>
      <div className="ps-options" role="radiogroup" aria-label={label}>
        {options.map(([option, text]) => (
          <button
            key={String(option)}
            role="radio"
            aria-checked={value === option}
            onClick={() => onChange(option)}
          >
            {text}
          </button>
        ))}
      </div>
    </div>
  );
}

export function StatesPanel({
  step,
  count,
  onJump,
}: {
  step: number;
  count: number;
  onJump: (step: number) => void;
}) {
  const { state, set } = usePreview();
  const [open, setOpen] = useState(false);
  useEffect(() => {
    function key(event: KeyboardEvent) {
      if (event.ctrlKey && event.key === ".") {
        event.preventDefault();
        setOpen((value) => !value);
      }
      if (event.key === "Escape") setOpen(false);
    }
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, []);
  const anyFree = state.sources.some((s) => !s.paid && s.on);
  const anyPaid = state.sources.some((s) => s.paid && s.on);

  return (
    <>
      <button
        className="ps-trigger"
        aria-expanded={open}
        onClick={() => setOpen(!open)}
        title="Preview states (Ctrl + .)"
      >
        <SlidersHorizontal size={14} />
        Preview states
      </button>
      {open && (
        <aside className="ps-panel" aria-label="Preview states" data-own-enter>
          <header>
            <span>
              <strong>Preview states</strong>
              <small>Only in this preview. The real app detects these.</small>
            </span>
            <button
              className="ps-icon"
              aria-label="Close"
              onClick={() => setOpen(false)}
            >
              <X size={16} />
            </button>
          </header>
          <div className="ps-body">
            <section>
              <h2>Go to</h2>
              <div className="ps-jump">
                {Array.from(
                  { length: count - FIRST_PREVIEW_STEP + 2 },
                  (_, index) => index + FIRST_PREVIEW_STEP,
                ).map((target) => (
                  <button
                    key={target}
                    aria-pressed={step === target}
                    onClick={() => onJump(target)}
                  >
                    {target === count + 1 ? "Done" : target}
                  </button>
                ))}
              </div>
            </section>
            <section>
              <h2>Tailoring</h2>
              <Choice
                label="Extra work"
                value={state.library}
                options={[
                  ["filled", "Two entries"],
                  ["empty", "Empty"],
                ]}
                onChange={(library) => set({ library })}
              />
            </section>
            <section>
              <h2>Rules</h2>
              <Choice
                label="Your own rules"
                value={state.ownRules}
                options={[
                  ["some", "Some"],
                  ["none", "None"],
                ]}
                onChange={(ownRules) => set({ ownRules })}
              />
              <Choice
                label="Import from a file"
                value={state.rulesImport}
                options={[
                  ["idle", "Not started"],
                  ["reading", "Reading"],
                  ["done", "Imported"],
                  ["failed", "Failed"],
                ]}
                onChange={(rulesImport) => set({ rulesImport })}
              />
            </section>
            <section>
              <h2>Conversation</h2>
              <Choice
                label="Falcon"
                value={state.chat}
                options={[
                  ["new", "Just started"],
                  ["idle", "Ready"],
                  ["thinking", "Writing a reply"],
                  ["limit", "Usage limit"],
                ]}
                onChange={(chat) => set({ chat })}
              />
            </section>
            <section>
              <h2>Search and sources</h2>
              <Choice
                label="Occupations"
                value={state.occupations.length > 0}
                options={[
                  [true, "Filled"],
                  [false, "Empty"],
                ]}
                onChange={(filled) =>
                  set({ occupations: filled ? OCCUPATIONS : [] })
                }
              />
              <Choice
                label="Free sources"
                value={anyFree}
                options={[
                  [true, "On"],
                  [false, "Off"],
                ]}
                onChange={(on) =>
                  set({
                    sources: state.sources.map((s) =>
                      s.paid ? s : { ...s, on },
                    ),
                  })
                }
              />
              <Choice
                label="Paid sources"
                value={anyPaid}
                options={[
                  [false, "Off"],
                  [true, "On"],
                ]}
                onChange={(on) =>
                  set({
                    sources: state.sources.map((s) =>
                      s.paid ? { ...s, on } : s,
                    ),
                  })
                }
              />
              <Choice
                label="Apify token"
                value={state.apifyToken}
                options={[
                  [false, "Missing"],
                  [true, "Saved"],
                ]}
                onChange={(apifyToken) => set({ apifyToken })}
              />
            </section>
            <section>
              <h2>Inbox</h2>
              <Choice
                label="Secret store"
                value={state.secretStore}
                options={[
                  [true, "Available"],
                  [false, "Unavailable"],
                ]}
                onChange={(secretStore) => set({ secretStore })}
              />
              <Choice
                label="Google client"
                value={state.googleClient}
                options={[
                  [false, "Not saved"],
                  [true, "Saved"],
                ]}
                onChange={(googleClient) => set({ googleClient })}
              />
              <Choice
                label="Gmail"
                value={state.gmail}
                options={[
                  ["none", "Not connected"],
                  ["waiting", "Waiting for Google"],
                  ["connected", "Connected"],
                  ["failed", "Failed"],
                ]}
                onChange={(gmail) => set({ gmail })}
              />
            </section>
          </div>
          <footer>
            <button className="ps-reset" onClick={() => set(initialState)}>
              <RotateCcw size={14} />
              Reset everything
            </button>
            <small>
              <kbd>Ctrl</kbd> <kbd>.</kbd> toggles this panel
            </small>
          </footer>
        </aside>
      )}
    </>
  );
}
