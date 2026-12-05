import { MAX_NAME_LENGTH, randomGameId } from '@hexaflex/engine';
import { useState } from 'react';
import { useNavigate } from 'react-router';
import { Logo } from '../components/Logo.tsx';
import { RulesDialog } from '../components/RulesDialog.tsx';
import { type Setup, SetupPicker } from '../components/SetupPicker.tsx';
import {
  getPreferredRuleset,
  getPreferredSize,
  setName,
  setPreferredRuleset,
  setPreferredSize,
} from '../lib/identity.ts';
import { RULESET_UI } from '../lib/rulesets.tsx';
import { useName } from '../lib/useName.ts';

export function Home() {
  const navigate = useNavigate();
  const name = useName();
  const [setup, setSetup] = useState<Setup>(() => {
    const ruleset = getPreferredRuleset();
    return { ruleset, size: getPreferredSize(ruleset) };
  });
  const [showRules, setShowRules] = useState(false);

  const newGame = () => {
    setPreferredRuleset(setup.ruleset);
    setPreferredSize(setup.ruleset, setup.size);
    navigate(`/${randomGameId()}`, { state: { create: setup } });
  };

  return (
    <main className="home">
      <Logo />
      <form
        className="card"
        onSubmit={e => {
          e.preventDefault();
          newGame();
        }}
      >
        <input
          className="input"
          placeholder="Enter your name"
          aria-label="Your name"
          maxLength={MAX_NAME_LENGTH}
          value={name}
          onChange={e => setName(e.target.value)}
          onBlur={e => setName(e.target.value.trim())}
        />
        <SetupPicker value={setup} onChange={setSetup} sizeFor={getPreferredSize} />
        <button className="button button--primary" type="submit">
          New game of {RULESET_UI[setup.ruleset].name}
        </button>
        <button className="button" type="button" onClick={() => setShowRules(true)}>
          How to play {RULESET_UI[setup.ruleset].name}
        </button>
        <p className="hint">Start a game, then send the link to a friend.</p>
      </form>
      <RulesDialog ruleset={setup.ruleset} open={showRules} onClose={() => setShowRules(false)} />
    </main>
  );
}
