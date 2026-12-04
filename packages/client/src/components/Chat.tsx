import { type ChatMessage, MAX_CHAT_LENGTH } from '@hexaflex/engine';
import { useEffect, useRef, useState } from 'react';
import { playerCls, playerName } from '../lib/players.ts';

const ChatIcon = () => (
  <svg
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="2"
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden="true"
  >
    <path d="M4 5h16a1 1 0 0 1 1 1v10a1 1 0 0 1-1 1H9l-5 4v-4H4a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1Z" />
  </svg>
);

const author = (m: ChatMessage) => m.name || (m.role === 'spectator' ? 'Spectator' : playerName(m.role));

const time = (at: number) => new Date(at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });

/** Floating chat: a button bottom-right (with an unread badge) that opens a small panel. */
export function Chat({ messages, onSend }: { messages: ChatMessage[]; onSend: (text: string) => void }) {
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState('');
  const [seen, setSeen] = useState(messages.length);
  const list = useRef<HTMLOListElement>(null);
  const input = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (open) {
      setSeen(messages.length);
      list.current?.scrollTo({ top: list.current.scrollHeight });
    }
  }, [open, messages.length]);

  // You can only send while the panel is open (which marks everything seen), so anything that arrives
  // while it's closed is unread. A new state (e.g. rejoining) can replace the history: never go negative.
  const unread = open ? 0 : Math.max(0, messages.length - seen);

  const submit = () => {
    const text = draft.trim();
    if (!text) return;
    onSend(text);
    setDraft('');
    input.current?.focus();
  };

  return (
    <>
      <button
        type="button"
        className="chat-toggle"
        aria-label={open ? 'Close chat' : unread ? `Chat, ${unread} unread` : 'Chat'}
        aria-expanded={open}
        onClick={() => setOpen(o => !o)}
      >
        <ChatIcon />
        {unread > 0 && <span className="chat-toggle__badge">{unread > 9 ? '9+' : unread}</span>}
      </button>

      {open && (
        <section className="chat" aria-label="Chat">
          <header className="chat__header">
            <h2>Chat</h2>
            <button
              type="button"
              className="rules-dialog__close"
              aria-label="Close chat"
              onClick={() => setOpen(false)}
            >
              ×
            </button>
          </header>
          <ol className="chat__list" ref={list}>
            {messages.length === 0 && <li className="hint">No messages yet. Say hi!</li>}
            {messages.map((m, i) => (
              <li key={`${m.at}-${i}`} className="chat__message" title={time(m.at)}>
                <b className={m.role === 'spectator' ? 'chat__spectator' : playerCls(m.role)}>{author(m)}</b>{' '}
                <span>{m.text}</span>
              </li>
            ))}
          </ol>
          <form
            className="chat__form"
            onSubmit={e => {
              e.preventDefault();
              submit();
            }}
          >
            <input
              ref={input}
              className="input input--small"
              placeholder="Message…"
              aria-label="Chat message"
              maxLength={MAX_CHAT_LENGTH}
              value={draft}
              onChange={e => setDraft(e.target.value)}
              onKeyDown={e => e.key === 'Escape' && setOpen(false)}
              // biome-ignore lint/a11y/noAutofocus: the user just opened the chat to type
              autoFocus
            />
            <button type="submit" className="button button--primary button--small" disabled={!draft.trim()}>
              Send
            </button>
          </form>
        </section>
      )}
    </>
  );
}
