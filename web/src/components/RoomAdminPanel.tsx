import { useEffect, useState, type FormEvent } from 'react';
import {
  AlertTriangle,
  CalendarDays,
  Check,
  ChevronDown,
  ChevronUp,
  Copy,
  Crown,
  Gift,
  Heart,
  KeyRound,
  Link2,
  Plus,
  RefreshCw,
  RotateCcw,
  Save,
  SlidersHorizontal,
  Trash2,
  UserMinus,
  Users,
} from 'lucide-react';
import { api } from '../api';
import { haptic } from '../telegram';
import type { DatePollData, RoomDetailResponse, RoomParticipant, WishlistLink } from '../types';
import { Avatar } from './Avatar';
import { BynIcon } from './BynIcon';
import { DatePollEditor } from './DatePollCard';

export function RoomAdminPanel({
  room,
  participants,
  datePoll,
  onRefresh,
  onDeleted,
  onToast,
}: {
  room: RoomDetailResponse['room'];
  participants: RoomParticipant[];
  datePoll: DatePollData;
  onRefresh: (resetTab?: boolean) => Promise<void>;
  onDeleted: () => void;
  onToast: (msg: string) => void;
}) {
  // 1. Room settings state
  const [title, setTitle] = useState(room.title);
  const [budget, setBudget] = useState(room.budget);
  const [exchangeDate, setExchangeDate] = useState(room.exchangeDate);
  const [description, setDescription] = useState(room.description);
  const [savingSettings, setSavingSettings] = useState(false);

  // 2. Invite code state
  const [regenerating, setRegenerating] = useState(false);
  const [copiedCode, setCopiedCode] = useState(false);

  // 3. Participant inline wishlist editor state
  const [editingUserId, setEditingUserId] = useState<number | null>(null);
  const [editWant, setEditWant] = useState('');
  const [editAvoid, setEditAvoid] = useState('');
  const [editLinks, setEditLinks] = useState<WishlistLink[]>([]);
  const [newLinkTitle, setNewLinkTitle] = useState('');
  const [newLinkUrl, setNewLinkUrl] = useState('');
  const [savingWishlist, setSavingWishlist] = useState(false);
  const [busyUserId, setBusyUserId] = useState<number | null>(null);

  // 4. Draw & danger zone state
  const [resettingDraw, setResettingDraw] = useState(false);
  const [deletingRoom, setDeletingRoom] = useState(false);

  useEffect(() => {
    setTitle(room.title);
    setBudget(room.budget);
    setExchangeDate(room.exchangeDate);
    setDescription(room.description);
  }, [room.id, room.title, room.budget, room.exchangeDate, room.description]);

  const handleSaveSettings = async (e: FormEvent) => {
    e.preventDefault();
    if (title.trim().length < 2 || savingSettings) return;
    setSavingSettings(true);
    haptic('light');
    try {
      await api.updateRoom(room.id, {
        title: title.trim(),
        budget: budget.trim(),
        exchangeDate: exchangeDate.trim(),
        description: description.trim(),
      });
      haptic('success');
      onToast('Настройки комнаты сохранены ✨');
      await onRefresh(false);
    } catch (err) {
      haptic('error');
      onToast(err instanceof Error ? err.message : 'Не удалось сохранить настройки');
    } finally {
      setSavingSettings(false);
    }
  };

  const handleCopyCode = async () => {
    haptic('light');
    try {
      await navigator.clipboard.writeText(room.inviteUrl);
      setCopiedCode(true);
      onToast('Ссылка-приглашение скопирована!');
      setTimeout(() => setCopiedCode(false), 2000);
    } catch {
      onToast(`Код комнаты: ${room.code}`);
    }
  };

  const handleRegenerateCode = async () => {
    if (regenerating) return;
    if (
      !window.confirm(
        'Создать новый код приглашения? Старая ссылка и старый код перестанут работать.'
      )
    ) {
      return;
    }
    setRegenerating(true);
    haptic('medium');
    try {
      const res = await api.regenerateCode(room.id);
      haptic('success');
      onToast(`Новый код приглашения: ${res.code}`);
      await onRefresh(false);
    } catch (err) {
      haptic('error');
      onToast(err instanceof Error ? err.message : 'Не удалось обновить код');
    } finally {
      setRegenerating(false);
    }
  };

  const openWishlistEditor = (participant: RoomParticipant) => {
    if (editingUserId === participant.user.id) {
      setEditingUserId(null);
      return;
    }
    haptic('select');
    setEditingUserId(participant.user.id);
    setEditWant(participant.wishlist?.want ?? '');
    setEditAvoid(participant.wishlist?.avoid ?? '');
    setEditLinks(participant.wishlist?.links ?? []);
    setNewLinkTitle('');
    setNewLinkUrl('');
  };

  const handleAddLink = () => {
    const t = newLinkTitle.trim();
    const u = newLinkUrl.trim();
    if (!t || !u) return;
    if (!/^https?:\/\//i.test(u)) {
      onToast('Ссылка должна начинаться с https:// или http://');
      return;
    }
    setEditLinks((prev) => [...prev, { title: t, url: u }]);
    setNewLinkTitle('');
    setNewLinkUrl('');
  };

  const handleSaveParticipantWishlist = async (userId: number, displayName: string) => {
    if (savingWishlist) return;
    setSavingWishlist(true);
    haptic('light');
    try {
      await api.updateParticipantWishlist(room.id, userId, {
        want: editWant,
        avoid: editAvoid,
        links: editLinks,
      });
      haptic('success');
      onToast(`Вишлист участника ${displayName} обновлён 🎁`);
      setEditingUserId(null);
      await onRefresh(false);
    } catch (err) {
      haptic('error');
      onToast(err instanceof Error ? err.message : 'Не удалось сохранить вишлист');
    } finally {
      setSavingWishlist(false);
    }
  };

  const handleTransferOwner = async (participant: RoomParticipant) => {
    if (busyUserId !== null) return;
    if (
      !window.confirm(
        `Передать права организатора участнику «${participant.user.displayName}»? Вы потеряете доступ к админке этой комнаты.`
      )
    ) {
      return;
    }
    setBusyUserId(participant.user.id);
    haptic('heavy');
    try {
      await api.transferOwner(room.id, participant.user.id);
      haptic('success');
      onToast(`Новый организатор: ${participant.user.displayName}`);
      await onRefresh(true);
    } catch (err) {
      haptic('error');
      onToast(err instanceof Error ? err.message : 'Не удалось передать права');
    } finally {
      setBusyUserId(null);
    }
  };

  const handleRemoveParticipant = async (participant: RoomParticipant) => {
    if (busyUserId !== null) return;
    if (
      !window.confirm(
        `Удалить участника «${participant.user.displayName}» из комнаты? Его исключения тоже будут удалены.`
      )
    ) {
      return;
    }
    setBusyUserId(participant.user.id);
    haptic('medium');
    try {
      await api.removeParticipant(room.id, participant.user.id);
      haptic('success');
      if (editingUserId === participant.user.id) {
        setEditingUserId(null);
      }
      onToast(`Участник ${participant.user.displayName} удалён`);
      await onRefresh(false);
    } catch (err) {
      haptic('error');
      onToast(err instanceof Error ? err.message : 'Не удалось удалить участника');
    } finally {
      setBusyUserId(null);
    }
  };

  const handleResetDraw = async () => {
    if (resettingDraw) return;
    if (
      !window.confirm(
        'Сбросить жеребьёвку? Все текущие пары и анонимные чаты будут безвозвратно удалены, а комната вернётся в режим сбора участников.'
      )
    ) {
      return;
    }
    setResettingDraw(true);
    haptic('heavy');
    try {
      await api.resetDraw(room.id);
      haptic('success');
      onToast('Жеребьёвка сброшена — комната снова в лобби 🎄');
      await onRefresh(true);
    } catch (err) {
      haptic('error');
      onToast(err instanceof Error ? err.message : 'Не удалось сбросить жеребьёвку');
    } finally {
      setResettingDraw(false);
    }
  };

  const handleDeleteRoom = async () => {
    if (deletingRoom) return;
    if (
      !window.confirm(
        `Удалить комнату «${room.title}» навсегда? Все участники, вишлисты, пары и переписки будут удалены без возможности восстановления.`
      )
    ) {
      return;
    }
    setDeletingRoom(true);
    haptic('heavy');
    try {
      await api.deleteRoom(room.id);
      haptic('success');
      onToast('Комната удалена');
      onDeleted();
    } catch (err) {
      haptic('error');
      onToast(err instanceof Error ? err.message : 'Не удалось удалить комнату');
    } finally {
      setDeletingRoom(false);
    }
  };

  return (
    <div className="space-y-4">
      {/* 1. Настройки комнаты */}
      <form onSubmit={handleSaveSettings} className="glass-card space-y-3.5 rounded-3xl p-4">
        <div className="flex items-center gap-2 text-xs font-semibold tracking-wider text-amber-200 uppercase">
          <SlidersHorizontal className="h-4 w-4 text-amber-300" />
          Настройки комнаты
        </div>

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
            className="mt-1 w-full rounded-xl border border-white/12 bg-black/25 px-3.5 py-2.5 text-sm text-amber-50 placeholder-amber-100/35 focus:border-amber-400/60 focus:outline-none"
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
                className="w-full rounded-xl border border-white/12 bg-black/25 py-2.5 pr-9 pl-3.5 text-sm text-amber-50 placeholder-amber-100/35 focus:border-amber-400/60 focus:outline-none"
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
              className="mt-1 w-full rounded-xl border border-white/12 bg-black/25 px-3.5 py-2.5 text-sm text-amber-50 placeholder-amber-100/35 focus:border-amber-400/60 focus:outline-none"
            />
          </div>
        </div>

        <div>
          <label className="text-xs font-medium text-amber-200/90">Описание / правила</label>
          <textarea
            rows={3}
            maxLength={500}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="Где и когда вручаем подарки..."
            className="mt-1 w-full rounded-xl border border-white/12 bg-black/25 px-3.5 py-2.5 text-sm text-amber-50 placeholder-amber-100/35 focus:border-amber-400/60 focus:outline-none"
          />
        </div>

        <button
          type="submit"
          disabled={savingSettings || title.trim().length < 2}
          className="btn-gold flex w-full items-center justify-center gap-2 rounded-2xl px-4 py-3 text-sm disabled:opacity-45"
        >
          <Save className="h-4 w-4" />
          {savingSettings ? 'Сохраняем...' : 'Сохранить изменения'}
        </button>
      </form>

      {/* 1.5. Голосование за дату */}
      <div className="glass-card space-y-3 rounded-3xl p-4">
        <div className="flex items-center gap-2 text-xs font-semibold tracking-wider text-amber-200 uppercase">
          <CalendarDays className="h-4 w-4 text-amber-300" />
          Варианты дат для голосования
        </div>
        <p className="text-xs leading-relaxed text-amber-100/70">
          Укажите от 1 до 6 вариантов даты обмена подарками. Голоса за неизменённые варианты
          сохранятся.
        </p>
        <DatePollEditor
          roomId={room.id}
          initialOptions={datePoll.options.map((o) => o.label)}
          onSaved={() => onRefresh(false)}
          onToast={onToast}
          compact
        />
      </div>

      {/* 2. Код приглашения */}
      <div className="glass-card space-y-3 rounded-3xl p-4">
        <div className="flex items-center gap-2 text-xs font-semibold tracking-wider text-amber-200 uppercase">
          <KeyRound className="h-4 w-4 text-amber-300" />
          Код приглашения
        </div>

        <p className="text-xs leading-relaxed text-amber-100/70">
          Если ссылка попала не тем людям, обновите код — прежняя ссылка сразу перестанет работать.
        </p>

        <div className="flex items-center gap-2">
          <div className="flex flex-1 items-center justify-between rounded-2xl border border-amber-300/20 bg-black/25 px-4 py-2.5">
            <span className="font-mono text-base font-bold tracking-widest text-amber-200">
              {room.code}
            </span>
            <button
              type="button"
              onClick={handleCopyCode}
              className="rounded-xl p-1.5 text-amber-100/70 transition hover:bg-white/10 hover:text-amber-50"
              title="Скопировать ссылку"
            >
              {copiedCode ? (
                <Check className="h-4 w-4 text-emerald-400" />
              ) : (
                <Copy className="h-4 w-4" />
              )}
            </button>
          </div>

          <button
            type="button"
            disabled={regenerating}
            onClick={handleRegenerateCode}
            className="glass-card flex items-center gap-1.5 rounded-2xl border-amber-300/25 px-3.5 py-2.5 text-xs font-semibold text-amber-200 transition hover:bg-amber-400/15 disabled:opacity-45"
          >
            <RefreshCw className={`h-4 w-4 ${regenerating ? 'animate-spin' : ''}`} />
            {regenerating ? 'Обновляем...' : 'Обновить код'}
          </button>
        </div>
      </div>

      {/* 3. Управление участниками */}
      <div className="glass-card space-y-3 rounded-3xl p-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2 text-xs font-semibold tracking-wider text-amber-200 uppercase">
            <Users className="h-4 w-4 text-amber-300" />
            Управление участниками ({participants.length})
          </div>
        </div>

        <div className="space-y-2.5">
          {participants.map((p) => {
            const isEditing = editingUserId === p.user.id;
            const isBusy = busyUserId === p.user.id;

            return (
              <div
                key={p.user.id}
                className="rounded-2xl border border-white/10 bg-black/20 p-3 transition"
              >
                <div className="flex items-center gap-3">
                  <Avatar user={p.user} size="sm" />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5">
                      <span className="truncate text-sm font-semibold text-amber-50">
                        {p.user.displayName}
                      </span>
                      {p.isOwner && (
                        <Crown
                          className="h-3.5 w-3.5 shrink-0 text-amber-400"
                          aria-label="Организатор"
                        />
                      )}
                    </div>

                    <div className="mt-1 flex flex-wrap items-center gap-1.5 text-[11px]">
                      {room.status === 'drawn' && (
                        <span
                          className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 font-medium ${
                            p.revealed
                              ? 'bg-emerald-400/15 text-emerald-300'
                              : 'bg-amber-400/15 text-amber-200/80'
                          }`}
                        >
                          <Gift className="h-3 w-3" />
                          {p.revealed ? 'Открыл подарок' : 'Не открыл'}
                        </span>
                      )}
                      <span className="text-amber-100/55">
                        {p.hasWishlist ? '✨ Вишлист заполнен' : 'Вишлист пуст'}
                      </span>
                    </div>
                  </div>
                </div>

                {/* Action buttons */}
                <div className="mt-2.5 flex flex-wrap gap-1.5">
                  <button
                    type="button"
                    onClick={() => openWishlistEditor(p)}
                    className={`flex items-center gap-1 rounded-xl px-2.5 py-1.5 text-xs font-medium transition ${
                      isEditing
                        ? 'bg-amber-400/20 text-amber-200'
                        : 'bg-white/8 text-amber-100/85 hover:bg-white/14'
                    }`}
                  >
                    <Heart className="h-3.5 w-3.5" />
                    Вишлист
                    {isEditing ? (
                      <ChevronUp className="h-3.5 w-3.5" />
                    ) : (
                      <ChevronDown className="h-3.5 w-3.5" />
                    )}
                  </button>

                  {!p.isOwner && (
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => handleTransferOwner(p)}
                      className="flex items-center gap-1 rounded-xl bg-amber-400/12 px-2.5 py-1.5 text-xs font-medium text-amber-200 transition hover:bg-amber-400/20 disabled:opacity-45"
                    >
                      <Crown className="h-3.5 w-3.5" />
                      Сделать организатором
                    </button>
                  )}

                  {!p.isOwner && room.status === 'lobby' && (
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => handleRemoveParticipant(p)}
                      className="flex items-center gap-1 rounded-xl bg-rose-500/12 px-2.5 py-1.5 text-xs font-medium text-rose-300 transition hover:bg-rose-500/20 disabled:opacity-45"
                    >
                      <UserMinus className="h-3.5 w-3.5" />
                      Удалить из комнаты
                    </button>
                  )}
                </div>

                {/* Expandable inline wishlist editor */}
                {isEditing && (
                  <div className="mt-3 space-y-3 border-t border-white/10 pt-3">
                    <div>
                      <label className="text-xs font-semibold text-amber-200">
                        🎁 Что хочет получить
                      </label>
                      <textarea
                        value={editWant}
                        onChange={(e) => setEditWant(e.target.value)}
                        rows={3}
                        maxLength={1500}
                        placeholder="Идеи для подарка..."
                        className="mt-1 w-full rounded-xl border border-white/10 bg-black/30 px-3 py-2 text-xs text-amber-50 placeholder-amber-100/35 focus:border-amber-400/60 focus:outline-none"
                      />
                    </div>

                    <div>
                      <label className="text-xs font-semibold text-rose-300">
                        🚫 Чего не дарить
                      </label>
                      <textarea
                        value={editAvoid}
                        onChange={(e) => setEditAvoid(e.target.value)}
                        rows={2}
                        maxLength={800}
                        placeholder="Аллергии, ограничения..."
                        className="mt-1 w-full rounded-xl border border-white/10 bg-black/30 px-3 py-2 text-xs text-amber-50 placeholder-amber-100/35 focus:border-amber-400/60 focus:outline-none"
                      />
                    </div>

                    <div>
                      <label className="flex items-center gap-1.5 text-xs font-semibold text-amber-200">
                        <Link2 className="h-3.5 w-3.5" />
                        Ссылки ({editLinks.length}/10)
                      </label>

                      {editLinks.length > 0 && (
                        <div className="mt-1.5 space-y-1.5">
                          {editLinks.map((item, idx) => (
                            <div
                              key={`${item.url}-${idx}`}
                              className="flex items-center gap-2 rounded-xl border border-white/10 bg-white/5 px-2.5 py-1.5 text-xs"
                            >
                              <div className="min-w-0 flex-1">
                                <div className="truncate font-medium text-amber-50">
                                  {item.title}
                                </div>
                                <div className="truncate text-[11px] text-amber-100/50">
                                  {item.url}
                                </div>
                              </div>
                              <button
                                type="button"
                                onClick={() =>
                                  setEditLinks((prev) => prev.filter((_, i) => i !== idx))
                                }
                                className="rounded-lg p-1 text-rose-300 hover:bg-rose-500/15"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            </div>
                          ))}
                        </div>
                      )}

                      {editLinks.length < 10 && (
                        <div className="mt-2 space-y-1.5 rounded-xl border border-white/10 bg-black/25 p-2.5">
                          <input
                            type="text"
                            value={newLinkTitle}
                            onChange={(e) => setNewLinkTitle(e.target.value)}
                            placeholder="Название подарка"
                            className="w-full rounded-lg border border-white/10 bg-white/5 px-2.5 py-1.5 text-xs text-amber-50 placeholder-amber-100/35 focus:border-amber-400/50 focus:outline-none"
                          />
                          <div className="flex gap-1.5">
                            <input
                              type="url"
                              value={newLinkUrl}
                              onChange={(e) => setNewLinkUrl(e.target.value)}
                              placeholder="https://..."
                              className="flex-1 rounded-lg border border-white/10 bg-white/5 px-2.5 py-1.5 text-xs text-amber-50 placeholder-amber-100/35 focus:border-amber-400/50 focus:outline-none"
                            />
                            <button
                              type="button"
                              onClick={handleAddLink}
                              className="flex items-center gap-1 rounded-lg bg-white/12 px-2.5 py-1.5 text-xs font-semibold text-amber-100 hover:bg-white/20"
                            >
                              <Plus className="h-3.5 w-3.5" />
                              Добавить
                            </button>
                          </div>
                        </div>
                      )}
                    </div>

                    <div className="flex gap-2">
                      <button
                        type="button"
                        disabled={savingWishlist}
                        onClick={() =>
                          handleSaveParticipantWishlist(p.user.id, p.user.displayName)
                        }
                        className="btn-gold flex flex-1 items-center justify-center gap-1.5 rounded-xl px-3 py-2 text-xs disabled:opacity-45"
                      >
                        <Save className="h-3.5 w-3.5" />
                        {savingWishlist ? 'Сохраняем...' : 'Сохранить вишлист'}
                      </button>
                      <button
                        type="button"
                        onClick={() => setEditingUserId(null)}
                        className="rounded-xl bg-white/8 px-3 py-2 text-xs font-medium text-amber-100/75 hover:bg-white/14"
                      >
                        Отмена
                      </button>
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>

      {/* 4. Управление жеребьёвкой (только в статусе drawn) */}
      {room.status === 'drawn' && (
        <div className="glass-card-warm space-y-3 rounded-3xl p-4">
          <div className="flex items-center gap-2 text-xs font-semibold tracking-wider text-amber-200 uppercase">
            <RotateCcw className="h-4 w-4 text-amber-300" />
            Управление жеребьёвкой
          </div>
          <p className="text-xs leading-relaxed text-amber-100/80">
            Если кто-то опоздал и хочет присоединиться или нужно поменять исключения — можно
            сбросить жеребьёвку. Текущие пары и анонимные чаты будут очищены, а комната вернётся в
            лобби.
          </p>
          <button
            type="button"
            disabled={resettingDraw}
            onClick={handleResetDraw}
            className="flex w-full items-center justify-center gap-2 rounded-2xl border border-amber-300/35 bg-amber-400/15 px-4 py-3 text-xs font-semibold text-amber-200 transition hover:bg-amber-400/25 disabled:opacity-45"
          >
            <RotateCcw className="h-4 w-4" />
            {resettingDraw ? 'Сбрасываем...' : 'Сбросить жеребьёвку'}
          </button>
        </div>
      )}

      {/* 5. Опасная зона */}
      <div className="rounded-3xl border border-rose-400/25 bg-rose-500/8 p-4 backdrop-blur-md">
        <div className="flex items-center gap-2 text-xs font-semibold tracking-wider text-rose-300 uppercase">
          <AlertTriangle className="h-4 w-4" />
          Опасная зона
        </div>
        <p className="mt-2 text-xs leading-relaxed text-rose-100/75">
          Удаление комнаты необратимо: исчезнут все участники, вишлисты, исключения, пары и
          анонимные сообщения.
        </p>
        <button
          type="button"
          disabled={deletingRoom}
          onClick={handleDeleteRoom}
          className="mt-3 flex w-full items-center justify-center gap-2 rounded-2xl border border-rose-400/35 bg-rose-500/20 px-4 py-3 text-xs font-semibold text-rose-200 transition hover:bg-rose-500/30 disabled:opacity-45"
        >
          <Trash2 className="h-4 w-4" />
          {deletingRoom ? 'Удаляем комнату...' : 'Удалить комнату'}
        </button>
      </div>
    </div>
  );
}
