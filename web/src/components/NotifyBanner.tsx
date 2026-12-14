import { Bell } from 'lucide-react';
import { haptic, openTelegramUrl } from '../telegram';

export function NotifyBanner({
  botUsername,
  botStarted,
  roomCode,
}: {
  botUsername: string;
  botStarted: boolean;
  roomCode?: string;
}) {
  if (!botUsername || botStarted) return null;

  const startParam = roomCode ? `room_${roomCode}` : 'notify';
  const url = `https://t.me/${botUsername}?start=${encodeURIComponent(startParam)}`;

  const handleEnable = () => {
    haptic('light');
    openTelegramUrl(url);
  };

  return (
    <div className="glass-card relative overflow-hidden rounded-3xl border-[#C95BFF]/35 p-4">
      <div className="pointer-events-none absolute -top-8 -right-8 h-24 w-24 rounded-full bg-[#FFE800]/15 blur-2xl" />
      <div className="flex items-center gap-3">
        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-[#C95BFF]/20 text-[#FFE800] ring-1 ring-[#FFE800]/30">
          <Bell className="h-5 w-5" />
        </div>
        <div className="min-w-0 flex-1">
          <div className="text-xs font-bold text-[#FAF8FF]">Уведомления в Telegram</div>
          <p className="mt-0.5 text-[11px] leading-snug text-[#E4D9F8]/75">
            Пришлём пуш о жеребьёвке и новых сообщениях в анонимном чате
          </p>
        </div>
      </div>
      <button
        type="button"
        onClick={handleEnable}
        className="btn-gold mt-3 flex w-full items-center justify-center gap-1.5 rounded-2xl px-4 py-2.5 text-xs"
      >
        🔔 Включить уведомления
      </button>
    </div>
  );
}
