import { useState, type FormEvent } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { CalendarDays, ChevronDown, ChevronRight, ChevronUp, Gift, KeyRound, Plus, Sparkles, Users, X } from 'lucide-react';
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
  const [showPollDates, setShowPollDates] = useState(false);
  const [pollDates, setPollDates] = useState<string[]>(['', '', '']);
  const [joinCode, setJoinCode] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const handleCreate = async (e: FormEvent) => {
    e.preventDefault();
    if (!title.trim() || submitting) return;
    setSubmitting(true);
    haptic('light');
    try {
      const cleanedPollDates = pollDates.map((d) => d.trim()).filter(Boolean);
      const created = await api.createRoom({
        title: title.trim(),
        budget: budget.trim(),
        exchangeDate: exchangeDate.trim(),
        description: description.trim(),
        ...(cleanedPollDates.length > 0 ? { pollDates: cleanedPollDates } : {}),
      });
      haptic('success');
      setModal(null);
      setTitle('');
      setBudget('');
      setExchangeDate('');
      setDescription('');
      setShowPollDates(false);
      setPollDates(['', '', '']);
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
        <div className="pointer-events-none absolute -top-10 -right-8 h-36 w-36 rounded-full bg-amber-400/20 blur-2xl" />
        <div className="flex items-center gap-3.5">
          <Avatar user={user} size="md" />
          <div className="min-w-0">
            <div className="text-xs font-medium text-amber-200/80">С наступающим ✨</div>
            <h1 className="truncate text-xl font-bold text-amber-50">
              Привет, {user.firstName}!
            </h1>
          </div>
        </div>
        <p className="mt-3 text-sm leading-relaxed text-amber-100/80">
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
            className="glass-card flex items-center justify-center gap-1.5 rounded-2xl px-3.5 py-3 text-xs font-semibold text-amber-100 transition hover:bg-white/10"
          >
            <KeyRound className="h-4 w-4 text-amber-300" />
            Войти по коду
          </button>
        </div>
      </div>

      <NotifyBanner botUsername={botUsername} botStarted={botStarted} />

      {/* Rooms List */}
      <div>
        <div className="mb-2.5 flex items-center justify-between px-1">
          <h2 className="text-xs font-semibold tracking-wider text-amber-200/80 uppercase">
            Мои комнаты
          </h2>
          <span className="text-xs text-amber-100/50">{rooms.length}</span>
        </div>

        {loading ? (
          <div className="glass-card rounded-3xl p-8 text-center text-sm text-amber-100/55">
            Загружаем комнаты...
          </div>
        ) : rooms.length === 0 ? (
          <div className="glass-card rounded-3xl p-8 text-center">
            <Gift className="mx-auto h-10 w-10 text-amber-300/60" strokeWidth={1.5} />
            <p className="mt-3 text-sm font-medium text-amber-50">Пока нет ни одной комнаты</p>
            <p className="mt-1 text-xs text-amber-100/60">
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
                className="glass-card flex w-full items-center gap-3.5 rounded-3xl p-4 text-left transition hover:bg-white/10 active:scale-[0.99]"
              >
                <div
                  className={`flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl ${
                    room.status === 'drawn'
                      ? 'bg-gradient-to-br from-amber-400/25 to-rose-500/25 text-amber-300'
                      : 'bg-emerald-400/15 text-emerald-300'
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
                    <span className="truncate font-semibold text-amber-50">{room.title}</span>
                  </div>
                  <div className="mt-1 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-amber-100/65">
                    <span className="inline-flex items-center gap-1">
                      <Users className="h-3.5 w-3.5" />
                      {room.participantCount}
                    </span>
                    <span>•</span>
                    <span className={room.status === 'drawn' ? 'text-amber-300' : 'text-emerald-300'}>
                      {room.status === 'drawn'
                        ? room.revealed
                          ? 'Жребий открыт'
                          : '🎁 Открой подарок!'
                        : 'Сбор участников'}
                    </span>
                  </div>
                </div>

                <ChevronRight className="h-5 w-5 shrink-0 text-amber-100/40" />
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
            className="fixed inset-0 z-50 flex items-end justify-center bg-black/65 p-3 backdrop-blur-sm sm:items-center"
            onClick={() => setModal(null)}
          >
            <motion.div
              initial={{ y: 40, opacity: 0 }}
              animate={{ y: 0, opacity: 1 }}
              exit={{ y: 40, opacity: 0 }}
              onClick={(e) => e.stopPropagation()}
              className="max-h-[90vh] w-full max-w-md overflow-y-auto rounded-3xl border border-amber-300/20 bg-[#0b1d26] p-5 shadow-2xl"
            >
              <div className="mb-4 flex items-center justify-between">
                <h3 className="text-base font-bold text-amber-50">
                  {modal === 'create' ? '🎄 Новая комната' : '🔑 Войти по коду'}
                </h3>
                <button
                  type="button"
                  onClick={() => setModal(null)}
                  className="rounded-xl p-1.5 text-amber-100/60 hover:bg-white/10"
                >
                  <X className="h-5 w-5" />
                </button>
              </div>

              {modal === 'create' ? (
                <form onSubmit={handleCreate} className="space-y-3">
                  <div>
                    <label className="text-xs font-medium text-amber-200/90">Название *</label>
                    <input
                      type="text"
                      required
                      minLength={2}
                      maxLength={80}
                      value={title}
                      onChange={(e) => setTitle(e.target.value)}
                      placeholder="Например, Новый год с друзьями"
                      className="mt-1 w-full rounded-xl border border-white/12 bg-white/6 px-3.5 py-2.5 text-sm text-amber-50 placeholder-amber-100/35 focus:border-amber-400/60 focus:outline-none"
                    />
                  </div>

                  <div className="grid grid-cols-2 gap-2.5">
                    <div>
                      <label className="text-xs font-medium text-amber-200/90">Бюджет</label>
                      <div className="relative mt-1">
                        <input
                          type="text"
                          maxLength={60}
                          value={budget}
                          onChange={(e) => setBudget(e.target.value)}
                          placeholder="до 100"
                          className="w-full rounded-xl border border-white/12 bg-white/6 py-2.5 pr-9 pl-3.5 text-sm text-amber-50 placeholder-amber-100/35 focus:border-amber-400/60 focus:outline-none"
                        />
                        <span
                          aria-hidden="true"
                          className="pointer-events-none absolute top-1/2 right-3 -translate-y-1/2 text-sm text-amber-200/65"
                        >
                          <BynIcon />
                        </span>
                      </div>
                    </div>
                    <div>
                      <label className="text-xs font-medium text-amber-200/90">Дата обмена</label>
                      <input
                        type="text"
                        maxLength={60}
                        value={exchangeDate}
                        onChange={(e) => setExchangeDate(e.target.value)}
                        placeholder="30 декабря"
                        className="mt-1 w-full rounded-xl border border-white/12 bg-white/6 px-3.5 py-2.5 text-sm text-amber-50 placeholder-amber-100/35 focus:border-amber-400/60 focus:outline-none"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="text-xs font-medium text-amber-200/90">
                      Описание / правила
                    </label>
                    <textarea
                      rows={2}
                      maxLength={500}
                      value={description}
                      onChange={(e) => setDescription(e.target.value)}
                      placeholder="Где и когда вручаем подарки..."
                      className="mt-1 w-full rounded-xl border border-white/12 bg-white/6 px-3.5 py-2.5 text-sm text-amber-50 placeholder-amber-100/35 focus:border-amber-400/60 focus:outline-none"
                    />
                  </div>

                  {/* Optional 3-date poll inputs */}
                  <div className="rounded-2xl border border-white/10 bg-white/4 p-3">
                    <button
                      type="button"
                      onClick={() => {
                        haptic('light');
                        setShowPollDates((prev) => !prev);
                      }}
                      className="flex w-full items-center justify-between text-xs font-medium text-amber-200/90"
                    >
                      <span className="flex items-center gap-1.5">
                        <CalendarDays className="h-3.5 w-3.5 text-amber-300" />
                        Варианты дат для голосования (3 поля)
                      </span>
                      {showPollDates ? (
                        <ChevronUp className="h-4 w-4 text-amber-200/70" />
                      ) : (
                        <ChevronDown className="h-4 w-4 text-amber-200/70" />
                      )}
                    </button>

                    {showPollDates && (
                      <div className="mt-2.5 space-y-2">
                        {pollDates.map((val, idx) => (
                          <input
                            key={idx}
                            type="text"
                            maxLength={60}
                            value={val}
                            onChange={(e) =>
                              setPollDates((prev) =>
                                prev.map((item, i) => (i === idx ? e.target.value : item))
                              )
                            }
                            placeholder={
                              idx === 0
                                ? 'Вариант 1 (напр. 25 декабря)'
                                : idx === 1
                                  ? 'Вариант 2 (напр. 27 декабря)'
                                  : 'Вариант 3 (напр. 30 декабря)'
                            }
                            className="w-full rounded-xl border border-white/12 bg-black/25 px-3 py-2 text-xs text-amber-50 placeholder-amber-100/35 focus:border-amber-400/60 focus:outline-none"
                          />
                        ))}
                      </div>
                    )}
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
                    <label className="text-xs font-medium text-amber-200/90">Код комнаты</label>
                    <input
                      type="text"
                      required
                      value={joinCode}
                      onChange={(e) => setJoinCode(e.target.value.toUpperCase())}
                      placeholder="Например, X7K9P2"
                      className="mt-1 w-full rounded-xl border border-white/12 bg-white/6 px-3.5 py-3 text-center text-lg font-bold tracking-widest text-amber-50 uppercase placeholder-amber-100/30 focus:border-amber-400/60 focus:outline-none"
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
