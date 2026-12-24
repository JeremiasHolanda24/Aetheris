import React from 'react';

export interface SliderRowProps {
  id: string;
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  unit?: string;
  decimals?: number;
  activeSliderId: string | null;
  onStartDrag: (id: string) => void;
  onChange: (val: number) => void;
}

export const SliderRow: React.FC<SliderRowProps> = ({
  id,
  label,
  value,
  min,
  max,
  step,
  unit = '',
  decimals = 0,
  activeSliderId,
  onStartDrag,
  onChange,
}) => {
  const isOtherDragging = activeSliderId !== null && activeSliderId !== id;

  return (
    <label
      className={`flex flex-col min-w-0 transition-opacity duration-150 ${
        isOtherDragging ? 'opacity-15' : 'opacity-100'
      }`}
    >
      <div className="flex items-center justify-between gap-2 text-xs leading-tight">
        <span className="text-slate-200 truncate">{label}</span>
        <span className="font-mono-tabular text-[var(--hud-amber-bright)] font-semibold shrink-0">
          {value.toFixed(decimals)}
          {unit}
        </span>
      </div>
      <input
        type="range"
        className="flight-slider w-full"
        min={min}
        max={max}
        step={step}
        value={value}
        onPointerDown={() => onStartDrag(id)}
        onMouseDown={() => onStartDrag(id)}
        onTouchStart={() => onStartDrag(id)}
        onChange={(e) => onChange(parseFloat(e.target.value))}
      />
    </label>
  );
};
