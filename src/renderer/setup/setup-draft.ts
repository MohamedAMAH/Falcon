import { useEffect, useRef, useState } from "react";
import type {
  SetupDrafts,
  SetupSecretKind,
  TestedSetupKey,
} from "../../shared/types";
import type { Run } from "../ui";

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

function useCredentialDraft(kind: SetupSecretKind) {
  const [saved, setSaved] = useState("");
  const [edit, setEdit] = useState<string>();

  useEffect(() => {
    let mounted = true;
    void window.falcon
      .setupSecret(kind)
      .then(({ value, verified }) => {
        if (!mounted) return;
        if (verified) setSaved(value);
        else setEdit((current) => current ?? value);
      })
      .catch(() => {});
    return () => {
      mounted = false;
    };
  }, [kind]);

  return { value: edit ?? saved, saved, setSaved, setEdit };
}

export function useSetupSecret(kind: "gmail" | "apify", run: Run) {
  const { value, setEdit } = useCredentialDraft(kind);
  function update(next: string) {
    setEdit(next);
    if (kind === "gmail" || !next.trim())
      void run({ type: "setup-secret", kind, value: next.trim() ? next : "" });
  }

  return [value, update] as const;
}

export function useTestedSetupKey(kind: TestedSetupKey, run: Run) {
  const { value, saved, setSaved, setEdit } = useCredentialDraft(kind);

  function update(next: string) {
    setEdit(next);
    if (!next.trim()) {
      setSaved("");
      void run({ type: "setup-secret", kind, value: "" });
    }
  }

  async function test(secret: string) {
    const key = secret.trim();
    const accepted = await run({ type: "test-key", kind, secret: key });
    if (accepted) {
      setSaved(key);
      setEdit(undefined);
    }
    return accepted;
  }

  return {
    value,
    update,
    test,
    verified: Boolean(saved) && value.trim() === saved,
  };
}
