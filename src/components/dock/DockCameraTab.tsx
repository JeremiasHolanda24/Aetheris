import React from 'react';
import {
  CameraMode,
  CharacterCameraMode,
  SimulationConfig,
} from '../../types/simulation';

export interface DockCameraTabProps {
  config: SimulationConfig;
  cameraModes: Array<{ id: CameraMode; label: string }>;
  onUpdateConfig: (updater: (prev: SimulationConfig) => SimulationConfig) => void;
}

export const DockCameraTab: React.FC<DockCameraTabProps> = ({
  config,
  cameraModes,
  onUpdateConfig,
}) => (
  <div className="flex flex-col gap-3">
    <div className="flex flex-wrap items-center justify-between gap-3">
      <div className="flex flex-wrap items-center gap-2">
        {cameraModes.map((mode) => (
          <button
            key={mode.id}
            type="button"
            onClick={() =>
              onUpdateConfig((prev) => ({
                ...prev,
                cameraMode: mode.id,
              }))
            }
            className={`px-3 py-1.5 text-xs font-medium rounded-md border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              config.cameraMode === mode.id
                ? 'bg-amber-500 text-slate-950 border-amber-400 font-semibold'
                : 'bg-slate-800/90 text-slate-200 border-white/10 hover:border-white/25'
            }`}
          >
            {mode.label}
          </button>
        ))}
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-[11px] text-slate-400">Astronauta:</span>
        {(
          [
            { id: 'third', label: '3ª Pessoa (NMS)' },
            { id: 'first', label: '1ª Pessoa' },
          ] as Array<{ id: CharacterCameraMode; label: string }>
        ).map((mode) => (
          <button
            key={mode.id}
            type="button"
            onClick={() =>
              onUpdateConfig((prev) => ({
                ...prev,
                characterCamera: mode.id,
              }))
            }
            className={`px-3 py-1.5 text-xs font-medium rounded-md border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              config.characterCamera === mode.id
                ? 'bg-sky-500 text-slate-950 border-sky-300 font-semibold'
                : 'bg-slate-800/90 text-slate-200 border-white/10 hover:border-white/25'
            }`}
          >
            {mode.label}
          </button>
        ))}
      </div>
    </div>
    <p className="text-xs text-slate-400">
      {config.cameraMode === 'orbit'
        ? 'Arraste para girar a câmera e use pinça/scroll para zoom.'
        : 'Nave: W/S/A/D/E/C · Espaço Turbo · Q Sonar · T Alvo · L Pousar/Decolar · Astronauta: Arraste p/ olhar · WASD · Q Sonar · X Jetpack · Z Inercial · V 1ª/3ª Pessoa.'}
    </p>
  </div>
);
