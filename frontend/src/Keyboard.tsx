import { useLayoutEffect, useRef, type ReactNode } from "react";
import { pretty } from "./trace";
import { IN_BROWSER } from "./api";

type Props = {
  value: string;
  onChange: (v: string) => void;
  problem: string | null;
  onRun: () => void;
  running: boolean;
  onSettings: () => void;
};

export default function Composer({ value, onChange, problem, onRun, running, onSettings }: Props) {
  const input = useRef<HTMLInputElement>(null);
  const caret = useRef<number | null>(null);

  // Restore the caret after React commits the new text, before the next keystroke.
  useLayoutEffect(() => {
    if (caret.current !== null) {
      input.current?.setSelectionRange(caret.current, caret.current);
      caret.current = null;
    }
  }, [value]);

  const selection = () => {
    const el = input.current!;
    return [el.selectionStart ?? value.length, el.selectionEnd ?? value.length];
  };
  const place = (next: string, at: number) => {
    // Tapping a virtual key should not summon a second keyboard on phones.
    if (window.matchMedia("(pointer: fine)").matches) input.current?.focus({ preventScroll: true });
    if (next === value) input.current?.setSelectionRange(at, at);
    else {
      caret.current = at;
      onChange(next);
    }
  };
  const insert = (text: string) => {
    const [a, b] = selection();
    if (a === 0 || value[a - 1] === " ") text = text.trimStart();
    if (value[b] === " ") text = text.trimEnd();
    place(value.slice(0, a) + text + value.slice(b), a + text.length);
  };
  const backspace = () => {
    const [a, b] = selection();
    const from = a === b ? Math.max(0, a - (value.slice(0, a).match(/ ?→ ?$/u)?.[0].length ?? 1)) : a;
    place(value.slice(0, from) + value.slice(b), from);
  };
  const move = (delta: number) => {
    const [a, b] = selection();
    const pos = a === b ? a + delta : delta < 0 ? a : b;
    place(value, Math.max(0, Math.min(value.length, pos)));
  };
  const key = (name: string, content: ReactNode, press: () => void, cls = "") => (
    <button type="button" key={name} className={`key ${cls}`} title={name} aria-label={name}
      onMouseDown={(e) => e.preventDefault()} onClick={press}>{content}</button>
  );

  return (
    <form className="composer" onSubmit={(e) => {
      e.preventDefault();
      if (value.trim() && !running) {
        input.current?.blur();
        onRun();
      }
    }}>
      <div className="entry">
        <SettingsButton onClick={onSettings} />
        <input ref={input} value={value} aria-label="Goal formula" spellCheck={false}
          autoFocus={window.matchMedia("(pointer: fine)").matches} autoComplete="off" autoCapitalize="characters" enterKeyHint="go"
          aria-invalid={!!problem} aria-describedby={problem ? "problem" : undefined}
          onChange={(e) => {
            const raw = e.target.value;
            const at = e.target.selectionStart ?? raw.length;
            place(pretty(raw), pretty(raw.slice(0, at)).length);
          }} />
        <button type="submit" className="send" aria-label="Run search" title="Run search"
          disabled={running || !value.trim()}>
          {running ? <span className="spinner" /> : (
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 20V4m-7 7 7-7 7 7" /></svg>
          )}
        </button>
      </div>
      {problem && <p className="problem" id="problem" role="alert">{problem}</p>}
      <div className="keys" role="group" aria-label="Formula keyboard">
        {["P", "Q", "R", "S"].map((v) => key(v, v, () => insert(v)))}
        {key("Delete", <svg viewBox="0 0 24 24" aria-hidden="true">
          <path d="M9 4.5h11a2 2 0 0 1 2 2v11a2 2 0 0 1-2 2H9a2 2 0 0 1-1.6-.8L2 12l5.4-6.7A2 2 0 0 1 9 4.5Z M11 9l6 6m0-6-6 6" />
        </svg>, backspace, "wide")}
        {key("Not", "¬", () => insert("¬"))}
        {key("Implies", "→", () => insert(" → "))}
        {key("Open bracket", "(", () => insert("("))}
        {key("Close bracket", ")", () => insert(")"))}
        {key("Move left", <svg viewBox="0 0 24 24" aria-hidden="true"><path d="m14 6-6 6 6 6" /></svg>, () => move(-1))}
        {key("Move right", <svg viewBox="0 0 24 24" aria-hidden="true"><path d="m10 6 6 6-6 6" /></svg>, () => move(1))}
      </div>
    </form>
  );
}

/** Hidden on the public site, which has no local API to configure. */
export function SettingsButton({ onClick }: { onClick: () => void }) {
  if (IN_BROWSER) return <span className="icon-btn" aria-hidden="true" style={{ visibility: "hidden" }} />;
  return (
    <button type="button" className="icon-btn" onClick={onClick} aria-label="Settings" title="Settings">
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <path d="M3 7h10m5 0h3M3 17h3m5 0h10" />
        <circle cx="15.5" cy="7" r="2.5" /><circle cx="8.5" cy="17" r="2.5" />
      </svg>
    </button>
  );
}
