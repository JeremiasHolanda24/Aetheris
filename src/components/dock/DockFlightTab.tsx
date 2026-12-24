import React from 'react';
import { SimulationConfig } from '../../types/simulation';
import { SliderRow } from './SliderRow';

export interface DockFlightTabProps {
  config: SimulationConfig;
  activeSliderId: string | null;
  isDraggingAny: boolean;
  onActiveSliderChange: (id: string | null) => void;
  onUpdateConfig: (updater: (prev: SimulationConfig) => SimulationConfig) => void;
}

export const DockFlightTab: React.FC<DockFlightTabProps> = ({
  config,
  activeSliderId,
  isDraggingAny,
  onActiveSliderChange,
  onUpdateConfig,
}) => (
  <div className="flex flex-col gap-3">
    <div className="grid grid-cols-2 sm:grid-cols-5 gap-3 sm:gap-4 items-end">
      <SliderRow
        id="thrustForce"
        label="Propulsão"
        value={config.ship.thrustForce}
        min={12}
        max={90}
        step={1}
        activeSliderId={activeSliderId}
        onStartDrag={onActiveSliderChange}
        onChange={(v) =>
          onUpdateConfig((prev) => ({
            ...prev,
            ship: { ...prev.ship, thrustForce: v },
          }))
        }
      />
      <SliderRow
        id="rotationSpeed"
        label="Vel. Rotação"
        value={config.ship.rotationSpeed}
        min={40}
        max={220}
        step={5}
        unit="°/s"
        activeSliderId={activeSliderId}
        onStartDrag={onActiveSliderChange}
        onChange={(v) =>
          onUpdateConfig((prev) => ({
            ...prev,
            ship: { ...prev.ship, rotationSpeed: v },
          }))
        }
      />
      <SliderRow
        id="maxSpeed"
        label="Vel. Máxima"
        value={config.ship.maxSpeed}
        min={20}
        max={140}
        step={2}
        unit=" m/s"
        activeSliderId={activeSliderId}
        onStartDrag={onActiveSliderChange}
        onChange={(v) =>
          onUpdateConfig((prev) => ({
            ...prev,
            ship: { ...prev.ship, maxSpeed: v },
          }))
        }
      />
      <SliderRow
        id="drag"
        label="Inércia / Drag"
        value={config.ship.drag}
        min={0.9}
        max={0.996}
        step={0.002}
        decimals={3}
        activeSliderId={activeSliderId}
        onStartDrag={onActiveSliderChange}
        onChange={(v) =>
          onUpdateConfig((prev) => ({
            ...prev,
            ship: { ...prev.ship, drag: v },
          }))
        }
      />
      <button
        type="button"
        onClick={() =>
          onUpdateConfig((prev) => ({
            ...prev,
            ship: {
              ...prev.ship,
              invertPitch: !prev.ship.invertPitch,
            },
          }))
        }
        className={`col-span-2 sm:col-span-1 px-2.5 py-2 text-xs font-medium rounded-md border transition-all whitespace-nowrap cursor-pointer ${
          isDraggingAny ? 'opacity-15' : 'opacity-100'
        } ${
          config.ship.invertPitch
            ? 'bg-amber-500/20 text-amber-300 border-amber-400/50'
            : 'bg-slate-800 text-slate-300 border-white/10'
        }`}
      >
        {config.ship.invertPitch ? 'Pitch: Invertido' : 'Pitch: Normal'}
      </button>
    </div>

    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 sm:gap-4 pt-2.5 border-t border-white/10">
      <SliderRow
        id="thrusterVolume"
        label="Volume dos propulsores da nave"
        value={Math.round(config.audio.thrusterVolume * 100)}
        min={0}
        max={150}
        step={1}
        unit="%"
        activeSliderId={activeSliderId}
        onStartDrag={onActiveSliderChange}
        onChange={(v) =>
          onUpdateConfig((prev) => ({
            ...prev,
            audio: { ...prev.audio, thrusterVolume: v / 100 },
          }))
        }
      />
      <SliderRow
        id="jetpackVolume"
        label="Volume do jetpack"
        value={Math.round(config.audio.jetpackVolume * 100)}
        min={0}
        max={150}
        step={1}
        unit="%"
        activeSliderId={activeSliderId}
        onStartDrag={onActiveSliderChange}
        onChange={(v) =>
          onUpdateConfig((prev) => ({
            ...prev,
            audio: { ...prev.audio, jetpackVolume: v / 100 },
          }))
        }
      />
    </div>
  </div>
);
