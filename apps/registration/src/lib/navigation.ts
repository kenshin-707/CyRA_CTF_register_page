import type { MouseEvent } from 'react';
import { useCallback } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';

export type HomeSectionId = 'Home' | 'about' | 'timeline' | 'prizes';

export const HOME_SECTIONS: readonly HomeSectionId[] = ['Home', 'about', 'timeline', 'prizes'];

export function isHomeSectionId(value: string): value is HomeSectionId {
  return (HOME_SECTIONS as readonly string[]).includes(value);
}

/**
 * Smoothly (or immediately) scrolls to a homepage section while respecting
 * sticky navbar offsets (`scroll-mt-20`). Scrolling to `Home` guarantees
 * returning all the way to the top of the page.
 */
export function scrollToHomeSection(
  sectionId: HomeSectionId,
  behavior: ScrollBehavior = 'smooth'
): void {
  if (sectionId === 'Home') {
    window.scrollTo({ top: 0, behavior });
    return;
  }

  const el = document.getElementById(sectionId);
  if (el) {
    el.scrollIntoView({ behavior, block: 'start' });
  }
}

function isModifiedClick(event: MouseEvent<HTMLAnchorElement>): boolean {
  return (
    event.metaKey ||
    event.ctrlKey ||
    event.shiftKey ||
    event.altKey ||
    event.button !== 0
  );
}

/**
 * Shared React Router navigation helpers for homepage section anchors and `/register`.
 *
 * Ensures section anchor clicks never pollute history with stale section hashes
 * before navigating to `/register`, so browser Back from `/register` returns cleanly
 * to `/#Home` at the top of the homepage.
 */
export function useNavigationHelpers(onSectionSelected?: (sectionId: HomeSectionId) => void) {
  const location = useLocation();
  const navigate = useNavigate();

  const handleSectionClick = useCallback(
    (event: MouseEvent<HTMLAnchorElement>, sectionId: HomeSectionId) => {
      if (isModifiedClick(event)) return;
      event.preventDefault();
      onSectionSelected?.(sectionId);

      const targetUrl = sectionId === 'Home' ? '/#Home' : `/#${sectionId}`;
      if (location.pathname === '/') {
        navigate(targetUrl, { replace: true });
        scrollToHomeSection(sectionId, 'smooth');
      } else {
        navigate(targetUrl);
      }
    },
    [location.pathname, navigate, onSectionSelected]
  );

  const handleRegisterClick = useCallback(
    (event: MouseEvent<HTMLAnchorElement>) => {
      if (isModifiedClick(event)) return;
      event.preventDefault();

      if (location.pathname === '/register') {
        window.scrollTo({ top: 0, behavior: 'smooth' });
        return;
      }

      if (location.pathname === '/') {
        // Normalize the homepage history entry to `/#Home` before pushing `/register`
        // so pressing Browser Back from `/register` always returns to Home, never `#timeline`.
        navigate('/#Home', { replace: true });
      }
      navigate('/register');
    },
    [location.pathname, navigate]
  );

  return {
    handleSectionClick,
    handleRegisterClick,
  };
}
