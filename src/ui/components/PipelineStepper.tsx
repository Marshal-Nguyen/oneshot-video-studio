import React from "react";
import { motion } from "motion/react";
import { Check, Faders, FilmStrip, Microphone, ShieldCheck } from "@phosphor-icons/react";
import type { StageProgress } from "../lib/api";

interface Props {
  stages: StageProgress;
  isRunning: boolean;
  compact?: boolean;
}

const STEPS: Array<{
  key: keyof StageProgress;
  label: string;
  Icon: React.ComponentType<{ size?: number; weight?: "duotone" | "bold" | "fill" | "regular"; className?: string }>;
}> = [
  { key: "voice", label: "Voice", Icon: Microphone },
  { key: "visual", label: "Visual", Icon: FilmStrip },
  { key: "mix", label: "Mix", Icon: Faders },
  { key: "qc", label: "QC", Icon: ShieldCheck },
];

export const PipelineStepper: React.FC<Props> = ({ stages, isRunning, compact = false }) => {
  return (
    <div className={`flex items-start justify-between ${compact ? "gap-1.5" : "gap-2"}`}>
      {STEPS.map((step, idx) => {
        const pct = Math.min(100, Math.max(0, Math.round(stages[step.key] ?? 0)));
        const done = pct >= 100;
        const active = !done && (pct > 0 || (isRunning && (idx === 0 || (stages[STEPS[idx - 1].key] ?? 0) >= 100)));
        const Icon = step.Icon;
        const nextStep = STEPS[idx + 1];
        const nextPct = nextStep ? Math.min(100, Math.max(0, Math.round(stages[nextStep.key] ?? 0))) : 0;

        return (
          <React.Fragment key={step.key}>
            <div className="flex flex-col items-center gap-1 min-w-[50px] relative">
              {/* Step Orb */}
              <div className="relative flex items-center justify-center">
                {active && isRunning && (
                  <motion.span
                    aria-hidden="true"
                    className="absolute inset-0 rounded-full bg-[#3B82F6]/30"
                    animate={{ scale: [1, 1.55, 1], opacity: [0.65, 0, 0.65] }}
                    transition={{ duration: 1.8, repeat: Infinity, ease: "easeInOut" }}
                  />
                )}
                <motion.div
                  initial={false}
                  animate={{
                    scale: active && isRunning ? 1.06 : 1,
                  }}
                  transition={{ type: "spring", stiffness: 260, damping: 20 }}
                  className={`relative z-10 w-8 h-8 rounded-full flex items-center justify-center transition-colors ${
                    done
                      ? "bg-gradient-to-br from-[#22C58B] to-[#0FA968] text-white shadow-[0_6px_14px_-4px_rgba(16,185,129,0.55)]"
                      : active
                        ? "bg-gradient-to-br from-[#60A5FA] to-[#4F46E5] text-white shadow-[0_6px_16px_-4px_rgba(79,70,229,0.55)] ring-4 ring-[#60A5FA]/20"
                        : "bg-[#F1F2FA] dark:bg-[#232846] text-[#9EA4C4] dark:text-[#6E769F]"
                  }`}
                >
                  {done && idx > 0 ? (
                    <Check size={15} weight="bold" />
                  ) : (
                    <Icon size={15} weight={done || active ? "fill" : "duotone"} />
                  )}
                </motion.div>
              </div>

              {/* Label */}
              <span
                className={`text-[11px] font-semibold leading-tight mt-0.5 ${
                  done || active ? "text-[var(--text-primary)]" : "text-[var(--text-muted)]"
                }`}
              >
                {step.label}
              </span>

              {/* Micro Progress Track */}
              <div className="w-11 h-1.5 rounded-full bg-[#E8EBF7] dark:bg-[#252B4A] overflow-hidden">
                <motion.div
                  initial={false}
                  animate={{ width: `${pct}%` }}
                  transition={{ type: "spring", stiffness: 120, damping: 20 }}
                  className={`h-full rounded-full ${
                    done
                      ? "bg-gradient-to-r from-[#34D399] to-[#10B981]"
                      : active
                        ? "bg-gradient-to-r from-[#38BDF8] via-[#6366F1] to-[#8B5CF6] step-shimmer"
                        : "bg-transparent"
                  }`}
                />
              </div>

              {/* Percentage */}
              <span
                className={`text-[10.5px] font-mono tabular-nums leading-none ${
                  active ? "font-bold text-[#4F46E5] dark:text-[#93C5FD]" : done ? "font-semibold text-[var(--text-secondary)]" : "text-[var(--text-muted)]"
                }`}
              >
                {done ? "100%" : active || pct > 0 ? `${pct}%` : "Pending"}
              </span>
            </div>

            {/* Animated Connector Line between steps */}
            {idx < STEPS.length - 1 && (
              <div className="flex-1 min-w-[14px] h-[2px] mt-[15px] rounded-full bg-[#E6E9F6] dark:bg-[#252B4A] overflow-hidden relative">
                <motion.div
                  initial={false}
                  animate={{ width: done ? "100%" : active ? "55%" : "0%" }}
                  transition={{ duration: 0.45, ease: "easeOut" }}
                  className={`h-full rounded-full ${
                    done && nextPct >= 100
                      ? "bg-gradient-to-r from-[#22C58B] to-[#34D399]"
                      : done
                        ? "bg-gradient-to-r from-[#22C58B] to-[#60A5FA]"
                        : "bg-gradient-to-r from-[#60A5FA] to-[#818CF8]"
                  }`}
                />
              </div>
            )}
          </React.Fragment>
        );
      })}
    </div>
  );
};
