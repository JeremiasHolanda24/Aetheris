import React from 'react';
import { Play, RotateCcw, Volume2, VolumeX } from 'lucide-react';
import { AUDIO_VOLUME_MAX, DEFAULT_CONFIG, SimulationConfig } from '../../types/simulation';
import { SliderRow } from './SliderRow';
import { ToggleRow } from './ToggleRow';

interface AudioTabProps {
  config: SimulationConfig;
  isMuted: boolean;
  activeSliderId: string | null;
  isDraggingAny: boolean;
  onActiveSliderChange: (id: string | null) => void;
  onToggleMute: () => void;
  onTestThruster?: (kind: 'ship' | 'jetpack') => void;
  onUpdateConfig: (updater: (prev: SimulationConfig) => SimulationConfig) => void;
}

export const AudioTab: React.FC<AudioTabProps> = ({
  config,
  isMuted,
  activeSliderId,
  isDraggingAny,
  onActiveSliderChange,
  onToggleMute,
  onTestThruster,
  onUpdateConfig,
}) => {
  const handleResetAudio = () => {
    onUpdateConfig((prev) => ({
      ...prev,
      audio: { ...DEFAULT_CONFIG.audio },
    }));
  };

  return (
    <div className="flex flex-col gap-4">
      <div
        className={`flex flex-col gap-2 transition-opacity duration-150 ${
          isDraggingAny ? 'opacity-15 pointer-events-none' : 'opacity-100'
        }`}
      >
        <h3 className="hud-label text-xs font-semibold text-[var(--hud-cyan-bright)]">
          Áudio
        </h3>
        <ToggleRow
          label={isMuted ? 'Som silenciado (M)' : 'Som ativado (M)'}
          description="Ativa ou silencia todos os efeitos sonoros"
          checked={!isMuted}
          accent="cyan"
          onToggle={onToggleMute}
        />
        <div className="flex items-center gap-2 text-[11px] text-[var(--hud-muted)] px-1">
          {isMuted ? (
            <VolumeX className="w-3.5 h-3.5 text-[var(--hud-red)]" aria-hidden="true" />
          ) : (
            <Volume2 className="w-3.5 h-3.5 text-[var(--hud-cyan)]" aria-hidden="true" />
          )}
          <span>
            100% é o nível padrão; você pode elevar até {AUDIO_VOLUME_MAX * 100}%.
            Use os botões de teste para ouvir o ajuste com o menu aberto.
          </span>
        </div>
      </div>

      <div className="pt-3 border-t border-[var(--hud-border-subtle)] grid grid-cols-1 sm:grid-cols-2 gap-x-4 gap-y-1">
        <SliderRow
          id="thrusterVolume"
          label="Volume dos propulsores da nave"
          value={Math.round(config.audio.thrusterVolume * 100)}
          min={0}
          max={AUDIO_VOLUME_MAX * 100}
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
          max={AUDIO_VOLUME_MAX * 100}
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

      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          onClick={() => onTestThruster?.('ship')}
          disabled={isMuted || !onTestThruster}
          className="hud-btn px-3 text-xs font-medium flex items-center gap-1.5 cursor-pointer text-slate-200 disabled:opacity-40 disabled:cursor-not-allowed"
        >
          <Play className="w-3.5 h-3.5" aria-hidden="true" />
          <span>Testar propulsor da nave</span>
        </button>
        <button
          type="button"
          onClick={() => onTestThruster?.('jetpack')}
          disabled={isMuted || !onTestThruster}
          className="hud-btn px-3 text-xs font-medium flex items-center gap-1.5 cursor-pointer text-slate-200 disabled:opacity-40 disabled:cursor-not-allowed"
        >
          <Play className="w-3.5 h-3.5" aria-hidden="true" />
          <span>Testar jetpack</span>
        </button>
      </div>

      <div
        className={`flex justify-end pt-2 border-t border-[var(--hud-border-subtle)] transition-opacity duration-150 ${
          isDraggingAny ? 'opacity-15 pointer-events-none' : 'opacity-100'
        }`}
      >
        <button
          type="button"
          onClick={handleResetAudio}
          className="hud-btn px-3 text-xs font-medium flex items-center gap-1.5 cursor-pointer text-slate-300"
        >
          <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
          <span>Restaurar padrão</span>
        </button>
      </div>
    </div>
  );
};
