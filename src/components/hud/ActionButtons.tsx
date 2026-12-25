import React from 'react';
import {
  ArrowUpFromLine,
  Eye,
  Flame,
  LocateFixed,
  Pickaxe,
  ScanLine,
  Wind,
} from 'lucide-react';
import {
  CharacterCameraMode,
  PlayerMode,
  ScannerMode,
} from '../../types/simulation';

interface ActionButtonsProps {
  playerMode: PlayerMode;
  characterCamera: CharacterCameraMode;
  scannerMode?: ScannerMode;
  jetpackEnabled: boolean;
  dampenersEnabled: boolean;
  targetLocked: boolean;
  onToggleCharacterCamera: () => void;
  onToggleScannerMode?: () => void;
  onToggleJetpack: () => void;
  onToggleDampeners: () => void;
  onToggleLanding: () => void;
  onToggleTargetLock: () => void;
}

export const ActionButtons: React.FC<ActionButtonsProps> = React.memo(
  ({
    playerMode,
    characterCamera,
    scannerMode = 'scan',
    jetpackEnabled,
    dampenersEnabled,
    targetLocked,
    onToggleCharacterCamera,
    onToggleScannerMode,
    onToggleJetpack,
    onToggleDampeners,
    onToggleLanding,
    onToggleTargetLock,
  }) => {
    if (playerMode === 'character') {
      return (
        <div className="pointer-events-auto flex flex-col items-end gap-2">
          <div className="flex items-center gap-2">
            {characterCamera === 'first' && onToggleScannerMode && (
              <button
                type="button"
                onClick={onToggleScannerMode}
                className={`hud-btn px-3 text-xs font-medium whitespace-nowrap flex items-center gap-1.5 cursor-pointer ${
                  scannerMode === 'scan'
                    ? 'hud-btn-active-cyan'
                    : 'hud-btn-active-amber'
                }`}
                title="Alternar Scan / Coleta (F)"
                aria-pressed={scannerMode === 'mine'}
              >
                {scannerMode === 'scan' ? (
                  <ScanLine className="w-4 h-4" aria-hidden="true" />
                ) : (
                  <Pickaxe className="w-4 h-4" aria-hidden="true" />
                )}
                <span>{scannerMode === 'scan' ? 'Scan' : 'Coleta'}</span>
              </button>
            )}

            <button
              type="button"
              onClick={onToggleCharacterCamera}
              className="hud-btn px-3 text-xs font-medium whitespace-nowrap flex items-center gap-1.5 cursor-pointer"
              title="Alternar câmera 3ª / 1ª pessoa (V)"
            >
              <Eye className="w-4 h-4 text-[var(--hud-cyan)]" aria-hidden="true" />
              <span>{characterCamera === 'third' ? '3ª' : '1ª'}</span>
            </button>

            <button
              type="button"
              onClick={onToggleDampeners}
              className={`hud-btn px-3 text-xs font-medium whitespace-nowrap flex items-center gap-1.5 cursor-pointer ${
                dampenersEnabled ? 'hud-btn-active-green' : 'text-slate-400'
              }`}
              title="Amortecedores Inerciais (Z)"
              aria-pressed={dampenersEnabled}
            >
              <Wind className="w-4 h-4" aria-hidden="true" />
              <span>Inercial</span>
            </button>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onToggleJetpack}
              className={`hud-btn px-3 text-xs font-medium whitespace-nowrap flex items-center gap-1.5 cursor-pointer ${
                jetpackEnabled ? 'hud-btn-active-cyan' : ''
              }`}
              title="Ligar/Desligar Jetpack (X)"
              aria-pressed={jetpackEnabled}
            >
              <Flame className="w-4 h-4" aria-hidden="true" />
              <span>Jetpack</span>
            </button>

            <button
              type="button"
              onClick={onToggleLanding}
              className="hud-btn px-3 text-xs font-semibold whitespace-nowrap flex items-center gap-1.5 cursor-pointer border-[var(--hud-border-amber)] text-[var(--hud-amber-bright)] hover:bg-[var(--hud-amber)] hover:text-[#050812]"
              title="Entrar na nave e decolar (L)"
            >
              <ArrowUpFromLine className="w-4 h-4" aria-hidden="true" />
              <span>Decolar</span>
            </button>
          </div>
        </div>
      );
    }

    return (
      <button
        type="button"
        onClick={onToggleTargetLock}
        className={`pointer-events-auto hud-btn px-3 text-xs font-medium whitespace-nowrap flex items-center gap-1.5 cursor-pointer ${
          targetLocked
            ? 'hud-btn-active-amber'
            : 'border-[var(--hud-border-amber)] text-[var(--hud-amber-bright)]'
        }`}
        title="Travar mira no alvo (T)"
        aria-pressed={targetLocked}
      >
        <LocateFixed className="w-4 h-4" aria-hidden="true" />
        <span>{targetLocked ? 'Travado' : 'Travar'}</span>
      </button>
    );
  },
);

ActionButtons.displayName = 'ActionButtons';
