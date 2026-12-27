import React from 'react';
import {
  ArrowUpFromLine,
  Eye,
  Flame,
  LocateFixed,
  LogIn,
  LogOut,
  Pickaxe,
  ScanLine,
  Wind,
} from 'lucide-react';
import {
  CameraMode,
  CharacterCameraMode,
  LandingState,
  PlayerMode,
  ScannerMode,
} from '../../types/simulation';

interface ActionButtonsProps {
  playerMode: PlayerMode;
  cameraMode?: CameraMode;
  characterCamera: CharacterCameraMode;
  landingState?: LandingState;
  canBoardShip?: boolean;
  scannerMode?: ScannerMode;
  jetpackEnabled: boolean;
  dampenersEnabled: boolean;
  targetLocked: boolean;
  onToggleCharacterCamera: () => void;
  onToggleScannerMode?: () => void;
  onToggleJetpack: () => void;
  onToggleDampeners: () => void;
  onToggleLanding: () => void;
  onExitShip?: () => void;
  onToggleTargetLock: () => void;
}

export const ActionButtons: React.FC<ActionButtonsProps> = React.memo(
  ({
    playerMode,
    cameraMode = 'chase',
    characterCamera,
    landingState = 'flying',
    canBoardShip = false,
    scannerMode = 'scan',
    jetpackEnabled,
    dampenersEnabled,
    targetLocked,
    onToggleCharacterCamera,
    onToggleScannerMode,
    onToggleJetpack,
    onToggleDampeners,
    onToggleLanding,
    onExitShip,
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

            {canBoardShip && (
              <button
                type="button"
                onClick={onToggleLanding}
                className="hud-btn px-3 text-xs font-semibold whitespace-nowrap flex items-center gap-1.5 cursor-pointer border-[var(--hud-border-amber)] text-[var(--hud-amber-bright)] hover:bg-[var(--hud-amber)] hover:text-[#050812]"
                title="Entrar na nave (L)"
              >
                <LogIn className="w-4 h-4" aria-hidden="true" />
                <span>Entrar</span>
              </button>
            )}
          </div>
        </div>
      );
    }

    return (
      <div className="pointer-events-auto flex items-center gap-2">
        <button
          type="button"
          onClick={onToggleCharacterCamera}
          className="hud-btn px-3 text-xs font-medium whitespace-nowrap flex items-center gap-1.5 cursor-pointer"
          title="Alternar câmera cabine / 3ª pessoa (V)"
        >
          <Eye className="w-4 h-4 text-[var(--hud-cyan)]" aria-hidden="true" />
          <span>{cameraMode === 'cockpit' ? '1ª' : '3ª'}</span>
        </button>

        {landingState === 'landed' && onExitShip && (
          <button
            type="button"
            onClick={onExitShip}
            className="hud-btn px-3 text-xs font-semibold whitespace-nowrap flex items-center gap-1.5 cursor-pointer border-[var(--hud-border-amber)] text-[var(--hud-amber-bright)] hover:bg-[var(--hud-amber)] hover:text-[#050812]"
            title="Sair da nave"
          >
            <LogOut className="w-4 h-4" aria-hidden="true" />
            <span>Sair</span>
          </button>
        )}

        {landingState === 'landed' && (
          <button
            type="button"
            onClick={onToggleLanding}
            className="hud-btn px-3 text-xs font-semibold whitespace-nowrap flex items-center gap-1.5 cursor-pointer border-[var(--hud-border-amber)] text-[var(--hud-amber-bright)] hover:bg-[var(--hud-amber)] hover:text-[#050812]"
            title="Decolar (L)"
          >
            <ArrowUpFromLine className="w-4 h-4" aria-hidden="true" />
            <span>Decolar</span>
          </button>
        )}

        <button
          type="button"
          onClick={onToggleTargetLock}
          className={`hud-btn px-3 text-xs font-medium whitespace-nowrap flex items-center gap-1.5 cursor-pointer ${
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
      </div>
    );
  },
);

ActionButtons.displayName = 'ActionButtons';
