import type { ReasoningEffort } from "../../shared/model-api";
import { Dropdown } from "./dropdown";

export function effortLabel(level: ReasoningEffort) {
  if (level === "xhigh") return "Extra high";
  if (level === "max") return "Maximum";
  return level.charAt(0).toUpperCase() + level.slice(1).replace(/[_-]/g, " ");
}

export function ModelEffortPicker({
  label,
  levels,
  value,
  onChange,
}: {
  label: string;
  levels: readonly ReasoningEffort[];
  value?: ReasoningEffort;
  onChange: (effort: ReasoningEffort | undefined) => void;
}) {
  if (!levels.length && !value) return null;
  const options = levels.map((level) => ({
    value: level,
    label: effortLabel(level),
    disabled: false,
  }));
  if (value && !levels.includes(value))
    options.push({ value, label: "Unavailable", disabled: true });

  return (
    <span className="sp-field sp-route-effort">
      <span className="sp-field-label">Effort</span>
      <Dropdown
        appearance="setup"
        label={`${label} effort`}
        value={value ?? ""}
        options={[{ value: "", label: "Default" }, ...options]}
        onChange={(effort) => onChange(effort || undefined)}
      />
    </span>
  );
}
