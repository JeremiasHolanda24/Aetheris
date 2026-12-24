import React from 'react';

export interface ToggleRowProps {
  label: string;
  description?: string;
  checked: boolean;
  accent?: 'cyan' | 'amber' | 'green';
  onToggle: () => void;
  disabled?: boolean;
}

export const ToggleRow: React.FC<ToggleRowProps> = ({
  label,
  description,
  checked,
  accent = 'cyan',
  onToggle,
  disabled = false,
}) => {
  const trackColor = !checked
    ? 'bg-slate-800 border-[var(--hud-border-subtle)]'
    : accent === 'amber'
      ? 'bg-[var(--hud-amber)] border-[var(--hud-amber-bright)]'
      : accent === 'green'
        ? 'bg-[var(--hud-green)] border-emerald-200'
        : 'bg-[var(--hud-cyan)] border-[var(--hud-cyan-bright)]';

  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      disabled={disabled}
      onClick={onToggle}
      className="hud-btn w-full px-3 py-2 flex items-center justify-between gap-3 text-left cursor-pointer disabled:opacity-40"
    >
      <div className="min-w-0">
        <div className="text-xs font-medium text-slate-100 truncate">{label}</div>
        {description && (
          <div className="text-[11px] text-[var(--hud-muted)] leading-snug">
            {description}
          </div>
        )}
      </div>
      <span
        className={`relative inline-flex h-5 w-10 shrink-0 items-center rounded-[4px] border transition-colors ${trackColor}`}
        aria-hidden="true"
      >
        <span
          className={`inline-block h-3.5 w-3.5 rounded-[2px] bg-[#050812] transition-transform ${
            checked ? 'translate-x-5' : 'translate-x-0.5 bg-slate-300'
          }`}
        />
      </span>
    </button>
  );
};
