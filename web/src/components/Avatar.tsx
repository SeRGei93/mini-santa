import type { UserInfo } from '../types';

const PALETTES = [
  'from-amber-400/80 to-orange-500/80',
  'from-emerald-400/80 to-teal-600/80',
  'from-rose-400/80 to-red-600/80',
  'from-sky-400/80 to-indigo-500/80',
  'from-yellow-300/80 to-amber-600/80',
];

export function Avatar({
  user,
  size = 'md',
}: {
  user: Pick<UserInfo, 'id' | 'firstName' | 'lastName' | 'photoUrl'>;
  size?: 'sm' | 'md' | 'lg';
}) {
  const sizeClass =
    size === 'sm'
      ? 'h-8 w-8 text-xs'
      : size === 'lg'
        ? 'h-16 w-16 text-xl'
        : 'h-10 w-10 text-sm';

  if (user.photoUrl) {
    return (
      <img
        src={user.photoUrl}
        alt={user.firstName}
        className={`${sizeClass} shrink-0 rounded-full object-cover ring-2 ring-amber-300/30`}
      />
    );
  }

  const initials = `${user.firstName?.[0] ?? '?'}${user.lastName?.[0] ?? ''}`.toUpperCase();
  const palette = PALETTES[Math.abs(user.id) % PALETTES.length];

  return (
    <div
      className={`${sizeClass} flex shrink-0 items-center justify-center rounded-full bg-gradient-to-br ${palette} font-bold text-slate-950 shadow-inner ring-2 ring-white/15`}
    >
      {initials}
    </div>
  );
}
