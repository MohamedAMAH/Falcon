import {
  useContext,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type KeyboardEvent,
} from "react";
import { createPortal } from "react-dom";
import { Check, ChevronDown } from "lucide-react";
import { FieldContext } from "../ui";

type Option<Value> = {
  value: Value;
  label: string;
  detail?: string;
  disabled?: boolean;
};

export function positionDropdown(
  button: HTMLElement,
  menu: HTMLElement,
  maxHeight = 254,
) {
  const rect = button.getBoundingClientRect();
  const viewport = document.documentElement;
  if (rect.bottom <= 0 || rect.top >= viewport.clientHeight) return false;
  const gap = 5;
  const edge = 8;
  menu.style.width = `${rect.width}px`;
  menu.style.left = `${rect.left}px`;
  const below = viewport.clientHeight - rect.bottom - gap - edge;
  const above = rect.top - gap - edge;
  const desired = Math.min(maxHeight, menu.scrollHeight);
  const aboveTrigger = below < desired && above > below;
  menu.style.maxHeight = `${Math.min(maxHeight, aboveTrigger ? above : below)}px`;
  menu.style.top = aboveTrigger ? "auto" : `${rect.bottom + gap}px`;
  menu.style.bottom = aboveTrigger
    ? `${window.innerHeight - rect.top + gap}px`
    : "auto";
  return true;
}

export function Dropdown<Value extends string | number>({
  value,
  options,
  onChange,
  label,
  valueLabel,
  placeholder,
  appearance,
  descriptionId,
}: {
  value: Value;
  options: readonly (Option<Value> | Value)[];
  onChange: (value: Value) => void;
  label?: string;
  valueLabel?: string;
  placeholder?: string;
  appearance?: "setup";
  descriptionId?: string;
}) {
  const field = useContext(FieldContext);
  const listId = useId();
  const trigger = useRef<HTMLButtonElement>(null);
  const list = useRef<HTMLUListElement>(null);
  const search = useRef({ prefix: "", time: 0 });
  const [highlight, setHighlight] = useState<number | null>(null);
  const items = options.map((option) =>
    typeof option === "object"
      ? option
      : {
          value: option,
          label: String(option),
          disabled: false,
          detail: undefined,
        },
  );
  const selected = items.findIndex((option) => option.value === value);
  const enabled = items.flatMap((option, index) =>
    option.disabled ? [] : [index],
  );
  const first = enabled[0];
  const start = enabled.includes(selected) ? selected : first;
  const active =
    highlight === null || first === undefined
      ? null
      : enabled.includes(highlight)
        ? highlight
        : start;
  const open = active !== null;

  useLayoutEffect(() => {
    const button = trigger.current;
    const menu = list.current;
    if (!open || !button || !menu) return;

    const closeOutside = (event: PointerEvent) => {
      if (
        event.target instanceof Node &&
        !button.contains(event.target) &&
        !menu.contains(event.target)
      ) {
        close();
      }
    };

    const position = (event?: Event) => {
      if (event?.target === menu) return;
      if (!positionDropdown(button, menu)) close();
    };

    position();
    window.addEventListener("resize", position);
    window.addEventListener("scroll", position, true);
    document.addEventListener("pointerdown", closeOutside, true);
    return () => {
      window.removeEventListener("resize", position);
      window.removeEventListener("scroll", position, true);
      document.removeEventListener("pointerdown", closeOutside, true);
    };
  }, [open, items.length]);

  useLayoutEffect(() => {
    const menu = list.current;
    if (!menu || active === null) return;
    const row = menu.children[active] as HTMLElement | undefined;
    if (!row) return;
    const style = getComputedStyle(menu);
    const offset = row.offsetTop - menu.scrollTop;
    const top = offset - parseFloat(style.paddingTop);
    const bottom = offset + row.offsetHeight + parseFloat(style.paddingBottom);
    if (top < 0) menu.scrollTop += top;
    else if (bottom > menu.clientHeight)
      menu.scrollTop += bottom - menu.clientHeight;
  }, [active]);

  function close() {
    search.current = { prefix: "", time: 0 };
    setHighlight(null);
  }

  function choose(index: number) {
    const option = items[index];
    if (!option || option.disabled) return;
    close();
    if (option.value !== value) onChange(option.value);
  }

  function handleKey(event: KeyboardEvent<HTMLButtonElement>) {
    const last = enabled.at(-1) ?? first;
    switch (event.key) {
      case "ArrowDown":
      case "ArrowUp": {
        event.preventDefault();
        const direction = event.key === "ArrowDown" ? 1 : -1;
        if (active === null) {
          setHighlight(selected < 0 && direction < 0 ? last : start);
        } else {
          const next = enabled.indexOf(active) + direction;
          setHighlight(enabled[next] ?? active);
        }
        return;
      }
      case "Home":
      case "End":
        event.preventDefault();
        setHighlight(event.key === "Home" ? first : last);
        return;
      case "Enter":
      case " ":
        event.preventDefault();
        if (active === null) setHighlight(start);
        else choose(active);
        return;
      case "Escape":
        if (open) {
          event.preventDefault();
          close();
        }
        return;
    }

    if (
      event.key.length !== 1 ||
      event.altKey ||
      event.ctrlKey ||
      event.metaKey
    )
      return;
    const now = Date.now();
    const key = event.key.toLocaleLowerCase();
    const previous =
      now - search.current.time < 600 ? search.current.prefix : "";
    const prefix = previous === key ? key : previous + key;
    const from =
      enabled.indexOf(active ?? selected) + (prefix.length === 1 ? 1 : 0);
    const order = [
      ...enabled.slice(Math.max(0, from)),
      ...enabled.slice(0, Math.max(0, from)),
    ];
    const match = order.find((index) =>
      items[index].label.toLocaleLowerCase().startsWith(prefix),
    );
    search.current = { prefix, time: now };
    if (match !== undefined) {
      event.preventDefault();
      setHighlight(match);
    }
  }

  const labelId = label ? undefined : field?.labelId;
  const setup = appearance === "setup";
  return (
    <>
      <button
        ref={trigger}
        className={setup ? "sp-picker-trigger" : "dropdown-trigger"}
        type="button"
        role="combobox"
        aria-label={label}
        title={items[selected]?.detail}
        aria-labelledby={labelId}
        aria-describedby={descriptionId ?? field?.noteId}
        aria-expanded={open}
        aria-controls={open ? listId : undefined}
        aria-activedescendant={
          active !== null ? `${listId}-${active}` : undefined
        }
        disabled={first === undefined}
        onBlur={close}
        onClick={() => {
          if (open) close();
          else setHighlight(start);
        }}
        onKeyDown={handleKey}
      >
        <span className={setup ? "sp-picker-value" : undefined}>
          {valueLabel ?? items[selected]?.label ?? items[first]?.label ?? placeholder}
        </span>
        <ChevronDown size={14} aria-hidden="true" />
      </button>
      {open &&
        createPortal(
          <ul
            ref={list}
            id={listId}
            className={
              setup
                ? "sp-picker-menu sp-live-menu picker-scroll"
                : "dropdown-menu picker-scroll"
            }
            role="listbox"
            aria-label={label}
            aria-labelledby={labelId}
            onMouseDown={(event) => event.preventDefault()}
          >
            {items.map((item, index) => (
              <li
                id={`${listId}-${index}`}
                key={item.value}
                className={setup ? undefined : "dropdown-option"}
                role="option"
                aria-selected={selected === index}
                aria-disabled={item.disabled || undefined}
                data-active={active === index || undefined}
                onPointerMove={() => {
                  if (!item.disabled && active !== index) setHighlight(index);
                }}
                onClick={() => choose(index)}
              >
                <span className={setup ? "sp-picker-text" : undefined}>
                  {item.label}
                  {item.detail && <small>{item.detail}</small>}
                </span>
                {selected === index &&
                  (setup ? (
                    <span className="sp-picker-check" aria-hidden="true">
                      <Check size={12} strokeWidth={2.6} />
                    </span>
                  ) : (
                    <Check size={14} aria-hidden="true" />
                  ))}
              </li>
            ))}
          </ul>,
          document.body,
        )}
    </>
  );
}
