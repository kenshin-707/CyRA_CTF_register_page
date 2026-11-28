import type { EventConfig } from '../lib/types';
import { AboutSection } from '../sections/AboutSection';
import { HeroSection } from '../sections/HeroSection';
import { LogisticsSection } from '../sections/LogisticsSection';
import { PrizesSection } from '../sections/PrizesSection';
import { TimelineSection } from '../sections/TimelineSection';

export function HomePage({ config }: { config: EventConfig }) {
  return (
    <div>
      <HeroSection />
      <AboutSection />
      <TimelineSection config={config} />
      <PrizesSection />
      <LogisticsSection />
    </div>
  );
}
