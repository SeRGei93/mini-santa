import { useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { ExternalLink, Gift, Heart, Ban, Sparkles, MessageCircle } from 'lucide-react';
import type { UserInfo, WishlistData } from '../types';
import { Avatar } from './Avatar';
import { BynIcon, shouldAppendBynSymbol } from './BynIcon';
import { haptic } from '../telegram';

export function GiftRevealCard({
  recipient,
  revealed,
  budget,
  exchangeDate,
  onReveal,
  onOpenChat,
}: {
  recipient: { user: UserInfo; wishlist: WishlistData };
  revealed: boolean;
  budget: string;
  exchangeDate: string;
  onReveal: () => Promise<void>;
  onOpenChat: () => void;
}) {
  const [opening, setOpening] = useState(false);

  const handleOpen = async () => {
    if (opening || revealed) return;
    setOpening(true);
    haptic('heavy');
    setTimeout(() => haptic('success'), 220);
    try {
      await onReveal();
    } finally {
      setOpening(false);
    }
  };

  return (
    <AnimatePresence mode="wait">
      {!revealed ? (
        <motion.div
          key="wrapped"
          initial={{ opacity: 0, scale: 0.94 }}
          animate={{ opacity: 1, scale: 1 }}
          exit={{ opacity: 0, scale: 1.08 }}
          transition={{ duration: 0.35 }}
          className="glass-card-warm relative overflow-hidden rounded-3xl p-6 text-center"
        >
          <div className="pointer-events-none absolute -top-12 left-1/2 h-40 w-40 -translate-x-1/2 rounded-full bg-[#C95BFF]/30 blur-2xl" />

          <p className="text-xs font-semibold tracking-widest text-[#FFE800] uppercase">
            Жеребьёвка состоялась
          </p>
          <h2 className="mt-1 text-xl font-bold text-[#FAF8FF]">Твой жребий уже ждёт!</h2>
          <p className="mt-1 text-sm text-[#E4D9F8]/75">
            Нажми на коробку, чтобы узнать, для кого ты станешь Тайным Сантой
          </p>

          <motion.button
            type="button"
            onClick={handleOpen}
            disabled={opening}
            whileHover={{ scale: 1.04 }}
            whileTap={{ scale: 0.92 }}
            animate={
              opening
                ? { rotate: [0, -8, 8, -10, 10, 0], scale: [1, 1.08, 1.12] }
                : { y: [0, -6, 0] }
            }
            transition={
              opening
                ? { duration: 0.45 }
                : { duration: 2.8, repeat: Infinity, ease: 'easeInOut' }
            }
            className="mx-auto my-7 flex h-32 w-32 cursor-pointer items-center justify-center rounded-3xl bg-gradient-to-br from-[#C95BFF] via-[#9333EA] to-[#FF2E93] shadow-[0_16px_45px_-6px_rgba(255,232,0,0.45),0_0_32px_-4px_rgba(201,91,255,0.65)] ring-4 ring-[#FFE800]/75"
          >
            <Gift
              className="h-16 w-16 text-[#FFE800] drop-shadow-[0_2px_10px_rgba(10,10,14,0.45)]"
              strokeWidth={1.8}
            />
          </motion.button>

          <button
            type="button"
            onClick={handleOpen}
            disabled={opening}
            className="btn-gold inline-flex w-full items-center justify-center gap-2 rounded-2xl px-5 py-3.5 text-sm transition"
          >
            <Sparkles className="h-4 w-4" />
            {opening ? 'Распаковываем...' : 'Открыть подарок'}
          </button>
        </motion.div>
      ) : (
        <motion.div
          key="revealed"
          initial={{ opacity: 0, y: 18, scale: 0.96 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          transition={{ type: 'spring', stiffness: 260, damping: 22 }}
          className="space-y-4"
        >
          <div className="glass-card-warm relative overflow-hidden rounded-3xl p-5">
            <div className="pointer-events-none absolute -top-10 -right-10 h-36 w-36 rounded-full bg-[#C95BFF]/25 blur-2xl" />
            <div className="flex items-center gap-2 text-xs font-semibold tracking-wider text-[#FFE800] uppercase">
              <Sparkles className="h-3.5 w-3.5" />
              Ты даришь подарок
            </div>

            <div className="mt-4 flex items-center gap-4">
              <Avatar user={recipient.user} size="lg" />
              <div className="min-w-0">
                <h2 className="truncate text-2xl font-bold text-[#FAF8FF]">
                  {recipient.user.displayName}
                </h2>
                {recipient.user.username && (
                  <p className="text-sm text-[#C95BFF]">@{recipient.user.username}</p>
                )}
              </div>
            </div>

            {(budget || exchangeDate) && (
              <div className="mt-4 flex flex-wrap gap-2 text-xs">
                {budget && (
                  <span className="inline-flex items-center gap-1 rounded-full border border-[#FFE800]/30 bg-[#0A0A0E]/55 px-3 py-1 text-[#FFE800]">
                    <span>💰 Бюджет: {budget}</span>
                    {shouldAppendBynSymbol(budget) && <BynIcon />}
                  </span>
                )}
                {exchangeDate && (
                  <span className="rounded-full border border-[#C95BFF]/30 bg-[#0A0A0E]/55 px-3 py-1 text-[#E5B8FF]">
                    📅 Обмен: {exchangeDate}
                  </span>
                )}
              </div>
            )}

            <button
              type="button"
              onClick={onOpenChat}
              className="btn-gold mt-5 flex w-full items-center justify-center gap-2 rounded-2xl px-4 py-3 text-sm transition"
            >
              <MessageCircle className="h-4 w-4" />
              Написать анонимно как Санта
            </button>
          </div>

          <div className="glass-card rounded-3xl p-5">
            <h3 className="flex items-center gap-2 text-sm font-semibold text-[#FAF8FF]">
              <Heart className="h-4 w-4 text-[#FF2E93]" />
              Вишлист подопечного
            </h3>

            {!recipient.wishlist.want &&
            !recipient.wishlist.avoid &&
            recipient.wishlist.links.length === 0 ? (
              <p className="mt-3 text-sm text-[#E4D9F8]/65">
                Пока вишлист пуст — можешь анонимно спросить у подопечного в чате, о чём он мечтает!
              </p>
            ) : (
              <div className="mt-3 space-y-4">
                {recipient.wishlist.want && (
                  <div>
                    <div className="text-xs font-semibold text-[#FFE800]">Что хочется</div>
                    <p className="mt-1 whitespace-pre-wrap text-sm leading-relaxed text-[#FAF8FF]/90">
                      {recipient.wishlist.want}
                    </p>
                  </div>
                )}

                {recipient.wishlist.avoid && (
                  <div>
                    <div className="flex items-center gap-1.5 text-xs font-semibold text-[#FF5CA8]">
                      <Ban className="h-3.5 w-3.5 text-[#FF2E93]" />
                      Чего точно не дарить
                    </div>
                    <p className="mt-1 whitespace-pre-wrap text-sm leading-relaxed text-[#FAF8FF]/80">
                      {recipient.wishlist.avoid}
                    </p>
                  </div>
                )}

                {recipient.wishlist.links.length > 0 && (
                  <div>
                    <div className="text-xs font-semibold text-[#C95BFF]">Ссылки на идеи</div>
                    <div className="mt-2 space-y-2">
                      {recipient.wishlist.links.map((link, idx) => (
                        <a
                          key={`${link.url}-${idx}`}
                          href={link.url}
                          target="_blank"
                          rel="noreferrer"
                          className="flex items-center justify-between gap-2 rounded-xl border border-[#C95BFF]/25 bg-[#0A0A0E]/45 px-3 py-2.5 text-sm text-[#FAF8FF] transition hover:border-[#FFE800]/45 hover:bg-[#C95BFF]/10"
                        >
                          <span className="truncate">{link.title}</span>
                          <ExternalLink className="h-4 w-4 shrink-0 text-[#FFE800]" />
                        </a>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
