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
    <div className="sticky top-0 z-40 border-b border-amber-400/20 bg-[#081722]/90 px-3 py-2 backdrop-blur-md">
      <div className="mx-auto flex max-w-md items-center gap-2 overflow-x-auto">
        <span className="shrink-0 rounded-md bg-amber-400/15 px-1.5 py-0.5 text-[10px] font-semibold tracking-wider text-amber-300 uppercase">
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
                    ? 'bg-amber-400 text-slate-950 shadow'
                    : 'bg-white/8 text-amber-50/75 hover:bg-white/15'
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
