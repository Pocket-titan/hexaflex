import type { Ruleset } from '@hexaflex/engine';
import { useEffect, useRef } from 'react';
import { RULESET_UI } from '../lib/rulesets.tsx';

/** Modal with the rules of one game. Closes with Escape, the × button, or a click on the backdrop. */
export function RulesDialog({ ruleset, open, onClose }: { ruleset: Ruleset; open: boolean; onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  const ui = RULESET_UI[ruleset];

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (open && !dialog.open) dialog.showModal();
    if (!open && dialog.open) dialog.close();
  }, [open]);

  return (
    <dialog
      ref={ref}
      className="rules-dialog"
      aria-labelledby="rules-title"
      onClose={onClose}
      onClick={e => e.target === e.currentTarget && onClose()}
    >
      <div className="rules-dialog__body">
        <header className="rules-dialog__header">
          <h2 id="rules-title">How to play {ui.name}</h2>
          <button type="button" className="rules-dialog__close" aria-label="Close" onClick={onClose}>
            ×
          </button>
        </header>
        <div className="rules">{ui.rules}</div>
        <p className="hint">{ui.credit}</p>
        <p className="hint">
          Emoji graphics: <a href="https://github.com/jdecked/twemoji">Twemoji</a> (CC-BY 4.0)
        </p>
      </div>
    </dialog>
  );
}

/** The round "?" button that opens the rules, next to the theme toggle (top right). */
export function RulesButton({ onClick }: { onClick: () => void }) {
  return (
    <button
      type="button"
      className="corner-button corner-button--slot-2 corner-button--text"
      aria-label="How to play"
      title="How to play"
      onClick={onClick}
    >
      ?
    </button>
  );
}
