import type { DevUserOption } from '../types';

export function DevUserBar({
  devUsers,
  currentUserId,
  onSwitch,
}: {
  devUsers: DevUserOption[];
  currentUserId: number;
  onSwitch: (userId: number) => void;
}) {
  if (devUsers.length === 0) return null;

  return (
    <div className="sticky top-0 z-40 border-b border-[#C95BFF]/25 bg-[#0A0A0E]/90 px-3 py-2 backdrop-blur-md">
      <div className="mx-auto flex max-w-md items-center gap-2 overflow-x-auto">
        <span className="shrink-0 rounded-md bg-[#C95BFF]/20 px-1.5 py-0.5 text-[10px] font-semibold tracking-wider text-[#C95BFF] uppercase">
          Dev
        </span>
        <div className="flex gap-1.5">
          {devUsers.map((u) => {
            const active = u.id === currentUserId;
            return (
              <button
                key={u.id}
                type="button"
                onClick={() => onSwitch(u.id)}
                className={`shrink-0 rounded-full px-2.5 py-1 text-xs font-medium transition ${
                  active
                    ? 'bg-[#FFE800] font-semibold text-[#0A0A0E] shadow-[0_2px_10px_-2px_rgba(255,232,0,0.5)]'
                    : 'bg-white/8 text-[#E4D9F8]/75 hover:bg-[#C95BFF]/20 hover:text-[#FAF8FF]'
                }`}
              >
                {u.displayName.split(' ')[0]}
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}
