import { expect, test } from 'bun:test';
import type { ClientMessage, ServerMessage } from '@hexaflex/engine';
import { withLingeringSessions } from '../src/net/sessions.ts';
import type { Status, TransportHandlers } from '../src/net/transport.ts';

function fakeFactory() {
  const created: { handlers: TransportHandlers; sent: ClientMessage[]; closed: boolean }[] = [];
  const factory = (options: { game_id: string; handlers: TransportHandlers }) => {
    const t = { handlers: options.handlers, sent: [] as ClientMessage[], closed: false };
    created.push(t);
    queueMicrotask(() => t.handlers.onStatus('open'));
    return {
      isHost: true,
      send: (m: ClientMessage) => t.sent.push(m),
      close: () => {
        t.closed = true;
      },
    };
  };
  return { created, factory };
}

const ui = () => {
  const statuses: Status[] = [];
  const messages: ServerMessage[] = [];
  return {
    statuses,
    messages,
    handlers: { onStatus: (s: Status) => statuses.push(s), onMessage: (m: ServerMessage) => messages.push(m) },
  };
};
const tick = (ms = 5) => new Promise(r => setTimeout(r, ms));

test('leaving and coming back reuses the live transport and reattaches the UI', async () => {
  const { created, factory } = fakeFactory();
  const create = withLingeringSessions(factory, { lingerMs: 50, reload: () => {} });
  const a = ui();
  const t1 = create({ game_id: 'g', handlers: a.handlers });
  await tick();
  t1.close();
  created[0]!.handlers.onMessage({ type: 'seats', seats: [] }); // while away: nobody listens
  const b = ui();
  const t2 = create({ game_id: 'g', handlers: b.handlers });
  await tick();
  expect(created).toHaveLength(1); // no reconnect
  expect(b.statuses).toEqual(['open']); // told the current status
  created[0]!.handlers.onMessage({ type: 'seats', seats: [] });
  expect(b.messages).toHaveLength(1);
  expect(a.messages).toHaveLength(0);
  t2.send({ type: 'rematch', game_id: 'g' });
  expect(created[0]!.sent).toHaveLength(1);
  expect(created[0]!.closed).toBe(false);
});

test('after lingering it really closes; returning in the same page reloads', async () => {
  const { created, factory } = fakeFactory();
  let reloads = 0;
  const create = withLingeringSessions(factory, { lingerMs: 20, reload: () => reloads++ });
  create({ game_id: 'g', handlers: ui().handlers }).close();
  await tick(40);
  expect(created[0]!.closed).toBe(true);
  create({ game_id: 'g', handlers: ui().handlers });
  expect(reloads).toBe(1);
  expect(created).toHaveLength(1);
  // Other games are unaffected.
  create({ game_id: 'other', handlers: ui().handlers });
  expect(created).toHaveLength(2);
});
