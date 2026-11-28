/**
 * Full-viewport Japanese scenic artwork ("view-japan.jpeg") paired with a
 * theme-aware frosted glass layer for both the homepage and registration flow.
 */
export function ScenicBackdrop() {
  return (
    <div aria-hidden="true" className="pointer-events-none fixed inset-0 z-0 overflow-hidden">
      <img
        src="/view-japan.jpeg"
        alt=""
        className="h-full w-full scale-[1.02] object-cover object-center opacity-100 dark:opacity-80 dark:brightness-[0.72]"
      />
      <div className="absolute inset-0 bg-white/20 backdrop-blur-[5px] dark:bg-[#090814]/45 dark:backdrop-blur-[6px]" />
      <div className="absolute inset-0 bg-gradient-to-b from-white/30 via-transparent to-white/45 dark:from-[#090814]/55 dark:via-transparent dark:to-[#090814]/70" />
    </div>
  );
}
