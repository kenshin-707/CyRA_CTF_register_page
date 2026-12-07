import type { EventConfig, PublicRegistrationStats } from '../lib/types';
import { AboutSection } from '../sections/AboutSection';
import { HeroSection } from '../sections/HeroSection';
import { LogisticsSection } from '../sections/LogisticsSection';
import { PrizesSection } from '../sections/PrizesSection';
import { TimelineSection } from '../sections/TimelineSection';

export function HomePage({
  config,
  stats,
}: {
  config: EventConfig;
  stats: PublicRegistrationStats | null;
}) {
  return (
    <div>
      <HeroSection config={config} stats={stats} />
      <AboutSection />
      <TimelineSection config={config} />
      <PrizesSection />
      <LogisticsSection config={config} />
    </div>
  );
}
