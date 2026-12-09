import { type ReactNode } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { AlertCircle, Check, CheckCircle2, Loader2 } from 'lucide-react';

/**
 * SmoothUI motion timing curves adapted to run on existing `framer-motion`
 * with strict GPU-accelerated properties (transform + opacity) & reduced-motion support.
 */
const SMOOTH_SPRING = {
  type: 'spring' as const,
  bounce: 0.1,
  duration: 0.25,
};

const SMOOTH_EASE = {
  duration: 0.24,
  ease: [0.23, 1, 0.32, 1] as const,
};

export interface StepDefinition {
  num: number;
  code: string;
  title: string;
}

export function SmoothAnimatedStepper({
  steps,
  currentStep,
}: {
  steps: readonly StepDefinition[];
  currentStep: number;
}) {
  const shouldReduceMotion = useReducedMotion();
  const activeIdx = Math.max(0, currentStep - 1);
  const progressFraction = steps.length > 1 ? activeIdx / (steps.length - 1) : 0;

  return (
    <div
      aria-label="Registration steps"
      role="tablist"
      className="relative rounded-2xl border border-white/55 bg-white/60 p-3.5 shadow-sm backdrop-blur-xl dark:border-white/15 dark:bg-[#11101B]/65 sm:p-4"
    >
      {/* Animated horizontal track fill on tablet+ */}
      <div className="relative hidden sm:block">
        <div
          aria-hidden="true"
          className="absolute left-5 right-5 top-5 h-0.5 rounded-full bg-indigo-brand/15 dark:bg-white/10"
        >
          <motion.div
            initial={false}
            animate={{ scaleX: progressFraction }}
            transition={shouldReduceMotion ? { duration: 0 } : SMOOTH_SPRING}
            style={{ transformOrigin: 'left center' }}
            className="h-full w-full rounded-full bg-gradient-to-r from-[#5B3DF5] via-[#C80858] to-[#FF6B9E]"
          />
        </div>
      </div>

      <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-5 sm:gap-2">
        {steps.map((s, idx) => {
          const isActive = s.num === currentStep;
          const isCompleted = s.num < currentStep;

          return (
            <div
              key={s.num}
              role="tab"
              aria-selected={isActive}
              aria-current={isActive ? 'step' : undefined}
              className="relative z-10 flex items-center gap-2.5 sm:flex-col sm:text-center"
            >
              <motion.div
                initial={false}
                animate={
                  shouldReduceMotion
                    ? undefined
                    : { scale: isActive ? 1.04 : 1 }
                }
                transition={shouldReduceMotion ? { duration: 0 } : SMOOTH_SPRING}
                className={`relative flex h-9 w-9 shrink-0 items-center justify-center rounded-full border-2 font-mono text-xs font-bold transition-colors duration-200 sm:h-10 sm:w-10 ${
                  isCompleted
                    ? 'border-emerald-500 bg-emerald-500 text-white shadow-sm'
                    : isActive
                      ? 'border-[#C80858] bg-[#C80858] text-white shadow-sm dark:border-[#E11D6D] dark:bg-[#E11D6D]'
                      : 'border-slate-300/80 bg-white/90 text-slate-600 dark:border-white/15 dark:bg-[#181624] dark:text-[#8E8A9E]'
                }`}
              >
                {isActive && !shouldReduceMotion && (
                  <motion.span
                    key={`pulse-${idx}`}
                    initial={{ opacity: 0.45, scale: 1 }}
                    animate={{ opacity: 0, scale: 1.45 }}
                    transition={{ duration: 0.55, ease: [0.23, 1, 0.32, 1] }}
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-0 rounded-full border-2 border-[#C80858] dark:border-[#E11D6D]"
                  />
                )}

                <AnimatePresence initial={false} mode="wait">
                  {isCompleted ? (
                    <motion.span
                      key="done"
                      initial={shouldReduceMotion ? { opacity: 0 } : { opacity: 0, scale: 0.6 }}
                      animate={{ opacity: 1, scale: 1 }}
                      exit={shouldReduceMotion ? { opacity: 0 } : { opacity: 0, scale: 0.6 }}
                      transition={shouldReduceMotion ? { duration: 0 } : SMOOTH_SPRING}
                    >
                      <Check className="h-4 w-4" strokeWidth={2.5} />
                    </motion.span>
                  ) : (
                    <motion.span
                      key="num"
                      initial={shouldReduceMotion ? { opacity: 0 } : { opacity: 0, scale: 0.85 }}
                      animate={{ opacity: 1, scale: 1 }}
                      exit={shouldReduceMotion ? { opacity: 0 } : { opacity: 0, scale: 0.85 }}
                      transition={shouldReduceMotion ? { duration: 0 } : SMOOTH_SPRING}
                    >
                      {s.code}
                    </motion.span>
                  )}
                </AnimatePresence>
              </motion.div>

              <div className="min-w-0">
                <div
                  className={`truncate text-xs font-semibold sm:text-[13px] ${
                    isActive
                      ? 'text-[#C80858] dark:text-[#FF9FCA]'
                      : isCompleted
                        ? 'text-emerald-700 dark:text-emerald-300'
                        : 'text-slate-700 dark:text-[#B8B4C8]'
                  }`}
                >
                  {s.title}
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

export function SmoothStepContent({
  stepKey,
  direction,
  children,
}: {
  stepKey: string | number;
  direction: number;
  children: ReactNode;
}) {
  const shouldReduceMotion = useReducedMotion();

  return (
    <AnimatePresence initial={false} mode="wait" custom={direction}>
      <motion.div
        key={stepKey}
        custom={direction}
        initial={
          shouldReduceMotion
            ? { opacity: 0 }
            : { opacity: 0, x: direction >= 0 ? 18 : -18 }
        }
        animate={{ opacity: 1, x: 0 }}
        exit={
          shouldReduceMotion
            ? { opacity: 0 }
            : { opacity: 0, x: direction >= 0 ? -18 : 18 }
        }
        transition={shouldReduceMotion ? { duration: 0.01 } : SMOOTH_EASE}
      >
        {children}
      </motion.div>
    </AnimatePresence>
  );
}

export function SmoothInlineStatus({
  status,
  message,
}: {
  status: 'idle' | 'checking' | 'valid' | 'error';
  message: string;
}) {
  const shouldReduceMotion = useReducedMotion();
  if (status === 'idle' || !message) return null;

  return (
    <AnimatePresence mode="wait">
      <motion.div
        key={`${status}-${message}`}
        initial={shouldReduceMotion ? { opacity: 1 } : { opacity: 0, y: -3 }}
        animate={{ opacity: 1, y: 0 }}
        exit={shouldReduceMotion ? { opacity: 0 } : { opacity: 0, y: -3 }}
        transition={{ duration: shouldReduceMotion ? 0.01 : 0.18 }}
        className={`mt-1.5 flex items-center gap-1.5 text-xs font-medium ${
          status === 'valid'
            ? 'text-emerald-700 dark:text-emerald-400'
            : status === 'checking'
              ? 'text-indigo-brand dark:text-dark-lavender'
              : 'text-rose-600 dark:text-rose-400'
        }`}
      >
        {status === 'checking' && <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin" />}
        {status === 'valid' && <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />}
        {status === 'error' && <AlertCircle className="h-3.5 w-3.5 shrink-0" />}
        <span>{message}</span>
      </motion.div>
    </AnimatePresence>
  );
}

export const SUBMISSION_STAGES = [
  'Preparing your team for deployment...',
  'Securing your participant details...',
  'Transferring your documents to the battlefield...',
  'Verifying your registration...',
  'Finalizing your entry...',
] as const;

export function SmoothSubmissionTracker({
  activeStage,
  detailText,
}: {
  activeStage: number;
  detailText: string | null;
}) {
  const shouldReduceMotion = useReducedMotion();
  const fraction = Math.min(1, Math.max(0.12, (activeStage + 1) / SUBMISSION_STAGES.length));

  return (
    <motion.div
      initial={shouldReduceMotion ? { opacity: 1 } : { opacity: 0, scale: 0.98 }}
      animate={{ opacity: 1, scale: 1 }}
      transition={{ duration: shouldReduceMotion ? 0.01 : 0.24 }}
      className="rounded-2xl border border-[#C80858]/30 bg-white/85 p-6 shadow-md backdrop-blur-xl dark:border-[#E11D6D]/35 dark:bg-[#141122]/90"
    >
      <div className="flex items-center justify-between gap-3">
        <div>
          <p className="font-mono text-[11px] font-semibold uppercase tracking-widest text-[#C80858] dark:text-[#FF9FCA]">
            Battlefield Deployment Progress
          </p>
          <h3 className="mt-1 font-orbitron text-base font-bold text-slate-900 dark:text-[#F5F1FF]">
            {detailText || SUBMISSION_STAGES[activeStage] || SUBMISSION_STAGES[0]}
          </h3>
        </div>
        <Loader2 className="h-6 w-6 shrink-0 animate-spin text-[#C80858] dark:text-[#FF9FCA]" />
      </div>

      {/* GPU scaleX progress indicator */}
      <div className="mt-4 h-2 w-full overflow-hidden rounded-full bg-indigo-brand/15 dark:bg-white/10">
        <motion.div
          initial={{ scaleX: 0 }}
          animate={{ scaleX: fraction }}
          transition={shouldReduceMotion ? { duration: 0 } : SMOOTH_SPRING}
          style={{ transformOrigin: 'left center' }}
          className="h-full w-full rounded-full bg-gradient-to-r from-[#5B3DF5] via-[#C80858] to-[#FF6B9E]"
        />
      </div>

      <ol className="mt-5 space-y-2.5">
        {SUBMISSION_STAGES.map((label, idx) => {
          const isDone = idx < activeStage;
          const isCurrent = idx === activeStage;
          return (
            <motion.li
              key={label}
              initial={false}
              animate={{ opacity: isDone || isCurrent ? 1 : 0.48 }}
              transition={{ duration: shouldReduceMotion ? 0 : 0.2 }}
              className="flex items-center gap-3 text-xs sm:text-sm"
            >
              <span
                className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full border ${
                  isDone
                    ? 'border-emerald-500 bg-emerald-500/15 text-emerald-600 dark:text-emerald-400'
                    : isCurrent
                      ? 'border-[#C80858] bg-[#C80858]/15 text-[#C80858] dark:border-[#E11D6D] dark:text-[#FF9FCA]'
                      : 'border-slate-300 bg-transparent text-slate-400 dark:border-white/15 dark:text-[#8E8A9E]'
                }`}
              >
                {isDone ? (
                  <Check className="h-3.5 w-3.5" strokeWidth={2.5} />
                ) : isCurrent ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <span className="font-mono text-[10px]">{idx + 1}</span>
                )}
              </span>
              <span
                className={
                  isCurrent
                    ? 'font-semibold text-slate-900 dark:text-[#F5F1FF]'
                    : isDone
                      ? 'text-emerald-700 dark:text-emerald-300'
                      : 'text-slate-500 dark:text-[#8E8A9E]'
                }
              >
                {label}
              </span>
            </motion.li>
          );
        })}
      </ol>
    </motion.div>
  );
}
