import { useEffect, useRef } from "react";
import type { PolicyChoice } from "./api";
import { FIXTURES, type SourceId } from "./sources";

export type SettingsValue = {
  source: SourceId;
  policy: PolicyChoice;
  horizon: number;
  budget: number;
  compare: boolean;
  showUnexplored: boolean;
  speed: number;
};

export const DEFAULT_SETTINGS: SettingsValue = {
  source: "live",
  policy: "auto",
  horizon: 7,
  budget: 256,
  compare: true,
  showUnexplored: false,
  speed: 12,
};

type Props = { value: SettingsValue; onChange: (v: SettingsValue) => void; onClose: () => void; lastPolicy: string | null };

export default function Settings({ value, onChange, onClose, lastPolicy }: Props) {
  const ref = useRef<HTMLDialogElement>(null);
  const set = <K extends keyof SettingsValue>(k: K, v: SettingsValue[K]) => onChange({ ...value, [k]: v });

  useEffect(() => {
    const dialog = ref.current!;
    dialog.showModal();
    return () => dialog.close();
  }, []);

  const live = value.source === "live";
  return (
    <dialog ref={ref} className="scrim" aria-labelledby="settings-title" onCancel={onClose}
      onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="dialog">
        <header>
          <h2 id="settings-title">Settings</h2>
          <button className="icon-btn" onClick={onClose} aria-label="Close settings">×</button>
        </header>

        <label className="row">
          <span>
            <span className="name">Data</span>
            <span className="desc">Run the search live, or show a saved run.</span>
          </span>
          <select value={value.source} onChange={(e) => set("source", e.target.value as SourceId)}>
            <option value="live">Live search</option>
            {Object.entries(FIXTURES).map(([id, f]) => <option key={id} value={id}>{f.label.replace(/^Fixture: /, "Saved: ")}</option>)}
          </select>
        </label>

        <label className="row">
          <span>
            <span className="name">Policy</span>
            <span className="desc">Auto uses the trained model when a checkpoint exists.</span>
          </span>
          <select value={value.policy} onChange={(e) => set("policy", e.target.value as PolicyChoice)} disabled={!live}>
            <option value="auto">Auto</option>
            <option value="checkpoint">Trained model</option>
            <option value="uniform">Uniform guessing</option>
          </select>
        </label>

        <label className="row">
          <span>
            <span className="name">Max proof length</span>
            <span className="desc">Steps allowed (horizon).</span>
          </span>
          <input type="number" min={1} max={16} value={value.horizon} disabled={!live}
            onChange={(e) => set("horizon", clamp(+e.target.value, 1, 16))} />
        </label>

        <label className="row">
          <span>
            <span className="name">Search budget</span>
            <span className="desc">Most expansions before giving up.</span>
          </span>
          <input type="number" min={1} max={10000} step={1} value={value.budget} disabled={!live}
            onChange={(e) => set("budget", clamp(+e.target.value, 1, 10000))} />
        </label>

        <label className="row">
          <span>
            <span className="name">Playback speed</span>
            <span className="desc">Expansions shown per second.</span>
          </span>
          <select value={value.speed} onChange={(e) => set("speed", +e.target.value)}>
            {[3, 6, 12, 25, 60].map((v) => <option key={v} value={v}>{v} / s</option>)}
          </select>
        </label>

        <label className="row toggle">
          <span>
            <span className="name">Compare with uniform guessing</span>
            <span className="desc">Also run an untrained search and show its count.</span>
          </span>
          <input type="checkbox" role="switch" checked={value.compare} onChange={(e) => set("compare", e.target.checked)} />
        </label>

        <label className="row toggle">
          <span>
            <span className="name">Show unexplored candidates</span>
            <span className="desc">Moves the search queued but never opened.</span>
          </span>
          <input type="checkbox" role="switch" checked={value.showUnexplored} onChange={(e) => set("showUnexplored", e.target.checked)} />
        </label>

        <footer className="muted small">
          {lastPolicy ? `Last run used the ${lastPolicy === "checkpoint" ? "trained model" : `${lastPolicy} policy`}.` : "No run yet."}
          <button className="text-btn" onClick={() => onChange(DEFAULT_SETTINGS)}>Reset</button>
        </footer>
      </div>
    </dialog>
  );
}

const clamp = (v: number, lo: number, hi: number) => (Number.isFinite(v) ? Math.max(lo, Math.min(hi, Math.round(v))) : lo);
