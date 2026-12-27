import React from 'react';
import { RotateCcw } from 'lucide-react';
import { createDefaultConfig } from '../../settingsStorage';
import {
  ATMOSPHERE_HEIGHT_MAX,
  ATMOSPHERE_HEIGHT_MIN,
  PLANET_RADIUS_MAX,
  PLANET_RADIUS_MIN,
  QualityLevel,
  SimulationConfig,
} from '../../types/simulation';
import { SliderRow } from './SliderRow';
import { ToggleRow } from './ToggleRow';

const QUALITY_OPTIONS: ReadonlyArray<{ level: QualityLevel; label: string }> = [
  { level: 0, label: 'Máxima' },
  { level: 1, label: 'Alta' },
  { level: 2, label: 'Média' },
  { level: 3, label: 'Mínima' },
];

interface GraphicsTabProps {
  config: SimulationConfig;
  autoQuality: boolean;
  manualQuality: QualityLevel;
  qualityLevel: QualityLevel;
  isTouchDevice: boolean;
  activeSliderId: string | null;
  isDraggingAny: boolean;
  onActiveSliderChange: (id: string | null) => void;
  onToggleAutoQuality: () => void;
  onSelectQuality: (level: QualityLevel) => void;
  onUpdateConfig: (updater: (prev: SimulationConfig) => SimulationConfig) => void;
}

export const GraphicsTab: React.FC<GraphicsTabProps> = ({
  config,
  autoQuality,
  manualQuality,
  qualityLevel,
  isTouchDevice,
  activeSliderId,
  isDraggingAny,
  onActiveSliderChange,
  onToggleAutoQuality,
  onSelectQuality,
  onUpdateConfig,
}) => {
  const handleResetGraphics = () => {
    const def = createDefaultConfig(isTouchDevice);
    onUpdateConfig((prev) => ({
      ...prev,
      planet: { ...def.planet },
      flora: { ...def.flora },
      backdrop: { ...def.backdrop },
    }));
  };

  return (
    <div className="flex flex-col gap-4">
      {/* Quality section */}
      <div
        className={`flex flex-col gap-2 transition-opacity duration-150 ${
          isDraggingAny ? 'opacity-15 pointer-events-none' : 'opacity-100'
        }`}
      >
        <div className="flex items-center justify-between gap-2">
          <h3 className="hud-label text-xs font-semibold text-[var(--hud-cyan-bright)]">
            Qualidade
          </h3>
          <span className="text-[11px] font-mono-tabular text-slate-300">
            Nível atual:{' '}
            <strong className="text-[var(--hud-cyan-bright)]">
              {qualityLevel}
            </strong>
          </span>
        </div>
        <ToggleRow
          label="Qualidade automática"
          description="Ajusta resolução e detalhes conforme o desempenho"
          checked={autoQuality}
          accent="green"
          onToggle={onToggleAutoQuality}
        />
        {!autoQuality && (
          <div className="flex flex-col gap-1.5">
            <span className="text-[11px] text-slate-300">
              Qualidade fixa (não muda sozinha)
            </span>
            <div className="grid grid-cols-4 gap-1.5">
              {QUALITY_OPTIONS.map((opt) => {
                const selected = manualQuality === opt.level;
                return (
                  <button
                    key={opt.level}
                    type="button"
                    aria-pressed={selected}
                    onClick={() => onSelectQuality(opt.level)}
                    className={`rounded border px-1 py-2 text-[11px] font-semibold transition-colors ${
                      selected
                        ? 'border-[var(--hud-cyan-bright)] bg-[var(--hud-cyan-bright)]/15 text-[var(--hud-cyan-bright)]'
                        : 'border-[var(--hud-border-subtle)] text-slate-300 hover:border-[var(--hud-cyan-bright)]/60'
                    }`}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>
            <span className="text-[10px] text-slate-400">
              Máxima = melhor visual; Mínima = mais FPS (menos resolução, flora e estrelas).
            </span>
          </div>
        )}
      </div>

      {/* Planet & Flora */}
      <div className="pt-3 border-t border-[var(--hud-border-subtle)] flex flex-col gap-3">
        <h3 className="hud-label text-xs font-semibold text-[var(--hud-cyan-bright)]">
          Planeta e flora
        </h3>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-x-4 gap-y-1">
          <SliderRow
            id="planetRadius"
            label="Raio Planeta"
            value={config.planet.planetRadius}
            min={PLANET_RADIUS_MIN}
            max={PLANET_RADIUS_MAX}
            step={100}
            unit="m"
            activeSliderId={activeSliderId}
            onStartDrag={onActiveSliderChange}
            onChange={(v) =>
              onUpdateConfig((prev) => ({
                ...prev,
                planet: { ...prev.planet, planetRadius: v },
              }))
            }
          />
          <SliderRow
            id="maxHeight"
            label="Altura Relevos"
            value={config.planet.maxHeight}
            min={10}
            max={200}
            step={5}
            unit="m"
            activeSliderId={activeSliderId}
            onStartDrag={onActiveSliderChange}
            onChange={(v) =>
              onUpdateConfig((prev) => ({
                ...prev,
                planet: { ...prev.planet, maxHeight: v },
              }))
            }
          />
          <SliderRow
            id="noiseScale"
            label="Escala Ruído"
            value={config.planet.noiseScale}
            min={0.015}
            max={0.1}
            step={0.005}
            decimals={3}
            activeSliderId={activeSliderId}
            onStartDrag={onActiveSliderChange}
            onChange={(v) =>
              onUpdateConfig((prev) => ({
                ...prev,
                planet: { ...prev.planet, noiseScale: v },
              }))
            }
          />
          <SliderRow
            id="atmosphereHeight"
            label="Atmosfera"
            value={config.planet.atmosphereHeight}
            min={ATMOSPHERE_HEIGHT_MIN}
            max={ATMOSPHERE_HEIGHT_MAX}
            step={5}
            unit="m"
            activeSliderId={activeSliderId}
            onStartDrag={onActiveSliderChange}
            onChange={(v) =>
              onUpdateConfig((prev) => ({
                ...prev,
                planet: { ...prev.planet, atmosphereHeight: v },
              }))
            }
          />
          <SliderRow
            id="seaLevel"
            label="Nível do mar"
            value={config.planet.seaLevel}
            min={-0.6}
            max={0.4}
            step={0.01}
            decimals={2}
            activeSliderId={activeSliderId}
            onStartDrag={onActiveSliderChange}
            onChange={(v) =>
              onUpdateConfig((prev) => ({
                ...prev,
                planet: { ...prev.planet, seaLevel: v },
              }))
            }
          />
          <SliderRow
            id="floraDensity"
            label="Densidade da flora"
            value={config.flora.density}
            min={0}
            max={1.5}
            step={0.05}
            decimals={2}
            activeSliderId={activeSliderId}
            onStartDrag={onActiveSliderChange}
            onChange={(v) =>
              onUpdateConfig((prev) => ({
                ...prev,
                flora: { ...prev.flora, density: v },
              }))
            }
          />
        </div>

        <div
          className={`grid grid-cols-1 sm:grid-cols-3 gap-2 transition-opacity duration-150 ${
            isDraggingAny ? 'opacity-15 pointer-events-none' : 'opacity-100'
          }`}
        >
          <ToggleRow
            label="Flora"
            checked={config.flora.enabled}
            accent="green"
            onToggle={() =>
              onUpdateConfig((prev) => ({
                ...prev,
                flora: { ...prev.flora, enabled: !prev.flora.enabled },
              }))
            }
          />
          <ToggleRow
            label="Contornos"
            checked={config.planet.showContours}
            accent="cyan"
            onToggle={() =>
              onUpdateConfig((prev) => ({
                ...prev,
                planet: {
                  ...prev.planet,
                  showContours: !prev.planet.showContours,
                },
              }))
            }
          />
          <ToggleRow
            label="Malha"
            checked={config.planet.wireframe}
            accent="amber"
            onToggle={() =>
              onUpdateConfig((prev) => ({
                ...prev,
                planet: { ...prev.planet, wireframe: !prev.planet.wireframe },
              }))
            }
          />
        </div>
      </div>

      {/* Space Backdrop */}
      <div className="pt-3 border-t border-[var(--hud-border-subtle)] flex flex-col gap-2">
        <h3 className="hud-label text-xs font-semibold text-[var(--hud-cyan-bright)]">
          Espaço e HUD
        </h3>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-x-4 gap-y-1">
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
      </div>

      <div
        className={`flex justify-end pt-2 border-t border-[var(--hud-border-subtle)] transition-opacity duration-150 ${
          isDraggingAny ? 'opacity-15 pointer-events-none' : 'opacity-100'
        }`}
      >
        <button
          type="button"
          onClick={handleResetGraphics}
          className="hud-btn px-3 text-xs font-medium flex items-center gap-1.5 cursor-pointer text-slate-300"
        >
          <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
          <span>Restaurar padrão</span>
        </button>
      </div>
    </div>
  );
};
