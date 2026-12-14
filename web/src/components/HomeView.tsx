import { useState, type FormEvent } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { ChevronRight, Gift, KeyRound, Plus, Sparkles, Users, X } from 'lucide-react';
import type { RoomSummary, UserInfo } from '../types';
import { Avatar } from './Avatar';
import { BynIcon } from './BynIcon';
import { NotifyBanner } from './NotifyBanner';
import { api } from '../api';
import { haptic } from '../telegram';

export function HomeView({
  user,
  rooms,
  loading,
  botUsername,
  botStarted,
  onSelectRoom,
  onRefresh,
  onToast,
}: {
  user: UserInfo;
  rooms: RoomSummary[];
  loading: boolean;
  botUsername: string;
  botStarted: boolean;
  onSelectRoom: (id: string) => void;
  onRefresh: () => Promise<void>;
  onToast: (msg: string) => void;
}) {
  const [modal, setModal] = useState<'create' | 'join' | null>(null);
  const [title, setTitle] = useState('');
  const [budget, setBudget] = useState('');
  const [exchangeDate, setExchangeDate] = useState('');
  const [description, setDescription] = useState('');
  const [joinCode, setJoinCode] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const handleCreate = async (e: FormEvent) => {
    e.preventDefault();
    if (!title.trim() || submitting) return;
    setSubmitting(true);
    haptic('light');
    try {
      const created = await api.createRoom({
        title: title.trim(),
        budget: budget.trim(),
        exchangeDate: exchangeDate.trim(),
        description: description.trim(),
      });
      haptic('success');
      setModal(null);
      setTitle('');
      setBudget('');
      setExchangeDate('');
      setDescription('');
      await onRefresh();
      onSelectRoom(created.id);
    } catch (err) {
      haptic('error');
      onToast(err instanceof Error ? err.message : 'Ошибка создания комнаты');
    } finally {
      setSubmitting(false);
    }
  };

  const handleJoin = async (e: FormEvent) => {
    e.preventDefault();
    if (!joinCode.trim() || submitting) return;
    setSubmitting(true);
    haptic('light');
    try {
      const joined = await api.joinRoom(joinCode.trim());
      haptic('success');
      setModal(null);
      setJoinCode('');
      await onRefresh();
      onSelectRoom(joined.id);
    } catch (err) {
      haptic('error');
      onToast(err instanceof Error ? err.message : 'Не удалось войти в комнату');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-5 pb-8">
      {/* Hero Banner */}
      <div className="glass-card-warm relative overflow-hidden rounded-3xl p-5">
        <div className="pointer-events-none absolute -top-10 -right-8 h-36 w-36 rounded-full bg-[#C95BFF]/25 blur-2xl" />
        <div className="pointer-events-none absolute -bottom-10 -left-8 h-28 w-28 rounded-full bg-[#FFE800]/15 blur-2xl" />
        <div className="flex items-start justify-between gap-2">
          <div className="flex min-w-0 items-center gap-3.5">
            <Avatar user={user} size="md" />
            <div className="min-w-0">
              <div className="text-xs font-medium text-[#FFE800]/90">С наступающим ✨</div>
              <h1 className="truncate text-xl font-bold text-[#FAF8FF]">
                Привет, {user.firstName}!
              </h1>
            </div>
          </div>
          <span className="shrink-0 rounded-full border border-[#FFE800]/50 bg-[#0A0A0E]/60 px-2.5 py-1 text-[10px] font-extrabold tracking-wider text-[#FFE800] uppercase shadow-[0_0_16px_-4px_rgba(255,232,0,0.45)]">
            Ехай/Пей
          </span>
        </div>
        <p className="mt-3 text-sm leading-relaxed text-[#E4D9F8]/85">
          Создавай уютные комнаты «Тайного Санты», делись вишлистом и общайся с подопечным
          анонимно.
        </p>

        <div className="mt-4 grid grid-cols-2 gap-2.5">
          <button
            type="button"
            onClick={() => {
              haptic('light');
              setModal('create');
            }}
            className="btn-gold flex items-center justify-center gap-1.5 rounded-2xl px-3.5 py-3 text-xs"
          >
            <Plus className="h-4 w-4" />
            Создать комнату
          </button>
          <button
            type="button"
            onClick={() => {
              haptic('light');
              setModal('join');
            }}
            className="glass-card flex items-center justify-center gap-1.5 rounded-2xl px-3.5 py-3 text-xs font-semibold text-[#FAF8FF] transition hover:bg-[#C95BFF]/15"
          >
            <KeyRound className="h-4 w-4 text-[#C95BFF]" />
            Войти по коду
          </button>
        </div>
      </div>

      <NotifyBanner botUsername={botUsername} botStarted={botStarted} />

      {/* Rooms List */}
      <div>
        <div className="mb-2.5 flex items-center justify-between px-1">
          <h2 className="text-xs font-semibold tracking-wider text-[#C95BFF] uppercase">
            Мои комнаты
          </h2>
          <span className="text-xs text-[#E4D9F8]/55">{rooms.length}</span>
        </div>

        {loading ? (
          <div className="glass-card rounded-3xl p-8 text-center text-sm text-[#E4D9F8]/60">
            Загружаем комнаты...
          </div>
        ) : rooms.length === 0 ? (
          <div className="glass-card rounded-3xl p-8 text-center">
            <Gift className="mx-auto h-10 w-10 text-[#C95BFF]/70" strokeWidth={1.5} />
            <p className="mt-3 text-sm font-medium text-[#FAF8FF]">Пока нет ни одной комнаты</p>
            <p className="mt-1 text-xs text-[#E4D9F8]/65">
              Создай первую игру для друзей или коллег — или введи код приглашения.
            </p>
          </div>
        ) : (
          <div className="space-y-2.5">
            {rooms.map((room) => (
              <button
                key={room.id}
                type="button"
                onClick={() => {
                  haptic('select');
                  onSelectRoom(room.id);
                }}
                className="glass-card flex w-full items-center gap-3.5 rounded-3xl p-4 text-left transition hover:border-[#FFE800]/35 hover:bg-[#C95BFF]/10 active:scale-[0.99]"
              >
                <div
                  className={`flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl ${
                    room.status === 'drawn'
                      ? 'bg-gradient-to-br from-[#FFE800]/25 to-[#C95BFF]/30 text-[#FFE800]'
                      : 'bg-[#C95BFF]/18 text-[#C95BFF]'
                  }`}
                >
                  {room.status === 'drawn' ? (
                    <Sparkles className="h-6 w-6" />
                  ) : (
                    <Gift className="h-6 w-6" />
                  )}
                </div>

                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    <span className="truncate font-semibold text-[#FAF8FF]">{room.title}</span>
                  </div>
                  <div className="mt-1 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-[#E4D9F8]/65">
                    <span className="inline-flex items-center gap-1">
                      <Users className="h-3.5 w-3.5" />
                      {room.participantCount}
                    </span>
                    <span>•</span>
                    <span className={room.status === 'drawn' ? 'text-[#FFE800]' : 'text-[#C95BFF]'}>
                      {room.status === 'drawn'
                        ? room.revealed
                          ? 'Жребий открыт'
                          : '🎁 Открой подарок!'
                        : 'Сбор участников'}
                    </span>
                  </div>
                </div>

                <ChevronRight className="h-5 w-5 shrink-0 text-[#E4D9F8]/45" />
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Bottom Sheet Modals */}
      <AnimatePresence>
        {modal && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-50 flex items-end justify-center bg-[#0A0A0E]/75 p-3 backdrop-blur-sm sm:items-center"
            onClick={() => setModal(null)}
          >
            <motion.div
              initial={{ y: 40, opacity: 0 }}
              animate={{ y: 0, opacity: 1 }}
              exit={{ y: 40, opacity: 0 }}
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-md rounded-3xl border border-[#C95BFF]/35 bg-[#140F20] p-5 shadow-[0_24px_60px_-12px_rgba(0,0,0,0.85)]"
            >
              <div className="mb-4 flex items-center justify-between">
                <h3 className="text-base font-bold text-[#FAF8FF]">
                  {modal === 'create' ? '🎄 Новая комната' : '🔑 Войти по коду'}
                </h3>
                <button
                  type="button"
                  onClick={() => setModal(null)}
                  className="rounded-xl p-1.5 text-[#E4D9F8]/65 hover:bg-[#C95BFF]/15 hover:text-[#FAF8FF]"
                >
                  <X className="h-5 w-5" />
                </button>
              </div>

              {modal === 'create' ? (
                <form onSubmit={handleCreate} className="space-y-3">
                  <div>
                    <label className="text-xs font-medium text-[#E4D9F8]/90">Название *</label>
                    <input
                      type="text"
                      required
                      minLength={2}
                      maxLength={80}
                      value={title}
                      onChange={(e) => setTitle(e.target.value)}
                      placeholder="Например, Новый год с друзьями"
                      className="mt-1 w-full rounded-xl border border-[#C95BFF]/25 bg-[#0A0A0E]/60 px-3.5 py-2.5 text-sm text-[#FAF8FF] placeholder-[#E4D9F8]/35 focus:border-[#FFE800]/75 focus:outline-none"
                    />
                  </div>

                  <div className="grid grid-cols-2 gap-2.5">
                    <div>
                      <label className="text-xs font-medium text-[#E4D9F8]/90">Бюджет</label>
                      <div className="relative mt-1">
                        <input
                          type="text"
                          maxLength={60}
                          value={budget}
                          onChange={(e) => setBudget(e.target.value)}
                          placeholder="до 100"
                          className="w-full rounded-xl border border-[#C95BFF]/25 bg-[#0A0A0E]/60 py-2.5 pr-9 pl-3.5 text-sm text-[#FAF8FF] placeholder-[#E4D9F8]/35 focus:border-[#FFE800]/75 focus:outline-none"
                        />
                        <span
                          aria-hidden="true"
                          className="pointer-events-none absolute top-1/2 right-3 -translate-y-1/2 text-sm text-[#FFE800]/80"
                        >
                          <BynIcon />
                        </span>
                      </div>
                    </div>
                    <div>
                      <label className="text-xs font-medium text-[#E4D9F8]/90">Дата обмена</label>
                      <input
                        type="text"
                        maxLength={40}
                        value={exchangeDate}
                        onChange={(e) => setExchangeDate(e.target.value)}
                        placeholder="30 декабря"
                        className="mt-1 w-full rounded-xl border border-[#C95BFF]/25 bg-[#0A0A0E]/60 px-3.5 py-2.5 text-sm text-[#FAF8FF] placeholder-[#E4D9F8]/35 focus:border-[#FFE800]/75 focus:outline-none"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="text-xs font-medium text-[#E4D9F8]/90">
                      Описание / правила
                    </label>
                    <textarea
                      rows={2}
                      maxLength={500}
                      value={description}
                      onChange={(e) => setDescription(e.target.value)}
                      placeholder="Где и когда вручаем подарки..."
                      className="mt-1 w-full rounded-xl border border-[#C95BFF]/25 bg-[#0A0A0E]/60 px-3.5 py-2.5 text-sm text-[#FAF8FF] placeholder-[#E4D9F8]/35 focus:border-[#FFE800]/75 focus:outline-none"
                    />
                  </div>

                  <button
                    type="submit"
                    disabled={submitting || title.trim().length < 2}
                    className="btn-gold mt-2 w-full rounded-2xl px-4 py-3 text-sm disabled:opacity-45"
                  >
                    {submitting ? 'Создаём...' : 'Создать комнату'}
                  </button>
                </form>
              ) : (
                <form onSubmit={handleJoin} className="space-y-3">
                  <div>
                    <label className="text-xs font-medium text-[#E4D9F8]/90">Код комнаты</label>
                    <input
                      type="text"
                      required
                      value={joinCode}
                      onChange={(e) => setJoinCode(e.target.value.toUpperCase())}
                      placeholder="Например, X7K9P2"
                      className="mt-1 w-full rounded-xl border border-[#C95BFF]/25 bg-[#0A0A0E]/60 px-3.5 py-3 text-center text-lg font-bold tracking-widest text-[#FAF8FF] uppercase placeholder-[#E4D9F8]/30 focus:border-[#FFE800]/75 focus:outline-none"
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={submitting || joinCode.trim().length < 3}
                    className="btn-gold w-full rounded-2xl px-4 py-3 text-sm disabled:opacity-45"
                  >
                    {submitting ? 'Входим...' : 'Присоединиться'}
                  </button>
                </form>
              )}
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
