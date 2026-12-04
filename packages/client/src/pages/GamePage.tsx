import { canSwap, DEFAULT_HEX_SIZE, type Player, type Seat } from '@hexaflex/engine';
import { useEffect, useState } from 'react';
import { Link, useLocation, useParams } from 'react-router';
import { Board } from '../components/Board.tsx';
import { Logo } from '../components/Logo.tsx';
import { SizePicker } from '../components/SizePicker.tsx';
import { getName, getPreferredSize, setName } from '../lib/identity.ts';
import { useConnection } from '../state/connection.ts';

const colorName = (p: Player) => (p === 'player_1' ? 'Red' : 'Blue');

function PlayerChip({ player, seat, active, isYou }: { player: Player; seat?: Seat; active: boolean; isYou: boolean }) {
  const color = player === 'player_1' ? 'red' : 'blue';
  const label = seat ? seat.name || colorName(player) : 'Waiting…';
  return (
    <div className={`chip chip--${color}${active ? ' is-active' : ''}${seat ? '' : ' is-empty'}`}>
      {seat && (
        <span className={`dot${seat.online ? ' dot--online' : ''}`} title={seat.online ? 'Online' : 'Offline'} />
      )}
      <span className="chip__name">{label}</span>
      {isYou && <span className="chip__you">you</span>}
    </div>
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
  const create = (location.state as { create?: { size: number } } | null)?.create;
  const { status, game, seats, you, notFound, error, join, leave, move, rematch, rename } = useConnection();
  const [size, setSize] = useState(() => getPreferredSize(DEFAULT_HEX_SIZE));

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
          <SizePicker value={size} onChange={setSize} />
          <button
            className="button button--primary"
            type="button"
            onClick={() => join({ game_id: id, create: { size } })}
          >
            Create it
          </button>
          <Link className="button" to="/">
            Back home
          </Link>
        </div>
      </main>
    );
  }

  if (!game) {
    return <main className="loading">{status === 'closed' ? 'Connecting to server…' : 'Loading…'}</main>;
  }

  const seatOf = (p: Player) => seats.find(s => s.role === p);
  const spectators = seats.filter(s => s.role === 'spectator' && s.online).length;
  const waiting = !seatOf('player_2');
  const myTurn = you !== 'spectator' && game.turn === you && !game.winner;

  let status_text: string;
  if (game.winner) {
    const how = game.winning_chain ? 'connected' : 'won by resignation';
    status_text =
      game.winner === you ? `You ${game.winning_chain ? 'connected' : 'won'}! 🎉` : `${colorName(game.winner)} ${how}.`;
  } else if (you === 'spectator') {
    status_text = `${colorName(game.turn)} to move.`;
  } else {
    status_text = myTurn ? 'Your turn.' : `Waiting for ${colorName(game.turn)}…`;
  }

  return (
    <main className="game">
      <header className="game__header">
        <Link to="/" className="game__home" aria-label="Home">
          <Logo small />
        </Link>
        <div className="versus">
          <PlayerChip
            player="player_1"
            seat={seatOf('player_1')}
            active={!game.winner && game.turn === 'player_1'}
            isYou={you === 'player_1'}
          />
          <span className="versus__vs">VS</span>
          <PlayerChip
            player="player_2"
            seat={seatOf('player_2')}
            active={!game.winner && game.turn === 'player_2'}
            isYou={you === 'player_2'}
          />
        </div>
      </header>

      <div className="game__board">
        <Board game={game} you={you} onPlace={({ q, r }) => move({ kind: 'place', q, r })} />
      </div>

      <footer className="game__footer">
        {status !== 'open' && <div className="banner banner--warn">Reconnecting…</div>}
        {error && <div className="banner banner--error">{error}</div>}
        {waiting && you === 'player_1' ? (
          <ShareLink />
        ) : (
          <p className={`status${game.winner ? ' status--big' : ''}`}>{status_text}</p>
        )}

        <div className="actions">
          {canSwap(game, you) && (
            <button
              className="button button--small"
              type="button"
              onClick={() => move({ kind: 'swap' })}
              title="Take over Red's first stone"
            >
              Swap
            </button>
          )}
          {game.winner && you !== 'spectator' && (
            <button className="button button--primary button--small" type="button" onClick={rematch}>
              Rematch
            </button>
          )}
          {!game.winner && you !== 'spectator' && !waiting && game.moves.length > 0 && (
            <button
              className="button button--small button--quiet"
              type="button"
              onClick={() => confirm('Resign this game?') && move({ kind: 'resign' })}
            >
              Resign
            </button>
          )}
          {you !== 'spectator' && (
            <button
              className="button button--small button--quiet"
              type="button"
              onClick={() => {
                const name = prompt('Your name', getName())?.trim();
                if (name !== undefined) {
                  setName(name);
                  rename(name);
                }
              }}
            >
              Rename
            </button>
          )}
        </div>
        {spectators > 0 && <p className="hint">{spectators === 1 ? '1 spectator' : `${spectators} spectators`}</p>}
      </footer>
    </main>
  );
}
