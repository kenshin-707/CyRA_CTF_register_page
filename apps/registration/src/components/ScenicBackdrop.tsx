import type { ThemeMode } from '../hooks/useTheme';

/**
 * Full-viewport Japanese scenic backdrop tailored for 100% browser zoom across
 * all desktop, tablet, and mobile aspect ratios.
 * Conditionally renders only the active theme artwork so light mode never loads
 * the night asset unnecessarily, while switching immediately on theme changes.
 */
export function ScenicBackdrop({ theme }: { theme: ThemeMode }) {
  const isDark = theme === 'dark';

  return (
    <div
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 z-0 h-[100dvh] w-full overflow-hidden"
    >
      {isDark ? (
        <div
          className="absolute inset-0 h-full w-full bg-cover bg-center bg-no-repeat transition-opacity duration-300"
          style={{
            backgroundImage: "url('/japan_view_night.png')",
          }}
        />
      ) : (
        <div
          className="absolute inset-0 h-full w-full bg-cover bg-center bg-no-repeat transition-opacity duration-300"
          style={{
            backgroundImage: "url('/view-japan.jpeg')",
          }}
        />
      )}

      {/* Balanced translucent scrims for readability over bright blossoms or night lanterns */}
      <div
        className={
          isDark
            ? 'absolute inset-0 bg-[#090814]/42 backdrop-blur-[2px]'
            : 'absolute inset-0 bg-white/18 backdrop-blur-[2px]'
        }
      />
      <div
        className={
          isDark
            ? 'absolute inset-0 bg-gradient-to-b from-[#090814]/55 via-transparent to-[#090814]/70'
            : 'absolute inset-0 bg-gradient-to-b from-white/25 via-transparent to-white/40'
        }
      />
    </div>
  );
}
