import { useEffect, useRef, useState } from "react";
import type { SetupDrafts, SetupSecretKind } from "../shared/types";
import type { Run } from "./ui";

export function useSetupDraft<Key extends keyof SetupDrafts>(
  key: Key,
  initial: NonNullable<SetupDrafts[Key]>,
  run: Run | null,
) {
  type Value = NonNullable<SetupDrafts[Key]>;
  const latest = useRef(initial);
  const [value, setValue] = useState(initial);

  function update(change: (current: Value) => Value) {
    const next = change(latest.current);
    latest.current = next;
    setValue(next);
    void run?.({ type: "setup-draft", patch: { [key]: next } });
  }

  return [value, update] as const;
}

export function useSetupSecret(kind: SetupSecretKind, run: Run) {
  const [value, setValue] = useState("");
  const edited = useRef(false);

  useEffect(() => {
    let mounted = true;
    void window.falcon
      .setupSecret(kind)
      .then((saved) => {
        if (mounted && !edited.current) setValue(saved);
      })
      .catch(() => {});
    return () => {
      mounted = false;
    };
  }, [kind]);

  function update(next: string) {
    edited.current = true;
    setValue(next);
    void run({ type: "setup-secret", kind, value: next });
  }

  return [value, update] as const;
}
