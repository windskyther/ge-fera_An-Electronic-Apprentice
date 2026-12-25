interface GeFeraWordmarkProps {
  size?: 'sm' | 'md' | 'hero';
  className?: string;
}

/**
 * Brand wordmark rendered from the custom botanical calligraphy asset (`logo.png`),
 * tightly cropped with alpha transparency tinted to warm obsidian ink (#1c1917).
 */
export function GeFeraWordmark({
  size = 'md',
  className = '',
}: GeFeraWordmarkProps) {
  const heightClass =
    size === 'hero'
      ? 'h-[76px] sm:h-[92px]'
      : size === 'sm'
        ? 'h-[30px]'
        : 'h-[44px]';

  return (
    <>
      <img
        src="/logo-wordmark.png"
        alt="ge-fēra"
        draggable={false}
        className={`gf-logo-light w-auto select-none object-contain ${heightClass} ${className}`}
      />
      <img
        src="/logo-wordmark-dark.png"
        alt="ge-fēra"
        draggable={false}
        className={`gf-logo-dark w-auto select-none object-contain ${heightClass} ${className}`}
      />
    </>
  );
}

/**
 * Compact square logo mark for narrow left icon rail and favicon surfaces.
 */
export function GeFeraMonogram({
  size = 36,
  className = '',
}: {
  size?: number;
  className?: string;
}) {
  return (
    <span
      style={{ width: size, height: size }}
      className={`inline-flex items-center justify-center overflow-hidden rounded-xl border border-[#dfd7ce] bg-[#faf6f2] p-0.5 shadow-xs select-none ${className}`}
    >
      <img
        src="/logo-wordmark.png"
        alt="ge-fēra"
        draggable={false}
        className="gf-logo-light h-full w-full object-contain"
      />
      <img
        src="/logo-wordmark-dark.png"
        alt="ge-fēra"
        draggable={false}
        className="gf-logo-dark h-full w-full object-contain"
      />
    </span>
  );
}
