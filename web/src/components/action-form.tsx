"use client";
import { createContext, startTransition, useActionState, useContext, useEffect, useRef, type ReactNode } from "react";
import { useT } from "@/lib/i18n-client";

export type FormState = { ok?: string; error?: string; fields?: Record<string, string> } | null;

const Pending = createContext(false);
const StateCtx = createContext<FormState>(null);

/**
 * Form bound to a server action. Submits without React's automatic form reset, so a validation error
 * keeps what the user typed; pass resetOnSuccess to clear the form after a successful save.
 */
export function ActionForm({
  action, children, className, resetOnSuccess,
}: {
  action: (state: FormState, fd: FormData) => Promise<FormState>;
  children: ReactNode | ((state: FormState) => ReactNode);
  className?: string;
  resetOnSuccess?: boolean;
}) {
  const [state, formAction, pending] = useActionState(action, null);
  const ref = useRef<HTMLFormElement>(null);
  useEffect(() => {
    if (resetOnSuccess && state?.ok) ref.current?.reset();
  }, [state, resetOnSuccess]);
  return (
    <form
      ref={ref}
      className={className}
      onSubmit={(e) => {
        e.preventDefault();
        const submitter = (e.nativeEvent as SubmitEvent).submitter as HTMLElement | null;
        const fd = new FormData(e.currentTarget, submitter);
        startTransition(() => formAction(fd));
      }}
    >
      <Pending.Provider value={pending}>
        <StateCtx.Provider value={state}>
          {typeof children === "function" ? children(state) : children}
        </StateCtx.Provider>
      </Pending.Provider>
      <Notice state={state} />
    </form>
  );
}

export function Notice({ state }: { state: FormState }) {
  if (!state) return null;
  if (state.error) return <p role="alert" className="mt-3 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{state.error}</p>;
  if (state.ok) return <p role="status" className="mt-3 rounded-lg bg-brand-50 px-3 py-2 text-sm text-brand-700">{state.ok}</p>;
  return null;
}

export function Submit({ children, className = "btn", name, value, pending: forced }: { children: ReactNode; className?: string; name?: string; value?: string; pending?: boolean }) {
  const t = useT();
  const ctxPending = useContext(Pending);
  const pending = forced ?? ctxPending;
  return <button type="submit" className={className} disabled={pending} name={name} value={value}>{pending ? t("Working…") : children}</button>;
}

export function FieldError({ state, name }: { state: FormState; name: string }) {
  const msg = state?.fields?.[name];
  return msg ? <p className="err">{msg}</p> : null;
}

/** Field error that reads the enclosing ActionForm's state, so server components can use it. */
export function FormFieldError({ name }: { name: string }) {
  const state = useContext(StateCtx);
  const msg = state?.fields?.[name];
  return msg ? <p className="err">{msg}</p> : null;
}
