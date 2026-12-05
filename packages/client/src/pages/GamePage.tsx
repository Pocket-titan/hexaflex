import {
  canSwap,
  type GameState,
  MAX_NAME_LENGTH,
  type Player,
  playerKey,
  randomGameId,
  type Seat,
} from '@hexaflex/engine';
import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { Link, useLocation, useNavigate, useParams } from 'react-router';
import { Board } from '../components/Board.tsx';
import { Celebration } from '../components/Celebration.tsx';
import { Chat } from '../components/Chat.tsx';
import { Logo } from '../components/Logo.tsx';
import { RulesButton, RulesDialog } from '../components/RulesDialog.tsx';
import { type Setup, SetupPicker } from '../components/SetupPicker.tsx';
import { getPlayerId, getPreferredRuleset, getPreferredSize, setName } from '../lib/identity.ts';
import { playerCls, playerName } from '../lib/players.ts';
import { describeOutcome, RULESET_UI } from '../lib/rulesets.tsx';
import { audioUnlocked, isMuted, onAudioStateChange, playTile, setMuted } from '../lib/sounds.ts';
import { useName } from '../lib/useName.ts';
import { TRANSPORT } from '../net/index.ts';
import { useConnection } from '../state/connection.ts';

function PlayerChip({
  player,
  seat,
  active,
  isYou,
  onRename,
}: {
  player: Player;
  seat?: Seat;
  active: boolean;
  isYou: boolean;
  onRename: (name: string) => void;
}) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState('');
  const finished = useRef(false);
  const label = seat ? seat.name || playerName(player) : 'Waiting…';

  const start = () => {
    finished.current = false;
    setDraft(seat?.name ?? '');
    setEditing(true);
  };
  // Enter and blur both submit; Escape cancels. The ref stops Enter + the following blur double-submitting.
  const finish = (save: boolean) => {
    if (finished.current) return;
    finished.current = true;
    setEditing(false);
    const name = draft.trim();
    if (save && name !== (seat?.name ?? '')) onRename(name);
  };

  return (
    <div className={`chip chip--${playerCls(player)}${active ? ' is-active' : ''}${seat ? '' : ' is-empty'}`}>
      {seat && (
        <span className={`dot${seat.online ? ' dot--online' : ''}`} title={seat.online ? 'Online' : 'Offline'} />
      )}
      {editing ? (
        <input
          className="chip__input"
          // biome-ignore lint/a11y/noAutofocus: the user just clicked their name to edit it
          autoFocus
          maxLength={MAX_NAME_LENGTH}
          value={draft}
          placeholder={playerName(player)}
          aria-label="Your name"
          onFocus={e => e.target.select()}
          onChange={e => setDraft(e.target.value)}
          onBlur={() => finish(true)}
          onKeyDown={e => {
            if (e.key === 'Enter') finish(true);
            if (e.key === 'Escape') finish(false);
          }}
        />
      ) : isYou && seat ? (
        <button type="button" className="chip__name chip__name--editable" onClick={start} title="Change your name">
          {label}
        </button>
      ) : (
        <span className="chip__name">{label}</span>
      )}
      {isYou && <span className="chip__you">you</span>}
    </div>
  );
}

/** Home button, left of the "?" in the top-right group. A normal link, so Back returns to the game. */
function HomeButton() {
  return (
    <Link to="/" className="corner-button corner-button--slot-3" aria-label="Home" title="Home">
      <svg
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
      >
        <path d="M3 10.5 12 3l9 7.5" />
        <path d="M5 9.5V20a1 1 0 0 0 1 1h4v-6h4v6h4a1 1 0 0 0 1-1V9.5" />
      </svg>
    </Link>
  );
}

/** Speaker button, left of home in the top-right group: turns the tile clicks on or off. */
function SoundButton() {
  const [muted, setMutedState] = useState(isMuted);
  // Until the first tap, the browser blocks sound: show a small dot so it's not silently missing.
  const unlocked = useSyncExternalStore(onAudioStateChange, audioUnlocked, () => false);
  const locked = !muted && !unlocked;
  return (
    <button
      type="button"
      className={`corner-button corner-button--slot-4${locked ? ' is-locked' : ''}`}
      aria-label={muted ? 'Turn sound on' : 'Turn sound off'}
      aria-pressed={!muted}
      title={muted ? 'Sound off' : locked ? 'Sound starts after your first tap' : 'Sound on'}
      onClick={() => {
        setMuted(!muted);
        setMutedState(!muted);
        if (muted) playTile({ own: true }); // a little confirmation that it's back on
      }}
    >
      <svg
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
      >
        <path d="M4 9.5h3.5L12 5.5v13l-4.5-4H4z" />
        {muted ? <path d="m16 9.5 5 5m0-5-5 5" /> : <path d="M15.5 9a4 4 0 0 1 0 6M18 6.5a7.5 7.5 0 0 1 0 11" />}
      </svg>
    </button>
  );
}

function ShareLink() {
  const [copied, setCopied] = useState(false);
  const url = location.href;
  return (
    <div className="share">
      <span>Waiting for an opponent. Send them this link:</span>
      <div className="share__row">
        <input
          className="input input--small"
          readOnly
          value={url}
          onFocus={e => e.target.select()}
          aria-label="Game link"
        />
        <button
          className="button button--small"
          type="button"
          onClick={async () => {
            await navigator.clipboard?.writeText(url).catch(() => {});
            setCopied(true);
            setTimeout(() => setCopied(false), 1500);
          }}
        >
          {copied ? 'Copied!' : 'Copy'}
        </button>
      </div>
    </div>
  );
}

export function GamePage() {
  const { id = '' } = useParams();
  const location = useLocation();
  const create = (location.state as { create?: Setup } | null)?.create;
  const {
    status,
    game,
    seats,
    you,
    hovers,
    chat,
    notFound,
    error,
    join,
    leave,
    move,
    rematch,
    rename,
    hover,
    sendChat,
  } = useConnection();
  const navigate = useNavigate();
  const [setup, setSetup] = useState<Setup>(() => {
    const ruleset = getPreferredRuleset();
    return { ruleset, size: getPreferredSize(ruleset) };
  });
  const [showRules, setShowRules] = useState(false);

  // Celebrate when a game ends while you watch (not when you open an already finished game).
  const [celebration, setCelebration] = useState<{ kind: 'win' | 'lose'; n: number } | null>(null);
  const previousOutcome = useRef<GameState['outcome'] | undefined>(undefined);
  const outcome = game?.outcome;
  useEffect(() => {
    if (previousOutcome.current === null && outcome && you !== 'spectator' && outcome.winner !== 'draw') {
      setCelebration(c => ({ kind: outcome.winner === you ? 'win' : 'lose', n: (c?.n ?? 0) + 1 }));
    }
    previousOutcome.current = game ? (outcome ?? null) : undefined;
  }, [outcome, game, you]);
  const endCelebration = useCallback(() => setCelebration(null), []);

  // Your seat follows your remembered name: edits on the home page, in another tab, or on your chip.
  const name = useName();
  const myKey = playerKey(getPlayerId());
  const mySeatName = seats.find(s => s.key === myKey)?.name;
  useEffect(() => {
    const wanted = name.trim();
    if (mySeatName !== undefined && mySeatName !== wanted) rename(wanted);
  }, [name, mySeatName, rename]);

  useEffect(() => {
    join({ game_id: id, create });
    return () => leave();
  }, [id, create, join, leave]);

  if (notFound) {
    return (
      <main className="home">
        <Logo />
        <div className="card">
          <p className="card__title">
            No game called <b>{id}</b> yet.
          </p>
          <SetupPicker value={setup} onChange={setSetup} sizeFor={getPreferredSize} />
          <button className="button button--primary" type="button" onClick={() => join({ game_id: id, create: setup })}>
            Create it
          </button>
          <Link className="button" to="/">
            Back home
          </Link>
        </div>
      </main>
    );
  }

  if (!game && status === 'no_host') {
    return (
      <main className="home">
        <Logo />
        <div className="card">
          <p className="card__title">
            Nobody is hosting <b>{id}</b> right now.
          </p>
          <p className="hint">
            Games live in the browser of whoever created them. Ask them to open the link. This page connects as soon as
            they do.
          </p>
          <button
            className="button button--primary"
            type="button"
            onClick={() => navigate(`/${randomGameId()}`, { state: { create: setup } })}
          >
            Start a new game instead
          </button>
          <Link className="button" to="/">
            Back home
          </Link>
        </div>
      </main>
    );
  }

  if (!game) {
    const what = TRANSPORT === 'p2p' ? 'Looking for the game’s host…' : 'Connecting to the server…';
    return <main className="loading">{status === 'open' ? 'Loading…' : what}</main>;
  }

  const seatOf = (p: Player) => seats.find(s => s.role === p);
  const spectators = seats.filter(s => s.role === 'spectator' && s.online).length;
  const waiting = !seatOf('player_2');
  const myTurn = you !== 'spectator' && game.turn === you && !game.outcome;
  const ui = RULESET_UI[game.ruleset];
  const nameOf = (p: Player) => seatOf(p)?.name || playerName(p);

  // Saving the name is enough: the effect above renames the seat.
  const renameMe = (newName: string) => setName(newName);
  // Only show a player's hover while they're online.
  const peeks = Object.fromEntries(
    Object.entries(hovers).filter(([role]) => seatOf(role as Player)?.online)
  ) as typeof hovers;

  const result = game.outcome ? describeOutcome(game.outcome, you, nameOf) : null;
  let status_text: string;
  if (result) {
    status_text = result.headline;
  } else if (you === 'spectator') {
    status_text = `${playerName(game.turn)} to move.`;
  } else {
    status_text = myTurn ? 'Your turn.' : `Waiting for ${playerName(game.turn)}…`;
  }

  return (
    <main className="game">
      <SoundButton />
      <HomeButton />
      <Chat messages={chat} onSend={sendChat} />
      {celebration && <Celebration key={celebration.n} kind={celebration.kind} onDone={endCelebration} />}
      <RulesButton onClick={() => setShowRules(true)} />
      <RulesDialog ruleset={game.ruleset} open={showRules} onClose={() => setShowRules(false)} />
      <header className="game__header">
        <Link to="/" className="game__home" aria-label="Home">
          <Logo small />
        </Link>
        <div className="versus">
          <PlayerChip
            player="player_1"
            seat={seatOf('player_1')}
            active={!game.outcome && game.turn === 'player_1'}
            isYou={you === 'player_1'}
            onRename={renameMe}
          />
          <span className="versus__vs">VS</span>
          <PlayerChip
            player="player_2"
            seat={seatOf('player_2')}
            active={!game.outcome && game.turn === 'player_2'}
            isYou={you === 'player_2'}
            onRename={renameMe}
          />
        </div>
        <button type="button" className="game__ruleset" onClick={() => setShowRules(true)} title="How to play">
          {ui.name} · {ui.sizeCaption(game.size).split(' · ')[0]}
          {spectators > 0 && ` · ${spectators === 1 ? '1 spectator' : `${spectators} spectators`}`}
        </button>
        <p className="game__objective">
          {ui.objective(
            you === 'spectator' ? null : (
              <span className={`objective__colour objective__colour--${playerCls(you)}`}>
                {playerName(you).toLowerCase()}
              </span>
            )
          )}
        </p>
      </header>

      <div className="game__board">
        <Board
          game={game}
          you={you}
          peeks={peeks}
          onPlace={({ q, r }) => {
            playTile({ own: true });
            move({ kind: 'place', q, r });
          }}
          onHover={hover}
        />
      </div>

      {/* One fixed-height row: actions left, status centred. Nothing in it changes height, so the board never jumps. */}
      <footer className="game__footer">
        <div className="game__toasts">
          {status !== 'open' && (
            <div className="banner banner--warn">
              {TRANSPORT === 'p2p' ? 'The host is offline. Waiting for them to come back…' : 'Reconnecting…'}
            </div>
          )}
          {error && <div className="banner banner--error">{error}</div>}
        </div>

        <div className="game__actions">
          {canSwap(game, you) && (
            <button
              className="button button--small"
              type="button"
              onClick={() => {
                playTile({ own: true });
                move({ kind: 'swap' });
              }}
              title={ui.swapHint}
            >
              Swap
            </button>
          )}
          {game.outcome && you !== 'spectator' && (
            <button className="button button--primary button--small" type="button" onClick={rematch}>
              Rematch
            </button>
          )}
          {!game.outcome && you !== 'spectator' && !waiting && game.moves.length > 0 && (
            <button
              className="button button--small button--quiet"
              type="button"
              onClick={() => confirm('Resign this game?') && move({ kind: 'resign' })}
            >
              Resign
            </button>
          )}
        </div>

        <div className="game__status">
          {waiting && you === 'player_1' ? (
            <ShareLink />
          ) : (
            <p className={`status${result ? ' status--big' : ''}`} title={result?.detail}>
              {status_text}
            </p>
          )}
        </div>

        <div className="game__footer-end" aria-hidden="true" />
      </footer>
    </main>
  );
}
