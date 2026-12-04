import { DEFAULT_HEX_SIZE, MAX_NAME_LENGTH, randomGameId } from '@hexaflex/engine';
import { useState } from 'react';
import { useNavigate } from 'react-router';
import { Logo } from '../components/Logo.tsx';
import { SizePicker } from '../components/SizePicker.tsx';
import { getName, getPreferredSize, setName, setPreferredSize } from '../lib/identity.ts';

export function Home() {
  const navigate = useNavigate();
  const [name, setNameState] = useState(getName);
  const [size, setSize] = useState(() => getPreferredSize(DEFAULT_HEX_SIZE));
  const [showRules, setShowRules] = useState(false);

  const newGame = () => {
    setName(name.trim());
    setPreferredSize(size);
    navigate(`/${randomGameId()}`, { state: { create: { size } } });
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
          onChange={e => setNameState(e.target.value)}
        />
        <SizePicker value={size} onChange={setSize} />
        <button className="button button--primary" type="submit">
          New game
        </button>
        <button className="button" type="button" onClick={() => setShowRules(s => !s)} aria-expanded={showRules}>
          How to play
        </button>
        {showRules && (
          <div className="rules">
            <p>
              <b className="p1">Purple</b> connects top and bottom. <b className="p2">Cyan</b> connects left and right.
            </p>
            <p>
              Take turns placing a stone on any empty hex. The first to connect their two sides wins. Hex never ends in
              a draw.
            </p>
            <p>
              Moving first is a big advantage, so after Purple's first stone, Cyan may <b>swap</b> and take that stone
              over instead.
            </p>
          </div>
        )}
        <p className="hint">Start a game, then send the link to a friend.</p>
      </form>
    </main>
  );
}
