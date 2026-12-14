import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Crown, MessagesSquare, Send, Trash2 } from 'lucide-react';
import { api } from '../api';
import type { RoomChatMessage } from '../types';
import { Avatar } from './Avatar';
import { haptic } from '../telegram';

function formatMessageTime(raw: string): string {
  const normalized = raw.includes('T') ? raw : `${raw.replace(' ', 'T')}Z`;
  const date = new Date(normalized);
  if (Number.isNaN(date.getTime())) return '';
  const now = new Date();
  const sameDay =
    date.getFullYear() === now.getFullYear() &&
    date.getMonth() === now.getMonth() &&
    date.getDate() === now.getDate();
  if (sameDay) {
    return date.toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' });
  }
  return date.toLocaleString('ru-RU', {
    day: '2-digit',
    month: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function RoomChat({
  roomId,
  ownerId,
  isOwner,
  onToast,
  onCountChange,
  heightClass = 'h-[340px]',
}: {
  roomId: string;
  ownerId: number;
  isOwner: boolean;
  onToast: (msg: string) => void;
  onCountChange?: (count: number) => void;
  heightClass?: string;
}) {
  const [messages, setMessages] = useState<RoomChatMessage[]>([]);
  const [loading, setLoading] = useState(true);
  const [draft, setDraft] = useState('');
  const [sending, setSending] = useState(false);
  const [deletingId, setDeletingId] = useState<number | null>(null);
  const bottomRef = useRef<HTMLDivElement | null>(null);
  const lastMessageIdRef = useRef<number | null>(null);

  useEffect(() => {
    let active = true;
    const load = async (silent = false) => {
      if (!silent) setLoading(true);
      try {
        const res = await api.getRoomChat(roomId);
        if (active) {
          setMessages(res.messages);
          onCountChange?.(res.messages.length);
        }
      } catch (err) {
        if (active && !silent) {
          onToast(err instanceof Error ? err.message : 'Не удалось загрузить общий чат');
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
  }, [roomId, onToast, onCountChange]);

  useEffect(() => {
    const lastId = messages.length > 0 ? messages[messages.length - 1].id : null;
    if (lastId !== null && lastId !== lastMessageIdRef.current) {
      bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
    lastMessageIdRef.current = lastId;
  }, [messages]);

  const handleSend = async (e: FormEvent) => {
    e.preventDefault();
    const body = draft.trim();
    if (!body || sending) return;
    setSending(true);
    haptic('light');
    try {
      const created = await api.sendRoomChatMessage(roomId, body);
      setMessages((prev) => {
        const next = [...prev, created];
        onCountChange?.(next.length);
        return next;
      });
      setDraft('');
    } catch (err) {
      haptic('error');
      onToast(err instanceof Error ? err.message : 'Не удалось отправить сообщение');
    } finally {
      setSending(false);
    }
  };

  const handleDelete = async (messageId: number) => {
    if (deletingId !== null) return;
    setDeletingId(messageId);
    haptic('light');
    try {
      await api.deleteRoomChatMessage(roomId, messageId);
      setMessages((prev) => {
        const next = prev.filter((m) => m.id !== messageId);
        onCountChange?.(next.length);
        return next;
      });
    } catch (err) {
      haptic('error');
      onToast(err instanceof Error ? err.message : 'Не удалось удалить сообщение');
    } finally {
      setDeletingId(null);
    }
  };

  return (
    <div className={`glass-card flex ${heightClass} flex-col overflow-hidden rounded-3xl`}>
      <div className="flex items-center gap-2 border-b border-white/10 px-4 py-3 text-xs text-amber-100/75">
        <MessagesSquare className="h-4 w-4 shrink-0 text-amber-300" />
        <span>Общий чат комнаты — сообщения видны всем участникам</span>
      </div>

      <div className="flex-1 space-y-3 overflow-y-auto px-4 py-3">
        {loading ? (
          <div className="py-12 text-center text-sm text-amber-100/50">Загружаем сообщения...</div>
        ) : messages.length === 0 ? (
          <div className="py-12 text-center text-sm text-amber-100/55">
            Пока здесь тихо ❄️ Обсудите бюджет, дату обмена или просто поздоровайтесь!
          </div>
        ) : (
          messages.map((m) => {
            const canDelete = m.isMine || isOwner;
            const senderIsOwner = m.user.id === ownerId;
            const timeLabel = formatMessageTime(m.createdAt);

            return (
              <div
                key={m.id}
                className={`flex items-end gap-2 ${m.isMine ? 'flex-row-reverse' : 'flex-row'}`}
              >
                <Avatar user={m.user} size="sm" />
                <div
                  className={`group max-w-[78%] rounded-2xl px-3.5 py-2.5 text-sm leading-relaxed ${
                    m.isMine
                      ? 'rounded-br-sm bg-gradient-to-br from-amber-400 to-amber-500 text-slate-950'
                      : 'rounded-bl-sm border border-white/10 bg-white/10 text-amber-50'
                  }`}
                >
                  <div className="mb-1 flex items-center justify-between gap-2">
                    <div
                      className={`flex min-w-0 items-center gap-1 text-[11px] font-semibold ${
                        m.isMine ? 'text-slate-900/80' : 'text-amber-300/95'
                      }`}
                    >
                      <span className="truncate">{m.user.displayName}</span>
                      {senderIsOwner && (
                        <Crown
                          className={`h-3 w-3 shrink-0 ${
                            m.isMine ? 'text-slate-900/80' : 'text-amber-400'
                          }`}
                        />
                      )}
                    </div>
                    <div className="flex shrink-0 items-center gap-1.5">
                      {timeLabel && (
                        <span
                          className={`text-[10px] ${
                            m.isMine ? 'text-slate-900/60' : 'text-amber-100/45'
                          }`}
                        >
                          {timeLabel}
                        </span>
                      )}
                      {canDelete && (
                        <button
                          type="button"
                          disabled={deletingId === m.id}
                          onClick={() => handleDelete(m.id)}
                          className={`rounded-md p-0.5 transition disabled:opacity-40 ${
                            m.isMine
                              ? 'text-slate-900/50 hover:bg-black/10 hover:text-slate-950'
                              : 'text-amber-100/40 hover:bg-rose-500/20 hover:text-rose-200'
                          }`}
                          title="Удалить сообщение"
                          aria-label="Удалить сообщение"
                        >
                          <Trash2 className="h-3 w-3" />
                        </button>
                      )}
                    </div>
                  </div>
                  <p className="whitespace-pre-wrap break-words">{m.body}</p>
                </div>
              </div>
            );
          })
        )}
        <div ref={bottomRef} />
      </div>

      <form
        onSubmit={handleSend}
        className="flex items-center gap-2 border-t border-white/10 bg-black/20 p-3"
      >
        <input
          type="text"
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          placeholder="Написать в общий чат..."
          maxLength={1500}
          className="flex-1 rounded-xl border border-white/10 bg-white/8 px-3.5 py-2.5 text-sm text-amber-50 placeholder-amber-100/40 focus:border-amber-400/60 focus:outline-none"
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
  );
}
