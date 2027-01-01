import { useIsPresent } from 'framer-motion';
import { useEffect, useId, useState } from 'react';
import { checkRegistrationAvailability } from '../services/registrationService';
import { SmoothInlineStatus } from '../components/smoothui/SmoothRegistrationMotion';

const valid = /^[a-zA-Z0-9_-]{3,32}$/;
type Answer = { name: string; status: 'error' | 'valid'; message: string };

export function UsernameField({
  value,
  duplicate,
  enabled,
  onChange,
  className,
}: {
  value: string;
  duplicate: boolean;
  enabled: boolean;
  onChange: (value: string) => void;
  className: string;
}) {
  const id = useId();
  const present = useIsPresent();
  const name = value.trim().toLowerCase();
  const [answer, setAnswer] = useState<Answer>();
  // Keep an unchanged member's answer behind a temporary local conflict.
  // Never display a previous name's success, even before effect cleanup.
  const current = answer?.name === name ? answer : undefined;
  useEffect(() => {
    if (!enabled || !current) setAnswer(undefined);
    if (!present || !enabled || !valid.test(name) || duplicate || current) return;
    const controller = new AbortController();
    const { signal } = controller;
    const timer = window.setTimeout(async () => {
      try {
        const result = await checkRegistrationAvailability({ usernames: [name] }, signal);
        if (signal.aborted) return;
        const taken = result.taken_usernames.some((u) => u.trim().toLowerCase() === name);
        setAnswer(
          taken
            ? { name, status: 'error', message: 'Username already registered.' }
            : { name, status: 'valid', message: 'Username available.' },
        );
      } catch {
        if (!signal.aborted)
          setAnswer({
            name,
            status: 'error',
            message: 'Unable to verify availability. Continue to check again.',
          });
      }
    }, 350);
    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [name, duplicate, enabled, present, current]);

  const status = !name
    ? null
    : !valid.test(name)
      ? ({ status: 'error', message: 'Use 3–32 letters, numbers, underscores or hyphens.' } as const)
      : duplicate
        ? ({ status: 'error', message: 'Another team member has this username.' } as const)
        : !enabled
          ? null
          : (current ?? ({ status: 'checking', message: 'Checking availability…' } as const));
  return (
    <div>
      <label htmlFor={id} className="block text-sm font-medium text-slate-700 dark:text-[#B8B4C8]">
        CTF username *
      </label>
      <input
        id={id}
        type="text"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        aria-describedby={id + '-status'}
        aria-invalid={status?.status === 'error'}
        placeholder="sakura_pwn01"
        className={className}
      />
      {current?.message.startsWith('Unable') && <button type="button" className="text-sm underline" onClick={()=>setAnswer(undefined)}>Retry username check</button>}
      <div id={id + '-status'} role="status" aria-atomic="true">
        {status && (
          <SmoothInlineStatus
            key={name + status.status + status.message}
            status={status.status}
            message={status.message}
          />
        )}
      </div>
    </div>
  );
}
