import {
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type KeyboardEvent,
} from "react";
import { Check, ChevronDown } from "lucide-react";

export interface PickerOption {
  value: string;
  label: string;
  note?: string;
  badge?: string;
}

/* A listbox dropdown for the setup preview: trigger shows the choice and its
   note, the menu shows every option with its note and an optional badge. */
export function Picker({
  value,
  options,
  onChange,
  label,
  disabled,
}: {
  value: string;
  options: PickerOption[];
  onChange: (value: string) => void;
  label: string;
  disabled?: boolean;
}) {
  const id = useId();
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const [upward, setUpward] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const list = useRef<HTMLUListElement>(null);
  const selected = Math.max(
    0,
    options.findIndex((option) => option.value === value),
  );
  const current = options[selected];

  useLayoutEffect(() => {
    if (!open) return;
    const box = trigger.current?.getBoundingClientRect();
    const height = list.current?.offsetHeight ?? 0;
    if (box)
      setUpward(
        box.bottom + height + 16 > window.innerHeight && box.top > height + 16,
      );
    list.current?.focus({ preventScroll: true });
  }, [open]);

  useEffect(() => {
    if (!open) return;
    function outside(event: PointerEvent) {
      if (!root.current?.contains(event.target as Node)) setOpen(false);
    }
    document.addEventListener("pointerdown", outside);
    return () => document.removeEventListener("pointerdown", outside);
  }, [open]);

  function show() {
    setActive(selected);
    setOpen(true);
  }
  function choose(index: number) {
    onChange(options[index].value);
    setOpen(false);
    trigger.current?.focus();
  }
  function onTriggerKey(event: KeyboardEvent) {
    if (["ArrowDown", "ArrowUp", "Enter", " "].includes(event.key)) {
      event.preventDefault();
      show();
    }
  }
  function onListKey(event: KeyboardEvent) {
    const last = options.length - 1;
    const moves: Record<string, () => void> = {
      ArrowDown: () => setActive((a) => Math.min(last, a + 1)),
      ArrowUp: () => setActive((a) => Math.max(0, a - 1)),
      Home: () => setActive(0),
      End: () => setActive(last),
      Enter: () => choose(active),
      " ": () => choose(active),
      Escape: () => {
        setOpen(false);
        trigger.current?.focus();
      },
    };
    if (event.key === "Tab") return setOpen(false);
    const move = moves[event.key];
    if (move) {
      event.preventDefault();
      event.stopPropagation();
      move();
    }
  }

  return (
    <div className="sp-picker" ref={root} data-open={open || undefined}>
      <button
        ref={trigger}
        type="button"
        className="sp-picker-trigger"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={`${id}-list`}
        aria-label={`${label}: ${current?.label}`}
        disabled={disabled}
        onClick={() => (open ? setOpen(false) : show())}
        onKeyDown={onTriggerKey}
      >
        <span className="sp-picker-value">
          <strong>{current?.label}</strong>
          {current?.badge && <em>{current.badge}</em>}
        </span>
        <ChevronDown size={16} aria-hidden="true" />
      </button>
      {open && (
        <ul
          ref={list}
          id={`${id}-list`}
          role="listbox"
          tabIndex={-1}
          data-own-enter
          aria-label={label}
          aria-activedescendant={`${id}-${active}`}
          className={upward ? "sp-picker-menu is-up" : "sp-picker-menu"}
          onKeyDown={onListKey}
        >
          {options.map((option, index) => (
            <li
              key={option.value}
              id={`${id}-${index}`}
              role="option"
              aria-selected={index === selected}
              data-active={index === active || undefined}
              onPointerEnter={() => setActive(index)}
              onClick={() => choose(index)}
            >
              <span className="sp-picker-text">
                <span>
                  <strong>{option.label}</strong>
                  {option.badge && <em>{option.badge}</em>}
                </span>
                {option.note && <small>{option.note}</small>}
              </span>
              <span className="sp-picker-check" aria-hidden="true">
                {index === selected && <Check size={15} strokeWidth={2.6} />}
              </span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
