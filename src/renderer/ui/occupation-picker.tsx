import {
  useCallback,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type KeyboardEvent,
} from "react";
import { createPortal } from "react-dom";
import { Check, ChevronDown, Search, X } from "lucide-react";
import {
  fieldFor,
  fields,
  foldOccupation,
  normalizeFields,
} from "../../shared/occupations";
import { positionDropdown } from "./dropdown";
import "./occupation-picker.css";

export function FieldPicker({
  values,
  onChange,
  appearance,
}: {
  values: string[];
  onChange: (values: string[]) => void;
  appearance?: "setup";
}) {
  const id = useId();
  const root = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const menu = useRef<HTMLDivElement>(null);
  const search = useRef<HTMLInputElement>(null);
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [highlight, setHighlight] = useState<string | null>(null);
  const selection = normalizeFields(values);
  const selected = new Set(selection);
  const words = foldOccupation(query).split(" ").filter(Boolean);
  const exact = words.length ? fieldFor(query)?.id : undefined;
  const matches = fields.filter(
    ({ id, keywords }) =>
      id === exact || words.every((word) => keywords.includes(word)),
  );
  if (exact)
    matches.sort((a, b) => Number(b.id === exact) - Number(a.id === exact));
  const visible = matches.map((field) => field.id);
  const active =
    highlight && visible.includes(highlight)
      ? highlight
      : words.length
        ? visible[0]
        : undefined;
  const optionId = (value: string) => `${id}-${encodeURIComponent(value)}`;
  const activeId = active ? optionId(active) : undefined;
  const close = useCallback(() => {
    setOpen(false);
    setQuery("");
    setHighlight(null);
  }, []);

  useLayoutEffect(() => {
    if (open) search.current?.focus({ preventScroll: true });
  }, [open]);

  useLayoutEffect(() => {
    const button = trigger.current;
    const popup = menu.current;
    if (!open || !button || !popup) return;
    const position = (event?: Event) => {
      if (event?.target instanceof Node && popup.contains(event.target)) return;
      if (!positionDropdown(button, popup, 350)) close();
    };
    const closeOutside = (event: Event) => {
      if (
        event.target instanceof Node &&
        !root.current?.contains(event.target) &&
        !popup.contains(event.target)
      )
        close();
    };
    position();
    window.addEventListener("resize", position);
    window.addEventListener("scroll", position, true);
    document.addEventListener("pointerdown", closeOutside, true);
    document.addEventListener("focusin", closeOutside);
    return () => {
      window.removeEventListener("resize", position);
      window.removeEventListener("scroll", position, true);
      document.removeEventListener("pointerdown", closeOutside, true);
      document.removeEventListener("focusin", closeOutside);
    };
  }, [open, visible.length, close]);

  useLayoutEffect(() => {
    if (open && activeId)
      document.getElementById(activeId)?.scrollIntoView({ block: "nearest" });
  }, [open, activeId]);

  function toggle(value: string) {
    if (selected.has(value)) {
      onChange(selection.filter((item) => item !== value));
    } else {
      onChange([...selection, value]);
    }
  }

  function handleSearchKey(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === "Escape") {
      event.preventDefault();
      close();
      trigger.current?.focus({ preventScroll: true });
    } else if (event.key === "Tab") {
      close();
      trigger.current?.focus({ preventScroll: true });
    } else if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      const index = active ? visible.indexOf(active) : -1;
      const next =
        event.key === "ArrowDown"
          ? Math.min(index + 1, visible.length - 1)
          : index < 0
            ? visible.length - 1
            : Math.max(index - 1, 0);
      setHighlight(visible[next] ?? null);
    } else if (event.key === "Enter") {
      event.preventDefault();
      if (active) toggle(active);
    }
  }

  return (
    <div ref={root} className="occupation-picker" data-own-enter>
      <button
        ref={trigger}
        type="button"
        className={
          appearance === "setup" ? "sp-picker-trigger" : "dropdown-trigger"
        }
        aria-expanded={open}
        aria-controls={open ? `${id}-menu` : undefined}
        onClick={() => (open ? close() : setOpen(true))}
        onKeyDown={(event) => {
          if (event.key !== "ArrowDown") return;
          event.preventDefault();
          setHighlight(visible[0] ?? null);
          setOpen(true);
        }}
      >
        <span>Choose fields</span>
        <ChevronDown size={16} aria-hidden="true" />
      </button>
      {!!selection.length && (
        <div className="occupation-selection" aria-label="Selected fields">
          {selection.map((value) => {
            const label = fieldFor(value)?.label ?? value;
            return (
              <button
                type="button"
                key={value}
                aria-label={`Remove ${label}`}
                onClick={() => {
                  onChange(selection.filter((item) => item !== value));
                  trigger.current?.focus({ preventScroll: true });
                }}
              >
                {label}
                <X size={13} aria-hidden="true" />
              </button>
            );
          })}
        </div>
      )}
      {open &&
        createPortal(
          <div id={`${id}-menu`} ref={menu} className="occupation-menu">
            <label className="occupation-search">
              <Search size={15} aria-hidden="true" />
              <input
                ref={search}
                type="text"
                role="combobox"
                aria-label="Search fields"
                aria-autocomplete="list"
                aria-expanded="true"
                aria-controls={`${id}-list`}
                aria-activedescendant={activeId}
                placeholder="Search fields"
                value={query}
                onChange={(event) => {
                  setQuery(event.target.value);
                  setHighlight(null);
                }}
                onKeyDown={handleSearchKey}
              />
            </label>
            <div
              id={`${id}-list`}
              className="occupation-options picker-scroll"
              role="listbox"
              aria-label="Fields of work"
              aria-multiselectable="true"
            >
              {matches.map(({ label: name, id: value, hint }) => {
                const checked = selected.has(value);
                return (
                  <div
                    id={optionId(value)}
                    key={value}
                    role="option"
                    aria-label={name}
                    aria-describedby={`${optionId(value)}-hint`}
                    aria-selected={checked}
                    data-active={active === value || undefined}
                    onMouseDown={(event) => event.preventDefault()}
                    onPointerMove={() => setHighlight(value)}
                    onClick={() => toggle(value)}
                  >
                    <span>
                      {name}
                      <small id={`${optionId(value)}-hint`}>{hint}</small>
                    </span>
                    {checked && <Check size={16} aria-hidden="true" />}
                  </div>
                );
              })}
              {!visible.length && (
                <p className="occupation-empty" role="status">
                  No fields match your search.
                </p>
              )}
            </div>
          </div>,
          document.body,
        )}
    </div>
  );
}
