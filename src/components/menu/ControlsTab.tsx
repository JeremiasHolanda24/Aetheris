import React from 'react';
import { Maximize2, Minimize2, RotateCcw } from 'lucide-react';
import {
  CameraMode,
  CharacterCameraMode,
  DEFAULT_CONFIG,
  SimulationConfig,
} from '../../types/simulation';
import { formatActionKeys, KeyBindings } from '../../keyBindings';
import { SliderRow } from './SliderRow';
import { ToggleRow } from './ToggleRow';

interface ControlsTabProps {
  config: SimulationConfig;
  isFullscreen: boolean;
  keyBindings: KeyBindings;
  activeSliderId: string | null;
  isDraggingAny: boolean;
  onActiveSliderChange: (id: string | null) => void;
  onToggleFullscreen: () => void;
  onUpdateConfig: (updater: (prev: SimulationConfig) => SimulationConfig) => void;
}

const CAMERA_MODES: ReadonlyArray<{ id: CameraMode; label: string }> = [
  { id: 'chase', label: 'Perseguição' },
  { id: 'cockpit', label: 'Cabine' },
  { id: 'orbit', label: 'Órbita Livre' },
];

const CHAR_CAMERA_MODES: ReadonlyArray<{ id: CharacterCameraMode; label: string }> = [
  { id: 'third', label: '3ª Pessoa (NMS)' },
  { id: 'first', label: '1ª Pessoa' },
];

export const ControlsTab: React.FC<ControlsTabProps> = ({
  config,
  isFullscreen,
  keyBindings,
  activeSliderId,
  isDraggingAny,
  onActiveSliderChange,
  onToggleFullscreen,
  onUpdateConfig,
}) => {
  const handleResetControls = () => {
    onUpdateConfig((prev) => ({
      ...prev,
      ship: { ...DEFAULT_CONFIG.ship },
      cameraMode: DEFAULT_CONFIG.cameraMode,
      characterCamera: DEFAULT_CONFIG.characterCamera,
    }));
  };

  return (
    <div className="flex flex-col gap-4">
      {/* Ship handling sliders */}
      <div className="flex flex-col gap-2">
        <h3 className="hud-label text-xs font-semibold text-[var(--hud-cyan-bright)]">
          Voo e pilotagem
        </h3>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-x-4 gap-y-1">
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
        </div>

        <div
          className={`grid grid-cols-1 sm:grid-cols-2 gap-2 transition-opacity duration-150 ${
            isDraggingAny ? 'opacity-15 pointer-events-none' : 'opacity-100'
          }`}
        >
          <ToggleRow
            label={config.ship.invertPitch ? 'Pitch: Invertido' : 'Pitch: Normal'}
            description="Inverte o comando de subir/descer da nave"
            checked={config.ship.invertPitch}
            accent="amber"
            onToggle={() =>
              onUpdateConfig((prev) => ({
                ...prev,
                ship: { ...prev.ship, invertPitch: !prev.ship.invertPitch },
              }))
            }
          />

          <button
            type="button"
            onClick={onToggleFullscreen}
            className="hud-btn px-3 py-2 text-xs font-medium flex items-center justify-center gap-2 cursor-pointer"
          >
            {isFullscreen ? (
              <Minimize2 className="w-4 h-4 text-[var(--hud-cyan)]" aria-hidden="true" />
            ) : (
              <Maximize2 className="w-4 h-4 text-[var(--hud-cyan)]" aria-hidden="true" />
            )}
            <span>{isFullscreen ? 'Sair da tela cheia' : 'Ativar tela cheia'}</span>
          </button>
        </div>
      </div>

      {/* Camera modes */}
      <div
        className={`pt-3 border-t border-[var(--hud-border-subtle)] flex flex-col gap-3 transition-opacity duration-150 ${
          isDraggingAny ? 'opacity-15 pointer-events-none' : 'opacity-100'
        }`}
      >
        <div>
          <h3 className="hud-label text-xs font-semibold text-[var(--hud-cyan-bright)] mb-2">
            Câmera da nave
          </h3>
          <div className="flex flex-wrap gap-2">
            {CAMERA_MODES.map((mode) => (
              <button
                key={mode.id}
                type="button"
                onClick={() =>
                  onUpdateConfig((prev) => ({ ...prev, cameraMode: mode.id }))
                }
                className={`hud-btn px-3 text-xs font-medium whitespace-nowrap cursor-pointer ${
                  config.cameraMode === mode.id ? 'hud-btn-active-amber' : ''
                }`}
              >
                {mode.label}
              </button>
            ))}
          </div>
        </div>

        <div>
          <h3 className="hud-label text-xs font-semibold text-[var(--hud-cyan-bright)] mb-2">
            Astronauta
          </h3>
          <div className="flex flex-wrap gap-2">
            {CHAR_CAMERA_MODES.map((mode) => (
              <button
                key={mode.id}
                type="button"
                onClick={() =>
                  onUpdateConfig((prev) => ({
                    ...prev,
                    characterCamera: mode.id,
                  }))
                }
                className={`hud-btn px-3 text-xs font-medium whitespace-nowrap cursor-pointer ${
                  config.characterCamera === mode.id ? 'hud-btn-active-cyan' : ''
                }`}
              >
                {mode.label}
              </button>
            ))}
          </div>
        </div>

        <p className="text-[11px] text-[var(--hud-muted)] leading-relaxed">
          {config.cameraMode === 'orbit'
            ? 'Arraste para girar a câmera e use pinça/scroll para zoom.'
            : `Nave: ${formatActionKeys(keyBindings, 'forward')}/${formatActionKeys(keyBindings, 'back')}/${formatActionKeys(keyBindings, 'left')}/${formatActionKeys(keyBindings, 'right')}/${formatActionKeys(keyBindings, 'pitchUp')}/${formatActionKeys(keyBindings, 'pitchDown')} · ${formatActionKeys(keyBindings, 'boost')} Turbo · ${formatActionKeys(keyBindings, 'sonar')} Sonar · T Alvo · ${formatActionKeys(keyBindings, 'land')} Pousar/Decolar · Astronauta: Arraste p/ olhar · ${formatActionKeys(keyBindings, 'jetpack')} Jetpack · ${formatActionKeys(keyBindings, 'dampeners')} Inercial · ${formatActionKeys(keyBindings, 'cameraToggle')} 1ª/3ª Pessoa. Mude as teclas em Acessib.`}
        </p>
      </div>

      <div
        className={`flex justify-end pt-2 border-t border-[var(--hud-border-subtle)] transition-opacity duration-150 ${
          isDraggingAny ? 'opacity-15 pointer-events-none' : 'opacity-100'
        }`}
      >
        <button
          type="button"
          onClick={handleResetControls}
          className="hud-btn px-3 text-xs font-medium flex items-center gap-1.5 cursor-pointer text-slate-300"
        >
          <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
          <span>Restaurar padrão</span>
        </button>
      </div>
    </div>
  );
};
