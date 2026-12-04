import { type CSSProperties, useEffect, useState } from 'react';

/**
 * Full-screen, click-through end-of-game effects. Pure CSS animations driven by per-element custom
 * properties (random values chosen once per mount). Hidden entirely for prefers-reduced-motion.
 *
 * - 'win':  confetti falling from the top, in the player colours plus two accents.
 * - 'lose': a burst of 🇱 (Twemoji, bundled in /public/emoji, CC-BY 4.0): each one fades in quickly
 *           while small, grows to a random size, then fades out, with a random tilt of ±30°.
 */

const rand = (min: number, max: number) => min + Math.random() * (max - min);
const CONFETTI_COLOURS = ['var(--p1)', 'var(--p2)', 'var(--p1-soft)', 'var(--confetti-a)', 'var(--confetti-b)'];
const L_EMOJI = `${import.meta.env.BASE_URL}emoji/regional-l.svg`;

type Vars = CSSProperties & Record<`--${string}`, string>;

function Confetti() {
  const [pieces] = useState(() =>
    Array.from({ length: 140 }, (_, i) => ({
      '--x': `${rand(0, 100)}vw`,
      '--drift': `${rand(-18, 18)}vw`,
      '--rot': `${rand(360, 1260) * (Math.random() < 0.5 ? -1 : 1)}deg`,
      '--delay': `${rand(0, 0.7)}s`,
      '--dur': `${rand(2.2, 3.8)}s`,
      '--w': `${rand(6, 11)}px`,
      '--h': `${i % 4 === 0 ? rand(6, 11) : rand(12, 18)}px`,
      '--radius': i % 4 === 0 ? '50%' : '2px',
      '--colour': CONFETTI_COLOURS[i % CONFETTI_COLOURS.length]!,
    }))
  );
  return (
    <>
      {pieces.map((style, i) => (
        <i key={i} className="confetti" style={style as Vars} />
      ))}
    </>
  );
}

function LBurst() {
  const [ls] = useState(() =>
    Array.from({ length: 28 }, () => {
      const s0 = rand(0.25, 0.7);
      return {
        '--x': `${rand(6, 94)}vw`,
        '--y': `${rand(8, 92)}vh`,
        '--s0': String(s0),
        '--s1': String(s0 + rand(0.8, 2.4)),
        '--rot': `${rand(-30, 30)}deg`,
        '--delay': `${rand(0, 1.4)}s`,
        '--dur': `${rand(1.1, 1.8)}s`,
      };
    })
  );
  return (
    <>
      {ls.map((style, i) => (
        <img key={i} className="l-emoji" src={L_EMOJI} alt="" style={style as Vars} />
      ))}
    </>
  );
}

export function Celebration({ kind, onDone }: { kind: 'win' | 'lose'; onDone: () => void }) {
  useEffect(() => {
    const t = setTimeout(onDone, 4800);
    return () => clearTimeout(t);
  }, [onDone]);
  return (
    <div className="celebration" aria-hidden="true">
      {kind === 'win' ? <Confetti /> : <LBurst />}
    </div>
  );
}
