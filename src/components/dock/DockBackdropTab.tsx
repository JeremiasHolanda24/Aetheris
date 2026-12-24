import React from 'react';
import { SimulationConfig } from '../../types/simulation';
import { SliderRow } from './SliderRow';

export interface DockBackdropTabProps {
  config: SimulationConfig;
  activeSliderId: string | null;
  onActiveSliderChange: (id: string | null) => void;
  onUpdateConfig: (updater: (prev: SimulationConfig) => SimulationConfig) => void;
}

export const DockBackdropTab: React.FC<DockBackdropTabProps> = ({
  config,
  activeSliderId,
  onActiveSliderChange,
  onUpdateConfig,
}) => (
  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 sm:gap-4">
    <SliderRow
      id="starCount"
      label="Estrelas"
      value={config.backdrop.starCount}
      min={200}
      max={4500}
      step={200}
      activeSliderId={activeSliderId}
      onStartDrag={onActiveSliderChange}
      onChange={(v) =>
        onUpdateConfig((prev) => ({
          ...prev,
          backdrop: { ...prev.backdrop, starCount: v },
        }))
      }
    />
    <SliderRow
      id="maxStarSize"
      label="Tam. Estrela"
      value={config.backdrop.maxStarSize}
      min={2}
      max={8}
      step={0.5}
      decimals={1}
      activeSliderId={activeSliderId}
      onStartDrag={onActiveSliderChange}
      onChange={(v) =>
        onUpdateConfig((prev) => ({
          ...prev,
          backdrop: { ...prev.backdrop, maxStarSize: v },
        }))
      }
    />
    <SliderRow
      id="nebulaOpacity"
      label="Nebulosa"
      value={config.backdrop.nebulaOpacity}
      min={0}
      max={1}
      step={0.05}
      decimals={2}
      activeSliderId={activeSliderId}
      onStartDrag={onActiveSliderChange}
      onChange={(v) =>
        onUpdateConfig((prev) => ({
          ...prev,
          backdrop: { ...prev.backdrop, nebulaOpacity: v },
        }))
      }
    />
    <SliderRow
      id="indicatorMargin"
      label="Margem Seta"
      value={config.backdrop.indicatorMargin}
      min={0.04}
      max={0.22}
      step={0.01}
      decimals={2}
      activeSliderId={activeSliderId}
      onStartDrag={onActiveSliderChange}
      onChange={(v) =>
        onUpdateConfig((prev) => ({
          ...prev,
          backdrop: { ...prev.backdrop, indicatorMargin: v },
        }))
      }
    />
  </div>
);
