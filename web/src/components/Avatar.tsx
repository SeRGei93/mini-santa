import type { UserInfo } from '../types';

const PALETTES = [
  'from-[#FFE800] to-[#FFD000]',
  'from-[#C95BFF] to-[#B84DFF]',
  'from-[#FF5CA8] to-[#FF2E93]',
  'from-[#F7E018] to-[#C95BFF]',
  'from-[#E5B8FF] to-[#C95BFF]',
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
        className={`${sizeClass} shrink-0 rounded-full object-cover ring-2 ring-[#C95BFF]/45`}
      />
    );
  }

  const initials = `${user.firstName?.[0] ?? '?'}${user.lastName?.[0] ?? ''}`.toUpperCase();
  const palette = PALETTES[Math.abs(user.id) % PALETTES.length];

  return (
    <div
      className={`${sizeClass} flex shrink-0 items-center justify-center rounded-full bg-gradient-to-br ${palette} font-bold text-[#0A0A0E] shadow-inner ring-2 ring-[#FFE800]/25`}
    >
      {initials}
    </div>
  );
}
