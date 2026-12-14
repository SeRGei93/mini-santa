import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Send, ShieldCheck } from 'lucide-react';
import { api } from '../api';
import type { ChatMessage } from '../types';
import { haptic } from '../telegram';

export function AnonymousChat({
  roomId,
  recipientName,
  initialChannel = 'as-santa',
  onToast,
}: {
  roomId: string;
  recipientName: string;
  initialChannel?: 'as-santa' | 'with-santa';
  onToast: (msg: string) => void;
}) {
  const [channel, setChannel] = useState<'as-santa' | 'with-santa'>(initialChannel);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [loading, setLoading] = useState(true);
  const [draft, setDraft] = useState('');
  const [sending, setSending] = useState(false);
  const bottomRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    setChannel(initialChannel);
  }, [initialChannel]);

  useEffect(() => {
    let active = true;
    const load = async (silent = false) => {
      if (!silent) setLoading(true);
      try {
        const res = await api.getMessages(roomId, channel);
        if (active) setMessages(res.messages);
      } catch (err) {
        if (active && !silent) {
          onToast(err instanceof Error ? err.message : 'Не удалось загрузить чат');
        }
      } finally {
        if (active && !silent) setLoading(false);
      }
    };
    void load(false);
    const timer = setInterval(() => void load(true), 4500);
    return () => {
      active = false;
      clearInterval(timer);
    };
  }, [roomId, channel, onToast]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages.length, channel]);

  const handleSend = async (e: FormEvent) => {
    e.preventDefault();
    const body = draft.trim();
    if (!body || sending) return;
    setSending(true);
    haptic('light');
    try {
      const created = await api.sendMessage(roomId, channel, body);
      setMessages((prev) => [...prev, created]);
      setDraft('');
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Не удалось отправить сообщение');
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="space-y-3">
      <div className="grid grid-cols-2 gap-1.5 rounded-2xl border border-[#C95BFF]/20 bg-[#140F20]/70 p-1">
        <button
          type="button"
          onClick={() => {
            haptic('select');
            setChannel('as-santa');
          }}
          className={`rounded-xl px-3 py-2 text-xs font-semibold transition ${
            channel === 'as-santa'
              ? 'bg-[#FFE800] text-[#0A0A0E] shadow-[0_4px_14px_-4px_rgba(255,232,0,0.5)]'
              : 'text-[#E4D9F8]/75 hover:bg-[#C95BFF]/10 hover:text-[#FAF8FF]'
          }`}
        >
          🎁 Подопечному
        </button>
        <button
          type="button"
          onClick={() => {
            haptic('select');
            setChannel('with-santa');
          }}
          className={`rounded-xl px-3 py-2 text-xs font-semibold transition ${
            channel === 'with-santa'
              ? 'bg-[#FFE800] text-[#0A0A0E] shadow-[0_4px_14px_-4px_rgba(255,232,0,0.5)]'
              : 'text-[#E4D9F8]/75 hover:bg-[#C95BFF]/10 hover:text-[#FAF8FF]'
          }`}
        >
          🎅 Моему Санте
        </button>
      </div>

      <div className="glass-card flex h-[430px] flex-col overflow-hidden rounded-3xl">
        <div className="flex items-center gap-2 border-b border-[#C95BFF]/15 px-4 py-3 text-xs text-[#E4D9F8]/80">
          <ShieldCheck className="h-4 w-4 shrink-0 text-[#C95BFF]" />
          {channel === 'as-santa' ? (
            <span>
              Ты пишешь <strong className="text-[#FFE800]">{recipientName}</strong> анонимно — тебя
              видно как «Тайный Санта»
            </span>
          ) : (
            <span>Чат с твоим Тайным Сантой. Его имя скрыто до самого обмена подарками</span>
          )}
        </div>

        <div className="flex-1 space-y-2.5 overflow-y-auto px-4 py-3">
          {loading ? (
            <div className="py-12 text-center text-sm text-[#E4D9F8]/55">Загружаем переписку...</div>
          ) : messages.length === 0 ? (
            <div className="py-12 text-center text-sm text-[#E4D9F8]/60">
              {channel === 'as-santa'
                ? 'Спроси про размер, любимый вкус или уточни детали вишлиста — полная анонимность!'
                : 'Здесь появятся сообщения от твоего Тайного Санты. Ты тоже можешь написать первым!'}
            </div>
          ) : (
            messages.map((m) => (
              <div key={m.id} className={`flex ${m.isMine ? 'justify-end' : 'justify-start'}`}>
                <div
                  className={`max-w-[82%] rounded-2xl px-3.5 py-2.5 text-sm leading-relaxed ${
                    m.isMine
                      ? 'rounded-br-sm bg-gradient-to-br from-[#FFE800] to-[#F7E018] text-[#0A0A0E]'
                      : 'rounded-bl-sm border border-[#C95BFF]/30 bg-[#1E1530]/85 text-[#FAF8FF]'
                  }`}
                >
                  <div
                    className={`mb-0.5 text-[10px] font-semibold uppercase ${
                      m.isMine ? 'text-[#0A0A0E]/65' : 'text-[#C95BFF]'
                    }`}
                  >
                    {m.isMine
                      ? channel === 'as-santa'
                        ? 'Ты (Санта)'
                        : 'Ты'
                      : channel === 'as-santa'
                        ? recipientName
                        : 'Тайный Санта'}
                  </div>
                  <p className="whitespace-pre-wrap break-words">{m.body}</p>
                </div>
              </div>
            ))
          )}
          <div ref={bottomRef} />
        </div>

        <form
          onSubmit={handleSend}
          className="flex items-center gap-2 border-t border-[#C95BFF]/15 bg-[#0A0A0E]/45 p-3"
        >
          <input
            type="text"
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            placeholder="Написать анонимное сообщение..."
            maxLength={1500}
            className="flex-1 rounded-xl border border-[#C95BFF]/25 bg-[#140F20]/80 px-3.5 py-2.5 text-sm text-[#FAF8FF] placeholder-[#E4D9F8]/40 focus:border-[#FFE800]/75 focus:outline-none"
          />
          <button
            type="submit"
            disabled={sending || !draft.trim()}
            className="btn-gold flex h-10 w-10 shrink-0 items-center justify-center rounded-xl disabled:opacity-45"
            aria-label="Отправить"
          >
            <Send className="h-4 w-4" />
          </button>
        </form>
      </div>
    </div>
  );
}
