import { useCallback, useEffect, useRef } from 'react';
import { useLocation } from 'react-router-dom';
import {
  HOME_SECTIONS,
  isHomeSectionId,
  scrollToHomeSection,
  type HomeSectionId,
} from '../lib/navigation';
import type { EventConfig, PublicRegistrationStats } from '../lib/types';
import { AboutSection } from '../sections/AboutSection';
import { HeroSection } from '../sections/HeroSection';
import { LogisticsSection } from '../sections/LogisticsSection';
import { PrizesSection } from '../sections/PrizesSection';
import { TimelineSection } from '../sections/TimelineSection';

export function HomePage({
  config,
  configLoading = false,
  configError = null,
  stats,
  onActiveSectionChange,
}: {
  config: EventConfig;
  configLoading?: boolean;
  configError?: string | null;
  stats: PublicRegistrationStats | null;
  onActiveSectionChange?: (sectionId: HomeSectionId) => void;
}) {
  const location = useLocation();
  const lockObserverUntilRef = useRef<number>(0);

  const selectSectionProgrammatically = useCallback(
    (sectionId: HomeSectionId) => {
      lockObserverUntilRef.current = Date.now() + 700;
      onActiveSectionChange?.(sectionId);
    },
    [onActiveSectionChange]
  );

  // Sync URL hash navigation (direct loads, `/#about`, or Browser Back to `/#Home`)
  useEffect(() => {
    const rawHash = location.hash.replace(/^#/, '');
    const target: HomeSectionId = isHomeSectionId(rawHash) ? rawHash : 'Home';
    lockObserverUntilRef.current = Date.now() + 700;
    onActiveSectionChange?.(target);

    const frameId = window.requestAnimationFrame(() => {
      scrollToHomeSection(target, target === 'Home' ? 'auto' : 'smooth');
    });

    return () => window.cancelAnimationFrame(frameId);
  }, [location.hash, onActiveSectionChange]);

  // Update active navbar link automatically during manual scrolling via IntersectionObserver
  useEffect(() => {
    if (!onActiveSectionChange) return;

    const ratios = new Map<HomeSectionId, number>();

    const resolveActiveFromScroll = () => {
      if (Date.now() < lockObserverUntilRef.current) return;

      if (window.scrollY <= 40) {
        onActiveSectionChange('Home');
        return;
      }

      const nearBottom =
        window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 48;
      if (nearBottom) {
        onActiveSectionChange('prizes');
        return;
      }

      let bestSection: HomeSectionId | null = null;
      let bestRatio = 0;

      for (const id of HOME_SECTIONS) {
        const ratio = ratios.get(id) ?? 0;
        if (ratio > bestRatio) {
          bestRatio = ratio;
          bestSection = id;
        }
      }

      if (bestSection) {
        onActiveSectionChange(bestSection);
      }
    };

    const observer =
      typeof IntersectionObserver !== 'undefined'
        ? new IntersectionObserver(
            (entries) => {
              for (const entry of entries) {
                const id = entry.target.id;
                if (isHomeSectionId(id)) {
                  ratios.set(id, entry.isIntersecting ? entry.intersectionRatio : 0);
                }
              }
              resolveActiveFromScroll();
            },
            {
              root: null,
              rootMargin: '-20% 0px -50% 0px',
              threshold: [0, 0.15, 0.35, 0.6, 0.85],
            }
          )
        : null;

    if (observer) {
      for (const id of HOME_SECTIONS) {
        const el = document.getElementById(id);
        if (el) observer.observe(el);
      }
    }

    const onScroll = () => resolveActiveFromScroll();
    window.addEventListener('scroll', onScroll, { passive: true });

    return () => {
      observer?.disconnect();
      window.removeEventListener('scroll', onScroll);
    };
  }, [onActiveSectionChange]);

  return (
    <div>
      <HeroSection
        config={config}
        stats={stats}
        onSectionSelected={selectSectionProgrammatically}
      />
      <AboutSection config={config} />
      <TimelineSection config={config} loading={configLoading} error={configError} />
      <PrizesSection />
      <LogisticsSection config={config} />
    </div>
  );
}
