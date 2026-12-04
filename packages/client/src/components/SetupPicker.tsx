import { RULESET_IDS, RULESETS, type Ruleset } from '@hexaflex/engine';
import { RULESET_UI } from '../lib/rulesets.tsx';

export type Setup = { ruleset: Ruleset; size: number };

/** Pick a game (ruleset) and a board size for it. */
export function SetupPicker({
  value,
  onChange,
  sizeFor,
}: {
  value: Setup;
  onChange: (setup: Setup) => void;
  /** The size to select when switching to another ruleset (e.g. the remembered preference). */
  sizeFor: (ruleset: Ruleset) => number;
}) {
  const ui = RULESET_UI[value.ruleset];
  return (
    <div className="setup">
      <Segmented
        label="Game"
        options={RULESET_IDS.map(id => ({ value: id, label: RULESET_UI[id].name }))}
        value={value.ruleset}
        onChange={ruleset => onChange({ ruleset, size: sizeFor(ruleset) })}
      />
      <p className="setup__tagline">{ui.tagline}</p>
      <Segmented
        label="Board size"
        options={RULESETS[value.ruleset].sizes.map(n => ({ value: n, label: ui.sizeLabel(n) }))}
        value={value.size}
        onChange={size => onChange({ ...value, size })}
      />
      <p className="hint">{ui.sizeCaption(value.size)}</p>
    </div>
  );
}

function Segmented<T extends string | number>({
  label,
  options,
  value,
  onChange,
}: {
  label: string;
  options: { value: T; label: string }[];
  value: T;
  onChange: (value: T) => void;
}) {
  return (
    <div className="segmented" role="radiogroup" aria-label={label}>
      {options.map(o => (
        // biome-ignore lint/a11y/useSemanticElements: styled segmented control with full radio ARIA semantics
        <button
          key={String(o.value)}
          type="button"
          role="radio"
          aria-checked={value === o.value}
          className={value === o.value ? 'is-active' : undefined}
          onClick={() => onChange(o.value)}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}
