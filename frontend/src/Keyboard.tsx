import { useRef } from "react";
import type { Check } from "./api";
import { pretty } from "./trace";

export type CheckState =
  | { kind: "empty" }
  | { kind: "checking" }
  | { kind: "error"; message: string }
  | { kind: "done"; check: Check };

type Props = {
  value: string;
  onChange: (v: string) => void;
  check: CheckState;
  onRun: () => void;
  running: boolean;
  disabled?: boolean;
};

/** Typing "->" or "~" on a real keyboard shows → and ¬; returns the new text and caret. */
function prettify(text: string, caret: number): [string, number] {
  const before = text.slice(0, caret).replace(/->/g, "→").replace(/~/g, "¬");
  const after = text.slice(caret).replace(/->/g, "→").replace(/~/g, "¬");
  return [before + after, before.length];
}

/** Goal field with a run arrow, a live validity line, and a three-row formula keyboard. */
export default function Composer({ value, onChange, check, onRun, running, disabled }: Props) {
  const input = useRef<HTMLInputElement>(null);

  const sel = (): [number, number] => {
    const el = input.current;
    return el && el.selectionStart !== null ? [el.selectionStart, el.selectionEnd ?? el.selectionStart] : [value.length, value.length];
  };
  const place = (next: string, at: number) => {
    onChange(next);
    requestAnimationFrame(() => {
      const el = input.current;
      if (!el) return;
      el.focus();
      el.setSelectionRange(at, at);
    });
  };
  const insert = (text: string) => {
    const [a, b] = sel();
    let t = text;
    if (t.startsWith(" ") && (a === 0 || value.slice(0, a).endsWith(" "))) t = t.trimStart();
    if (t.endsWith(" ") && value.slice(b).startsWith(" ")) t = t.trimEnd();
    place(value.slice(0, a) + t + value.slice(b), a + t.length);
  };
  const backspace = () => {
    const [a, b] = sel();
    if (a !== b) return place(value.slice(0, a) + value.slice(b), a);
    if (a === 0) return;
    const n = value.slice(0, a).match(/ ?→ ?$/u)?.[0].length ?? 1; // " → " goes in one press
    place(value.slice(0, a - n) + value.slice(a), a - n);
  };
  const move = (d: number) => {
    const at = Math.max(0, Math.min(value.length, sel()[0] + d));
    place(value, at);
  };

  const invalid = check.kind === "done" && !check.check.ok;
  const canRun = !disabled && !running && value.trim() !== "" && !invalid && check.kind !== "error";

  return (
    <div className="composer">
      <form
        className={`field ${invalid ? "invalid" : ""}`}
        onSubmit={(e) => {
          e.preventDefault();
          if (canRun) onRun();
        }}
      >
        <input
          ref={input}
          value={value}
          onChange={(e) => {
            const [t, c] = prettify(e.target.value, e.target.selectionStart ?? e.target.value.length);
            onChange(t);
            if (t !== e.target.value) requestAnimationFrame(() => input.current?.setSelectionRange(c, c));
          }}
          aria-label="Goal formula"
          aria-invalid={invalid}
          spellCheck={false}
          autoComplete="off"
          disabled={disabled}
        />
        {value && !disabled && (
          <button type="button" className="clear" aria-label="Clear goal" onMouseDown={(e) => e.preventDefault()} onClick={() => place("", 0)}>
            ×
          </button>
        )}
        <button type="submit" className="send" aria-label="Run search" disabled={!canRun}>
          {running ? <span className="spinner" /> : (
            <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true">
              <path d="M12 19V5M5.5 11.5 12 5l6.5 6.5" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          )}
        </button>
      </form>
      <CheckLine check={check} />
      <div className="keys" role="group" aria-label="Formula keyboard">
        {["P", "Q", "R", "S"].map((v) => <Key disabled={disabled} key={v} label={v} onPress={() => insert(v)} cls="var" />)}
        <Key disabled={disabled} label="¬" title="not" onPress={() => insert("¬")} cls="op" />
        <Key disabled={disabled} label="→" title="implies" onPress={() => insert(" → ")} cls="op" />
        <Key disabled={disabled} label="(" title="open bracket" onPress={() => insert("(")} cls="op" />
        <Key disabled={disabled} label=")" title="close bracket" onPress={() => insert(")")} cls="op" />
        <Key disabled={disabled} label="‹" title="move left" onPress={() => move(-1)} cls="fn" />
        <Key disabled={disabled} label="›" title="move right" onPress={() => move(1)} cls="fn" />
        <Key disabled={disabled} label="⌫" title="delete" onPress={backspace} cls="fn wide" />
      </div>
    </div>
  );
}

type KeyProps = { label: string; onPress: () => void; cls?: string; title?: string; disabled?: boolean };

function Key({ label, onPress, cls = "", title, disabled }: KeyProps) {
  return (
    <button
      type="button"
      className={`key ${cls}`}
      aria-label={title ?? label}
      title={title}
      disabled={disabled}
      onMouseDown={(e) => e.preventDefault()} // keep the caret in the field
      onClick={onPress}
    >
      {label}
    </button>
  );
}

function CheckLine({ check }: { check: CheckState }) {
  if (check.kind === "empty") return <p className="checkline" />;
  if (check.kind === "checking") return <p className="checkline muted">Checking…</p>;
  if (check.kind === "error") return <p className="checkline bad">{check.message}</p>;
  const c = check.check;
  if (!c.wellFormed) return <p className="checkline bad">Not a formula yet: {c.error}</p>;
  if (c.tautology === false) {
    const row = Object.entries(c.countermodel ?? {}).map(([k, v]) => `${k} ${v ? "true" : "false"}`).join(", ");
    return <p className="checkline bad">False when {row}, so it has no proof.</p>;
  }
  return (
    <p className="checkline good">
      {c.tautology ? "Valid formula, always true" : "Valid formula"}
      <span className="sr"> {pretty(c.canonical ?? "")}</span>
    </p>
  );
}
