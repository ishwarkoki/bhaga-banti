import { cn } from '@/lib/cn';
import { initials } from '@/lib/format';

// Deterministic per-person tint from a small set that sits well on khadi and at night.
const TINTS = [
  'bg-[#f3d3a0] text-[#5a3a05]',
  'bg-[#cfe6df] text-[#0b4a42]',
  'bg-[#f2c7bd] text-[#6e1d10]',
  'bg-[#dcd3ea] text-[#3b2b5c]',
  'bg-[#e4e0c4] text-[#47421a]',
];

function tintFor(seed: string) {
  let hash = 0;
  for (const char of seed) hash = (hash * 31 + char.charCodeAt(0)) | 0;
  return TINTS[Math.abs(hash) % TINTS.length];
}

export function Avatar({
  name,
  image,
  size = 'md',
  className,
}: {
  name: string;
  image?: string | null;
  size?: 'sm' | 'md' | 'lg';
  className?: string;
}) {
  const dims = { sm: 'size-8 text-xs', md: 'size-10 text-sm', lg: 'size-14 text-lg' }[size];
  if (image) {
    return (
      <img
        src={image}
        alt=""
        className={cn('shrink-0 rounded-full object-cover', dims, className)}
        loading="lazy"
      />
    );
  }
  return (
    <span
      aria-hidden="true"
      className={cn(
        'inline-flex shrink-0 items-center justify-center rounded-full font-semibold',
        dims,
        tintFor(name),
        className,
      )}
    >
      {initials(name)}
    </span>
  );
}
