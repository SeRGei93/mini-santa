import { useCallback, useEffect, useState, type FormEvent, type ReactNode } from 'react';
import {
  ArrowLeft,
  Check,
  Copy,
  Crown,
  ExternalLink,
  Gift,
  Heart,
  Home,
  Link2,
  Lock,
  LogOut,
  MessageCircle,
  Plus,
  Settings,
  Share2,
  ShieldBan,
  Sparkles,
  Trash2,
  UserPlus,
  Users,
} from 'lucide-react';
import { api } from '../api';
import type { RoomDetailResponse, WishlistLink } from '../types';
import { Avatar } from './Avatar';
import { BynIcon, shouldAppendBynSymbol } from './BynIcon';
import { GiftRevealCard } from './GiftRevealCard';
import { AnonymousChat } from './AnonymousChat';
import { DatePollCard } from './DatePollCard';
import { RoomChat } from './RoomChat';
import { NotifyBanner } from './NotifyBanner';
import { RoomAdminPanel } from './RoomAdminPanel';
import { haptic, shareInTelegram } from '../telegram';

type RoomTab = 'gift' | 'main' | 'wishlist' | 'exclusions' | 'chat' | 'admin';

export function RoomView({
  roomId,
  devMode,
  currentUserId,
  botUsername,
  botStarted,
  onBack,
  onToast,
}: {
  roomId: string;
  devMode: boolean;
  currentUserId: number;
  botUsername: string;
  botStarted: boolean;
  onBack: () => void;
  onToast: (msg: string) => void;
}) {
  const [data, setData] = useState<RoomDetailResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [tab, setTab] = useState<RoomTab>('main');
  const [chatChannel, setChatChannel] = useState<'as-santa' | 'with-santa'>('as-santa');

  // Wishlist form state
  const [want, setWant] = useState('');
  const [avoid, setAvoid] = useState('');
  const [links, setLinks] = useState<WishlistLink[]>([]);
  const [newLinkTitle, setNewLinkTitle] = useState('');
  const [newLinkUrl, setNewLinkUrl] = useState('');
  const [savingWishlist, setSavingWishlist] = useState(false);

  // Exclusion form state
  const [giverId, setGiverId] = useState<number>(0);
  const [receiverId, setReceiverId] = useState<number>(0);
  const [mutual, setMutual] = useState(true);

  const [drawing, setDrawing] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const [copied, setCopied] = useState(false);

  const loadRoom = useCallback(
    async (setDefaultTab = false) => {
      try {
        const res = await api.getRoom(roomId);
        setData(res);
        setWant(res.myWishlist.want);
        setAvoid(res.myWishlist.avoid);
        setLinks(res.myWishlist.links);
        if (setDefaultTab) {
          setNewLinkTitle('');
          setNewLinkUrl('');
          setTab(res.room.status === 'drawn' ? 'gift' : 'main');
        }
      } catch (err) {
        onToast(err instanceof Error ? err.message : 'Не удалось загрузить комнату');
      } finally {
        setLoading(false);
      }
    },
    [roomId, onToast]
  );

  useEffect(() => {
    setLoading(true);
    void loadRoom(true);
  }, [loadRoom, currentUserId]);

  const handleCopyInvite = async () => {
    if (!data) return;
    haptic('light');
    try {
      await navigator.clipboard.writeText(data.room.inviteUrl);
      setCopied(true);
      onToast('Ссылка-приглашение скопирована!');
      setTimeout(() => setCopied(false), 2000);
    } catch {
      onToast(`Код комнаты: ${data.room.code}`);
    }
  };

  const handleShareInvite = () => {
    if (!data) return;
    haptic('light');
    const shared = shareInTelegram(
      data.room.inviteUrl,
      `🎄 Присоединяйся к Тайному Санте «${data.room.title}»!`
    );
    if (!shared) {
      void handleCopyInvite();
    }
  };

  const handleSaveWishlist = async (e: FormEvent) => {
    e.preventDefault();
    if (!data || !data.canEditWishlist) return;

    const draftTitle = newLinkTitle.trim();
    const draftUrl = newLinkUrl.trim();
    let linksToSave = links;

    if (draftTitle && draftUrl) {
      if (!/^https?:\/\//i.test(draftUrl)) {
        onToast('Ссылка должна начинаться с https:// или http://');
        return;
      }
      if (links.length >= 10) {
        onToast('Можно добавить максимум 10 ссылок');
        return;
      }
      linksToSave = [...links, { title: draftTitle, url: draftUrl }];
    } else if (draftTitle || draftUrl) {
      onToast('Заполни название и ссылку или очисти поля ссылки');
      return;
    }

    const isPostDrawFirstFill = data.room.status === 'drawn' && data.canEditWishlist;
    if (
      isPostDrawFirstFill &&
      want.trim().length === 0 &&
      avoid.trim().length === 0 &&
      linksToSave.length === 0
    ) {
      onToast('Заполни хотя бы одно поле вишлиста или добавь ссылку');
      return;
    }

    setSavingWishlist(true);
    haptic('light');
    try {
      await api.saveWishlist(roomId, { want, avoid, links: linksToSave });
      setNewLinkTitle('');
      setNewLinkUrl('');
      haptic('success');
      onToast(
        isPostDrawFirstFill
          ? 'Вишлист сохранён 🎁 Тайный Санта получит уведомление'
          : 'Вишлист сохранён 🎁'
      );
      await loadRoom(false);
    } catch (err) {
      haptic('error');
      onToast(err instanceof Error ? err.message : 'Ошибка сохранения');
    } finally {
      setSavingWishlist(false);
    }
  };

  const handleAddLink = () => {
    const title = newLinkTitle.trim();
    const url = newLinkUrl.trim();
    if (!title || !url) return;
    if (!/^https?:\/\//i.test(url)) {
      onToast('Ссылка должна начинаться с https:// или http://');
      return;
    }
    setLinks((prev) => [...prev, { title, url }]);
    setNewLinkTitle('');
    setNewLinkUrl('');
  };

  const handleAddExclusion = async (e: FormEvent) => {
    e.preventDefault();
    if (!giverId || !receiverId || giverId === receiverId) {
      onToast('Выбери двух разных участников');
      return;
    }
    try {
      await api.addExclusion(roomId, giverId, receiverId, mutual);
      haptic('success');
      onToast('Правило исключения добавлено');
      setGiverId(0);
      setReceiverId(0);
      await loadRoom(false);
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Ошибка добавления правила');
    }
  };

  const handleDeleteExclusion = async (id: number) => {
    try {
      await api.deleteExclusion(roomId, id);
      haptic('light');
      await loadRoom(false);
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Ошибка удаления');
    }
  };

  const handleRunDraw = async () => {
    if (!data) return;
    if (
      !window.confirm(
        `Провести жеребьёвку для ${data.participants.length} участников? После этого состав комнаты изменить нельзя.`
      )
    ) {
      return;
    }
    setDrawing(true);
    haptic('heavy');
    try {
      await api.runDraw(roomId);
      haptic('success');
      onToast('✨ Жеребьёвка проведена! Распаковывай подарок');
      await loadRoom(true);
    } catch (err) {
      haptic('error');
      onToast(err instanceof Error ? err.message : 'Не удалось провести жеребьёвку');
    } finally {
      setDrawing(false);
    }
  };

  const handleSeedDemo = async () => {
    try {
      await api.seedDemoParticipants(roomId);
      onToast('Добавлены демо-участники с вишлистами');
      await loadRoom(false);
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Ошибка');
    }
  };

  const handleRemoveParticipant = async (userId: number) => {
    try {
      await api.removeParticipant(roomId, userId);
      haptic('light');
      await loadRoom(false);
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Ошибка удаления участника');
    }
  };

  const handleLeaveRoom = async () => {
    if (!data || leaving) return;
    if (!window.confirm(`Выйти из комнаты «${data.room.title}»?`)) {
      return;
    }
    setLeaving(true);
    haptic('light');
    try {
      await api.removeParticipant(data.room.id, currentUserId);
      haptic('success');
      onToast('Вы вышли из комнаты');
      onBack();
    } catch (err) {
      haptic('error');
      onToast(err instanceof Error ? err.message : 'Не удалось выйти из комнаты');
    } finally {
      setLeaving(false);
    }
  };

  if (loading || !data) {
    return (
      <div className="py-20 text-center text-sm text-amber-100/60">Загружаем комнату...</div>
    );
  }

  const { room, participants, exclusions, recipient, datePoll, canEditWishlist, myWishlist } = data;
  const userNameById = new Map(participants.map((p) => [p.user.id, p.user.displayName]));
  const isPostDrawFirstFill = room.status === 'drawn' && canEditWishlist;
  const hasDraftWishlistContent =
    want.trim().length > 0 ||
    avoid.trim().length > 0 ||
    links.length > 0 ||
    (newLinkTitle.trim().length > 0 && newLinkUrl.trim().length > 0);

  const tabs: Array<{ id: RoomTab; label: string; icon: ReactNode }> = [];
  if (room.status === 'drawn') {
    tabs.push({ id: 'gift', label: 'Подопечный', icon: <Gift className="h-4 w-4" /> });
    tabs.push({ id: 'chat', label: 'Анонимный чат', icon: <MessageCircle className="h-4 w-4" /> });
  }
  tabs.push({
    id: 'main',
    label: 'Главная',
    icon: <Home className="h-4 w-4" />,
  });
  tabs.push({ id: 'wishlist', label: 'Вишлист', icon: <Heart className="h-4 w-4" /> });
  if (room.isOwner && room.status === 'lobby') {
    tabs.push({ id: 'exclusions', label: 'Исключения', icon: <ShieldBan className="h-4 w-4" /> });
  }
  if (room.isOwner) {
    tabs.push({ id: 'admin', label: 'Админка', icon: <Settings className="h-4 w-4" /> });
  }

  return (
    <div className="space-y-4 pb-8">
      <div className="flex items-center gap-3">
        <button
          type="button"
          onClick={onBack}
          className="glass-card flex h-10 w-10 items-center justify-center rounded-2xl text-amber-100 transition hover:bg-white/10"
          aria-label="Назад"
        >
          <ArrowLeft className="h-5 w-5" />
        </button>
        <div className="min-w-0 flex-1">
          <h1 className="truncate text-lg font-bold text-amber-50">{room.title}</h1>
          <div className="flex items-center gap-2 text-xs text-amber-200/70">
            <span>Код: {room.code}</span>
            <span>•</span>
            <span>
              {room.status === 'drawn' ? '✨ Жеребьёвка прошла' : '🎄 Сбор участников'}
            </span>
          </div>
        </div>
      </div>

      {/* Room Meta + Invite */}
      <NotifyBanner botUsername={botUsername} botStarted={botStarted} roomCode={room.code} />

      {room.status === 'lobby' && (
        <div className="glass-card rounded-3xl p-4">
          {room.description && (
            <p className="mb-3 text-sm leading-relaxed text-amber-50/85">{room.description}</p>
          )}
          <div className="flex flex-wrap gap-2 text-xs">
            {room.budget && (
              <span className="inline-flex items-center gap-1 rounded-full bg-amber-400/15 px-3 py-1 text-amber-200">
                <span>💰 Бюджет: {room.budget}</span>
                {shouldAppendBynSymbol(room.budget) && <BynIcon />}
              </span>
            )}
            {room.exchangeDate && (
              <span className="rounded-full bg-emerald-400/15 px-3 py-1 text-emerald-200">
                📅 Обмен: {room.exchangeDate}
              </span>
            )}
          </div>

          <div className="mt-3 flex gap-2">
            <button
              type="button"
              onClick={handleShareInvite}
              className="btn-gold flex flex-1 items-center justify-center gap-2 rounded-2xl px-4 py-2.5 text-xs"
            >
              <Share2 className="h-4 w-4" />
              Пригласить друзей
            </button>
            <button
              type="button"
              onClick={handleCopyInvite}
              className="glass-card flex items-center justify-center gap-1.5 rounded-2xl px-3.5 py-2.5 text-xs font-medium text-amber-100 hover:bg-white/10"
            >
              {copied ? <Check className="h-4 w-4 text-emerald-400" /> : <Copy className="h-4 w-4" />}
              {room.code}
            </button>
          </div>
        </div>
      )}

      {/* Tabs */}
      <div className="flex gap-1.5 overflow-x-auto pb-1">
        {tabs.map((t) => {
          const active = tab === t.id;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => {
                haptic('select');
                setTab(t.id);
              }}
              className={`flex shrink-0 items-center gap-1.5 rounded-2xl px-3.5 py-2 text-xs font-semibold transition ${
                active
                  ? 'bg-amber-400 text-slate-950 shadow'
                  : 'glass-card text-amber-100/80 hover:bg-white/10'
              }`}
            >
              {t.icon}
              {t.label}
            </button>
          );
        })}
      </div>

      {/* Tab: Gift / Recipient */}
      {tab === 'gift' && room.status === 'drawn' && recipient && (
        <GiftRevealCard
          recipient={recipient}
          revealed={data.revealed}
          budget={room.budget}
          exchangeDate={room.exchangeDate}
          onReveal={async () => {
            await api.markRevealed(room.id);
            await loadRoom(false);
          }}
          onOpenChat={() => {
            setChatChannel('as-santa');
            setTab('chat');
          }}
        />
      )}

      {/* Tab: Anonymous Chat */}
      {tab === 'chat' && room.status === 'drawn' && recipient && (
        <AnonymousChat
          roomId={room.id}
          recipientName={recipient.user.displayName}
          initialChannel={chatChannel}
          onToast={onToast}
        />
      )}

      {/* Tab: Main (1. Date Poll -> 2. Room Chat -> 3. Participants) */}
      {tab === 'main' && (
        <div className="space-y-4">
          {/* 1. Голосование за дату проведения */}
          <DatePollCard
            roomId={room.id}
            isOwner={room.isOwner}
            exchangeDate={room.exchangeDate}
            datePoll={datePoll}
            onRefresh={() => loadRoom(false)}
            onToast={onToast}
          />

          {/* 2. Общий чат комнаты */}
          <RoomChat
            roomId={room.id}
            ownerId={room.ownerId}
            isOwner={room.isOwner}
            onToast={onToast}
            heightClass="h-[340px]"
          />

          {/* 3. Список участников */}
          <div className="space-y-3">
            <div className="flex items-center justify-between px-1">
              <h2 className="flex items-center gap-1.5 text-xs font-semibold tracking-wider text-amber-200/85 uppercase">
                <Users className="h-3.5 w-3.5 text-amber-300" />
                Участники
              </h2>
              <span className="text-xs text-amber-100/55">{participants.length}</span>
            </div>

            <div className="glass-card divide-y divide-white/8 rounded-3xl">
              {participants.map((p) => (
                <div key={p.user.id} className="flex items-center gap-3 px-4 py-3">
                  <Avatar user={p.user} />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5">
                      <span className="truncate text-sm font-semibold text-amber-50">
                        {p.user.displayName}
                      </span>
                      {p.isOwner && <Crown className="h-3.5 w-3.5 shrink-0 text-amber-400" />}
                    </div>
                    <div className="text-xs text-amber-100/55">
                      {p.hasWishlist ? '✨ Вишлист заполнен' : 'Вишлист пока пуст'}
                    </div>
                  </div>
                  {room.isOwner && room.status === 'lobby' && !p.isOwner && (
                    <button
                      type="button"
                      onClick={() => handleRemoveParticipant(p.user.id)}
                      className="rounded-xl p-2 text-rose-300/70 transition hover:bg-rose-500/15 hover:text-rose-300"
                      title="Убрать участника"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  )}
                </div>
              ))}
            </div>

            {devMode && room.status === 'lobby' && participants.length < 4 && (
              <button
                type="button"
                onClick={handleSeedDemo}
                className="glass-card flex w-full items-center justify-center gap-2 rounded-2xl border-dashed border-amber-400/35 px-4 py-3 text-xs font-medium text-amber-200 hover:bg-amber-400/10"
              >
                <UserPlus className="h-4 w-4" />
                [Dev] Добавить демо-участников (Борис, Вера, Глеб)
              </button>
            )}

            {room.isOwner && room.status === 'lobby' && (
              <div className="glass-card-warm rounded-3xl p-4">
                <div className="text-xs text-amber-100/80">
                  {participants.length < 3
                    ? `Нужно минимум 3 участника для жеребьёвки (сейчас ${participants.length}).`
                    : `Всё готово! Участников: ${participants.length}, исключений: ${exclusions.length}.`}
                </div>
                <button
                  type="button"
                  disabled={participants.length < 3 || drawing}
                  onClick={handleRunDraw}
                  className="btn-gold mt-3 flex w-full items-center justify-center gap-2 rounded-2xl px-4 py-3.5 text-sm disabled:opacity-45"
                >
                  <Sparkles className="h-4 w-4" />
                  {drawing ? 'Проводим жеребьёвку...' : 'Провести жеребьёвку'}
                </button>
              </div>
            )}

            {!room.isOwner && room.status === 'lobby' && (
              <button
                type="button"
                disabled={leaving}
                onClick={handleLeaveRoom}
                className="glass-card flex w-full items-center justify-center gap-2 rounded-2xl border border-rose-400/25 bg-rose-500/10 px-4 py-3 text-xs font-semibold text-rose-200 transition hover:bg-rose-500/20 disabled:opacity-50"
              >
                <LogOut className="h-4 w-4" />
                {leaving ? 'Выходим...' : 'Покинуть комнату'}
              </button>
            )}

            {!room.isOwner && room.status === 'drawn' && (
              <p className="px-2 text-center text-xs text-amber-100/45">
                После жеребьёвки выйти из комнаты нельзя — обратись к организатору
              </p>
            )}
          </div>
        </div>
      )}

      {/* Tab: My Wishlist */}
      {tab === 'wishlist' &&
        (canEditWishlist ? (
          <form onSubmit={handleSaveWishlist} className="glass-card space-y-4 rounded-3xl p-5">
            {isPostDrawFirstFill && (
              <div className="rounded-2xl border border-amber-300/25 bg-amber-400/10 px-3.5 py-2.5 text-xs leading-relaxed text-amber-100/90">
                Вишлист можно заполнить один раз после жеребьёвки — после сохранения редактировать
                его уже не получится, а твой Тайный Санта получит уведомление.
              </div>
            )}

            <div>
              <label className="text-xs font-semibold text-amber-200">
                🎁 Что мне хочется получить
              </label>
              <textarea
                value={want}
                onChange={(e) => setWant(e.target.value)}
                rows={4}
                maxLength={1500}
                placeholder="Например: хороший зерновой кофе, книга по истории, тёплый плед, набор специй для глинтвейна..."
                className="mt-1.5 w-full rounded-2xl border border-white/10 bg-black/25 px-3.5 py-2.5 text-sm text-amber-50 placeholder-amber-100/35 focus:border-amber-400/60 focus:outline-none"
              />
            </div>

            <div>
              <label className="text-xs font-semibold text-rose-300">
                🚫 Чего точно не дарить
              </label>
              <textarea
                value={avoid}
                onChange={(e) => setAvoid(e.target.value)}
                rows={2}
                maxLength={800}
                placeholder="Аллергии, нелюбимые запахи, сувениры..."
                className="mt-1.5 w-full rounded-2xl border border-white/10 bg-black/25 px-3.5 py-2.5 text-sm text-amber-50 placeholder-amber-100/35 focus:border-amber-400/60 focus:outline-none"
              />
            </div>

            <div>
              <label className="flex items-center gap-1.5 text-xs font-semibold text-amber-200">
                <Link2 className="h-3.5 w-3.5" />
                Ссылки на конкретные подарки (до 10)
              </label>

              {links.length > 0 && (
                <div className="mt-2 space-y-2">
                  {links.map((item, idx) => (
                    <div
                      key={`${item.url}-${idx}`}
                      className="flex items-center gap-2 rounded-xl border border-white/10 bg-white/5 px-3 py-2 text-xs"
                    >
                      <div className="min-w-0 flex-1">
                        <div className="truncate font-medium text-amber-50">{item.title}</div>
                        <div className="truncate text-amber-100/50">{item.url}</div>
                      </div>
                      <button
                        type="button"
                        onClick={() => setLinks((prev) => prev.filter((_, i) => i !== idx))}
                        className="rounded-lg p-1.5 text-rose-300 hover:bg-rose-500/15"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  ))}
                </div>
              )}

              {links.length < 10 && (
                <div className="mt-2 space-y-2 rounded-2xl border border-white/10 bg-black/20 p-3">
                  <input
                    type="text"
                    value={newLinkTitle}
                    onChange={(e) => setNewLinkTitle(e.target.value)}
                    placeholder="Название (например, Кружка на 21vek.by)"
                    className="w-full rounded-xl border border-white/10 bg-white/5 px-3 py-2 text-xs text-amber-50 placeholder-amber-100/35 focus:border-amber-400/50 focus:outline-none"
                  />
                  <div className="flex gap-2">
                    <input
                      type="url"
                      value={newLinkUrl}
                      onChange={(e) => setNewLinkUrl(e.target.value)}
                      placeholder="https://..."
                      className="flex-1 rounded-xl border border-white/10 bg-white/5 px-3 py-2 text-xs text-amber-50 placeholder-amber-100/35 focus:border-amber-400/50 focus:outline-none"
                    />
                    <button
                      type="button"
                      onClick={handleAddLink}
                      className="flex items-center gap-1 rounded-xl bg-white/12 px-3 py-2 text-xs font-semibold text-amber-100 hover:bg-white/20"
                    >
                      <Plus className="h-3.5 w-3.5" />
                      Добавить
                    </button>
                  </div>
                </div>
              )}
            </div>

            <button
              type="submit"
              disabled={savingWishlist || (isPostDrawFirstFill && !hasDraftWishlistContent)}
              className="btn-gold w-full rounded-2xl px-4 py-3 text-sm disabled:opacity-50"
            >
              {savingWishlist ? 'Сохраняем...' : 'Сохранить вишлист'}
            </button>
          </form>
        ) : (
          <div className="glass-card space-y-4 rounded-3xl p-5">
            <div className="flex items-start gap-2.5 rounded-2xl border border-white/10 bg-white/5 px-3.5 py-3 text-xs leading-relaxed text-amber-100/80">
              <Lock className="mt-0.5 h-4 w-4 shrink-0 text-amber-300" />
              <span>
                После жеребьёвки заполненный вишлист нельзя редактировать. Если нужно что-то
                уточнить, напиши своему Санте в анонимном чате.
              </span>
            </div>

            {myWishlist.want && (
              <div>
                <div className="text-xs font-semibold text-amber-200">
                  🎁 Что мне хочется получить
                </div>
                <p className="mt-1.5 whitespace-pre-wrap text-sm leading-relaxed text-amber-50/90">
                  {myWishlist.want}
                </p>
              </div>
            )}

            {myWishlist.avoid && (
              <div>
                <div className="text-xs font-semibold text-rose-300">🚫 Чего точно не дарить</div>
                <p className="mt-1.5 whitespace-pre-wrap text-sm leading-relaxed text-amber-50/80">
                  {myWishlist.avoid}
                </p>
              </div>
            )}

            {myWishlist.links.length > 0 && (
              <div>
                <div className="flex items-center gap-1.5 text-xs font-semibold text-amber-200">
                  <Link2 className="h-3.5 w-3.5" />
                  Ссылки на конкретные подарки
                </div>
                <div className="mt-2 space-y-2">
                  {myWishlist.links.map((link, idx) => (
                    <a
                      key={`${link.url}-${idx}`}
                      href={link.url}
                      target="_blank"
                      rel="noreferrer"
                      className="flex items-center justify-between gap-2 rounded-xl border border-white/10 bg-white/5 px-3 py-2.5 text-sm text-amber-100 transition hover:bg-white/10"
                    >
                      <span className="truncate">{link.title}</span>
                      <ExternalLink className="h-4 w-4 shrink-0 text-amber-300" />
                    </a>
                  ))}
                </div>
              </div>
            )}
          </div>
        ))}

      {/* Tab: Exclusions (Owner only, before draw) */}
      {tab === 'exclusions' && room.isOwner && room.status === 'lobby' && (
        <div className="space-y-4">
          <form onSubmit={handleAddExclusion} className="glass-card space-y-3 rounded-3xl p-4">
            <div className="text-xs leading-relaxed text-amber-100/75">
              Укажи, кто кому <strong>не должен</strong> дарить подарок (например, пары или
              супруги).
            </div>

            <div className="grid grid-cols-2 gap-2">
              <select
                value={giverId}
                onChange={(e) => setGiverId(Number(e.target.value))}
                className="rounded-xl border border-white/15 bg-[#0c1f29] px-3 py-2.5 text-xs text-amber-50 focus:border-amber-400/60 focus:outline-none"
              >
                <option value={0}>Кто не дарит...</option>
                {participants.map((p) => (
                  <option key={p.user.id} value={p.user.id}>
                    {p.user.displayName}
                  </option>
                ))}
              </select>

              <select
                value={receiverId}
                onChange={(e) => setReceiverId(Number(e.target.value))}
                className="rounded-xl border border-white/15 bg-[#0c1f29] px-3 py-2.5 text-xs text-amber-50 focus:border-amber-400/60 focus:outline-none"
              >
                <option value={0}>Кому...</option>
                {participants.map((p) => (
                  <option key={p.user.id} value={p.user.id}>
                    {p.user.displayName}
                  </option>
                ))}
              </select>
            </div>

            <label className="flex cursor-pointer items-center gap-2 text-xs text-amber-100/85">
              <input
                type="checkbox"
                checked={mutual}
                onChange={(e) => setMutual(e.target.checked)}
                className="h-4 w-4 rounded accent-amber-400"
              />
              Взаимное исключение (в обе стороны)
            </label>

            <button
              type="submit"
              className="btn-gold w-full rounded-2xl px-4 py-2.5 text-xs"
            >
              Добавить правило
            </button>
          </form>

          <div className="glass-card rounded-3xl p-4">
            <h3 className="text-xs font-semibold text-amber-200 uppercase">
              Активные исключения ({exclusions.length})
            </h3>
            {exclusions.length === 0 ? (
              <p className="mt-2 text-xs text-amber-100/55">
                Пока нет ограничений — каждый может выпасть каждому.
              </p>
            ) : (
              <div className="mt-2.5 space-y-2">
                {exclusions.map((ex) => (
                  <div
                    key={ex.id}
                    className="flex items-center justify-between rounded-xl border border-white/10 bg-white/5 px-3 py-2 text-xs"
                  >
                    <span className="text-amber-50">
                      {userNameById.get(ex.giverId) ?? ex.giverId}{' '}
                      <span className="text-rose-300">✕→</span>{' '}
                      {userNameById.get(ex.receiverId) ?? ex.receiverId}
                    </span>
                    <button
                      type="button"
                      onClick={() => handleDeleteExclusion(ex.id)}
                      className="rounded-lg p-1 text-rose-300 hover:bg-rose-500/15"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
      {/* Tab: Admin (Owner only, lobby & drawn) */}
      {tab === 'admin' && room.isOwner && (
        <RoomAdminPanel
          room={room}
          participants={participants}
          datePoll={datePoll}
          onRefresh={loadRoom}
          onDeleted={onBack}
          onToast={onToast}
        />
      )}
    </div>
  );
}
