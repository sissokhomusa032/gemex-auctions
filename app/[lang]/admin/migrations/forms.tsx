"use client";

import { useActionState } from "react";
import type { Dictionary } from "@/lib/i18n";
import { rollback, run, unlock } from "./actions";

type Props = { t: Dictionary["migrations"] };

export function UnlockForm({ t }: Props) {
  const [state, action, pending] = useActionState(unlock, {});
  return (
    <form action={action} className="space-y-3">
      <label className="block">
        {t.key}
        <input name="key" type="password" required autoComplete="off" className="field mt-1" />
      </label>
      {state.error && <p role="alert" className="text-danger">{t.errors[state.error]}</p>}
      <button className="btn w-full" disabled={pending}>{t.unlock}</button>
    </form>
  );
}

export function RollbackForm({ t }: Props) {
  const [state, action, pending] = useActionState(rollback, {});
  return (
    <form action={action} className="space-y-3 border-t border-border pt-6">
      <p className="text-sm text-muted">{t.rollbackHint}</p>
      <label className="flex items-center gap-2">
        <input name="confirm" type="checkbox" required /> {t.confirm}
      </label>
      {state.error && <p role="alert" className="text-danger">{t.errors[state.error]}</p>}
      <button className="font-semibold text-danger underline" disabled={pending}>{t.rollback}</button>
    </form>
  );
}

export function RunForm({ t }: Props) {
  const [state, action, pending] = useActionState(run, {});
  return (
    <form action={action} className="space-y-3">
      <label className="flex items-center gap-2">
        <input name="confirm" type="checkbox" required /> {t.confirm}
      </label>
      {state.error && <p role="alert" className="text-danger">{t.errors[state.error]}</p>}
      {state.success && <p role="status" className="text-success">{t.success}</p>}
      <button className="btn w-full" disabled={pending}>{t.run}</button>
    </form>
  );
}
