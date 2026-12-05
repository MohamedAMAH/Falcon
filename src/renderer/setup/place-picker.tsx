import {
  useCallback,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type KeyboardEvent,
} from "react";
import { createPortal } from "react-dom";
import { Check, ChevronDown, Search } from "lucide-react";
import {
  placeKey,
  placeSearchWords,
  searchPlaces,
  type PlaceGroup,
  type PlaceOption,
} from "../../shared/places";
import { positionDropdown } from "../dropdown";

export function PlacePicker({
  nationwide,
  groups,
  added,
  selected,
  onChange,
}: {
  nationwide?: PlaceOption;
  groups: PlaceGroup[];
  added: ReadonlySet<string>;
  selected?: PlaceOption;
  onChange: (option: PlaceOption) => void;
}) {
  const id = useId();
  const trigger = useRef<HTMLButtonElement>(null);
  const popup = useRef<HTMLDivElement>(null);
  const list = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [highlight, setHighlight] = useState<number | null>(null);
  const searching = placeSearchWords(query).length > 0;
  const nationalMatch =
    open && !searching && nationwide && !added.has(placeKey(nationwide))
      ? nationwide
      : undefined;
  const sections =
    open && !searching
      ? groups.map(({ label, options }) => ({
          label,
          options: options.filter((option) => !added.has(placeKey(option))),
        }))
      : [];
  const matches =
    open && searching
      ? searchPlaces(groups, nationwide, query)
      : [
          ...(nationalMatch ? [nationalMatch] : []),
          ...sections.flatMap(({ options }) => options),
        ];
  const active = highlight ?? (searching && matches.length ? 0 : null);
  const activeId = active === null ? undefined : `${id}-option-${active}`;
  const selectedKey = selected && placeKey(selected);
  const groupStarts = sections.map((_, index) =>
    sections
      .slice(0, index)
      .reduce(
        (start, section) => start + section.options.length,
        Number(Boolean(nationalMatch)),
      ),
  );

  const close = useCallback(() => {
    setOpen(false);
    setQuery("");
    setHighlight(null);
  }, []);

  useLayoutEffect(() => {
    if (open) input.current?.focus({ preventScroll: true });
  }, [open]);

  useLayoutEffect(() => {
    const button = trigger.current;
    const menu = popup.current;
    if (!open || !button || !menu) return;

    const position = (event?: Event) => {
      if (event?.target instanceof Node && menu.contains(event.target)) return;
      if (!positionDropdown(button, menu, 344)) close();
    };
    const closeOutside = (event: Event) => {
      if (
        event.target instanceof Node &&
        !button.contains(event.target) &&
        !menu.contains(event.target)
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
  }, [open, matches.length, close]);

  useLayoutEffect(() => {
    if (activeId)
      document.getElementById(activeId)?.scrollIntoView({ block: "nearest" });
  }, [activeId]);

  function choose(option: PlaceOption) {
    if (added.has(placeKey(option))) return;
    onChange(option);
    close();
    trigger.current?.focus({ preventScroll: true });
  }

  function jumpTo(groupIndex: number) {
    const viewport = list.current;
    const group = document.getElementById(`${id}-group-${groupIndex}`);
    if (!viewport || !group) return;
    viewport.scrollTop +=
      group.getBoundingClientRect().top - viewport.getBoundingClientRect().top;
    setHighlight(groupStarts[groupIndex]);
  }

  function handleKey(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === "Escape" || event.key === "Tab") {
      if (event.key === "Escape") event.preventDefault();
      close();
      trigger.current?.focus({ preventScroll: true });
    } else if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      const index =
        event.key === "ArrowDown"
          ? Math.min((active ?? -1) + 1, matches.length - 1)
          : active === null
            ? matches.length - 1
            : Math.max(active - 1, 0);
      if (matches[index]) setHighlight(index);
    } else if (!searching && ["PageDown", "PageUp"].includes(event.key)) {
      event.preventDefault();
      const available = sections.flatMap(({ options }, index) =>
        options.length ? [index] : [],
      );
      const group =
        event.key === "PageDown"
          ? available.find((index) => groupStarts[index] > (active ?? 0))
          : available.findLast((index) => groupStarts[index] < (active ?? 0));
      if (group !== undefined) jumpTo(group);
      else if (event.key === "PageUp" && nationalMatch) {
        if (list.current) list.current.scrollTop = 0;
        setHighlight(0);
      }
    } else if (event.key === "Enter") {
      event.preventDefault();
      if (active !== null && matches[active]) choose(matches[active]);
    }
  }

  function renderOption(option: PlaceOption, index: number) {
    const key = placeKey(option);
    const alreadyAdded = added.has(key);
    const optionId = `${id}-option-${index}`;
    return (
      <div
        key={key}
        id={optionId}
        role="option"
        aria-label={option.label}
        aria-describedby={`${optionId}-hint`}
        aria-disabled={alreadyAdded || undefined}
        aria-selected={key === selectedKey}
        data-active={index === active || undefined}
        className="sp-place-option"
        onMouseDown={(event) => event.preventDefault()}
        onClick={() => choose(option)}
      >
        <div className="sp-place-option-copy">
          <span>{option.state ? option.name : option.label}</span>
          <small id={`${optionId}-hint`}>
            {alreadyAdded && "Already added · "}
            {option.hint}
          </small>
        </div>
        {(alreadyAdded || key === selectedKey) && (
          <Check size={15} aria-hidden="true" />
        )}
      </div>
    );
  }

  return (
    <>
      <button
        ref={trigger}
        type="button"
        className="sp-picker-trigger"
        aria-label={selected ? `Place: ${selected.label}` : "Choose a place"}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={open ? `${id}-list` : undefined}
        onClick={() => (open ? close() : setOpen(true))}
      >
        <span className="sp-picker-value">
          {selected?.label ?? "Choose a place"}
        </span>
        <ChevronDown size={14} aria-hidden="true" />
      </button>
      {open &&
        createPortal(
          <div
            ref={popup}
            className="sp-picker-menu sp-live-menu sp-place-menu"
          >
            <div className="sp-place-search">
              <Search size={16} aria-hidden="true" />
              <input
                ref={input}
                role="combobox"
                aria-label="Search places"
                aria-autocomplete="list"
                aria-expanded="true"
                aria-controls={`${id}-list`}
                aria-activedescendant={activeId}
                aria-keyshortcuts="PageUp PageDown"
                placeholder="Search places"
                value={query}
                onChange={(event) => {
                  setQuery(event.target.value);
                  setHighlight(null);
                  if (list.current) list.current.scrollTop = 0;
                }}
                onKeyDown={handleKey}
              />
            </div>
            <div
              ref={list}
              id={`${id}-list`}
              role="listbox"
              aria-label="Places"
              className="sp-place-options picker-scroll"
            >
              {searching && matches.map(renderOption)}
              {nationalMatch && renderOption(nationalMatch, 0)}
              {sections.map(({ label, options }, sectionIndex) => {
                const groupId = `${id}-group-${sectionIndex}`;
                return options.length ? (
                  <div
                    key={label}
                    id={groupId}
                    role="group"
                    aria-labelledby={`${groupId}-name`}
                  >
                    <div id={`${groupId}-name`} className="sp-place-category">
                      {label}
                    </div>
                    {options.map((option, index) =>
                      renderOption(option, groupStarts[sectionIndex] + index),
                    )}
                  </div>
                ) : null;
              })}
            </div>
            {!matches.length && (
              <p className="sp-place-empty" role="status">
                No places found.
              </p>
            )}
            {!searching && (
              <div
                className="sp-place-jump"
                role="group"
                aria-label="Jump to a place category"
              >
                {sections.map(({ label, options }, index) => (
                  <button
                    key={label}
                    type="button"
                    tabIndex={-1}
                    title={`Jump to ${label.toLowerCase()}`}
                    disabled={!options.length}
                    onMouseDown={(event) => event.preventDefault()}
                    onClick={() => jumpTo(index)}
                  >
                    {label}
                  </button>
                ))}
              </div>
            )}
          </div>,
          document.body,
        )}
    </>
  );
}
