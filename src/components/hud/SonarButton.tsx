import React, { useImperativeHandle, useRef } from 'react';
import { Radio } from 'lucide-react';

export interface SonarButtonHandle {
  updateCooldown: (cooldownProgress: number, cooldownSec: number) => void;
}

interface SonarButtonProps {
  onTriggerSonar: () => void;
  className?: string;
}

const SONAR_RADIUS = 19;
const SONAR_CIRCUMFERENCE = 2 * Math.PI * SONAR_RADIUS;

export const SonarButton = React.memo(
  React.forwardRef<SonarButtonHandle, SonarButtonProps>(
    ({ onTriggerSonar, className = '' }, ref) => {
      const btnRef = useRef<HTMLButtonElement | null>(null);
      const ringRef = useRef<SVGCircleElement | null>(null);
      const lastReadyRef = useRef<boolean>(true);
      const lastOffsetRef = useRef<number>(-1);

      useImperativeHandle(ref, () => ({
        updateCooldown: (cooldownProgress: number, cooldownSec: number) => {
          const clamped = Math.min(1, Math.max(0, cooldownProgress));
          const ready = clamped >= 0.999 && cooldownSec <= 0.05;
          const offsetBucket =
            Math.round((SONAR_CIRCUMFERENCE * (1 - clamped)) / 2) * 2;

          if (ringRef.current && offsetBucket !== lastOffsetRef.current) {
            lastOffsetRef.current = offsetBucket;
            ringRef.current.style.strokeDashoffset = `${offsetBucket.toFixed(0)}`;
          }

          if (ready !== lastReadyRef.current) {
            lastReadyRef.current = ready;
            if (btnRef.current) {
              btnRef.current.style.borderColor = ready
                ? 'var(--hud-cyan)'
                : 'var(--hud-border-subtle)';
              btnRef.current.style.color = ready
                ? 'var(--hud-cyan-bright)'
                : 'var(--hud-muted)';
              btnRef.current.style.opacity = ready ? '1' : '0.78';
            }
            if (ringRef.current) {
              ringRef.current.style.stroke = ready
                ? 'var(--hud-cyan)'
                : 'rgba(56, 189, 248, 0.55)';
            }
          }
        },
      }));

      return (
        <button
          ref={btnRef}
          type="button"
          onClick={(e) => {
            e.currentTarget.blur();
            onTriggerSonar();
          }}
          className={`pointer-events-auto relative w-[48px] h-[48px] rounded-full flex items-center justify-center shrink-0 cursor-pointer hud-focus transition-colors ${className}`}
          style={{
            backgroundColor: 'var(--hud-bg)',
            border: '1px solid var(--hud-cyan)',
            color: 'var(--hud-cyan-bright)',
          }}
          aria-label="Acionar Sonar"
          title="Acionar Sonar (Q)"
        >
          <svg
            width="46"
            height="46"
            viewBox="0 0 46 46"
            className="absolute inset-0 w-full h-full -rotate-90 pointer-events-none"
            aria-hidden="true"
          >
            <circle
              cx="23"
              cy="23"
              r={SONAR_RADIUS}
              fill="none"
              stroke="rgba(148,163,184,0.2)"
              strokeWidth="2.5"
            />
            <circle
              ref={ringRef}
              cx="23"
              cy="23"
              r={SONAR_RADIUS}
              fill="none"
              stroke="var(--hud-cyan)"
              strokeWidth="2.5"
              strokeLinecap="round"
              strokeDasharray={SONAR_CIRCUMFERENCE.toFixed(1)}
              strokeDashoffset="0"
            />
          </svg>
          <Radio className="w-5 h-5" aria-hidden="true" />
        </button>
      );
    },
  ),
);

SonarButton.displayName = 'SonarButton';
