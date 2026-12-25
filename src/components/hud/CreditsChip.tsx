import React, { useCallback, useImperativeHandle, useRef } from 'react';
import { Backpack, Coins, Menu } from 'lucide-react';

export interface CreditsChipHandle {
  updateFps: (fps: number) => void;
}

interface CreditsChipProps {
  credits: number;
  inventoryCount: number;
  inventoryCapacity: number;
  backpackOpen: boolean;
  menuOpen: boolean;
  showFps: boolean;
  debugEnabled: boolean;
  initialFps: number;
  onToggleBackpack: () => void;
  onToggleMenu: () => void;
  onToggleDebugMode?: () => void;
}

export const CreditsChip = React.memo(
  React.forwardRef<CreditsChipHandle, CreditsChipProps>(
    (
      {
        credits,
        inventoryCount,
        inventoryCapacity,
        backpackOpen,
        menuOpen,
        showFps,
        debugEnabled,
        initialFps,
        onToggleBackpack,
        onToggleMenu,
        onToggleDebugMode,
      },
      ref,
    ) => {
      const fpsTextRef = useRef<HTMLSpanElement | null>(null);
      const lastFpsNumRef = useRef<number>(-1);
      const tapCountRef = useRef<number>(0);
      const lastTapMsRef = useRef<number>(0);

      const handleSecretDebugTap = useCallback(() => {
        if (!onToggleDebugMode) return;
        const now = performance.now();
        if (now - lastTapMsRef.current > 600) {
          tapCountRef.current = 1;
        } else {
          tapCountRef.current += 1;
        }
        lastTapMsRef.current = now;
        if (tapCountRef.current >= 7) {
          tapCountRef.current = 0;
          lastTapMsRef.current = 0;
          onToggleDebugMode();
        }
      }, [onToggleDebugMode]);

      useImperativeHandle(ref, () => ({
        updateFps: (fps: number) => {
          if (fps !== lastFpsNumRef.current) {
            lastFpsNumRef.current = fps;
            if (fpsTextRef.current) {
              fpsTextRef.current.textContent = `${fps} FPS`;
            }
          }
        },
      }));

      return (
        <div className="pointer-events-auto flex flex-col items-end gap-1">
          <div className="flex items-center gap-1.5">
            {/* Compact Credits & Backpack block */}
            <div className="hud-panel flex items-center overflow-hidden">
              <div
                className="min-h-[44px] px-2.5 flex items-center gap-1.5 text-xs font-mono-tabular text-[var(--hud-amber-bright)] border-r border-[var(--hud-border-subtle)] whitespace-nowrap"
                title="Créditos disponíveis"
              >
                <Coins className="w-3.5 h-3.5 text-[var(--hud-amber)] shrink-0" aria-hidden="true" />
                <span className="font-semibold">{credits}</span>
              </div>

              <button
                type="button"
                onClick={onToggleBackpack}
                className={`min-h-[44px] px-2.5 text-xs font-mono-tabular flex items-center gap-1.5 whitespace-nowrap cursor-pointer transition-colors hud-focus ${
                  backpackOpen
                    ? 'bg-[var(--hud-amber)] text-[#050812] font-bold'
                    : 'text-slate-200 hover:bg-[var(--hud-panel-elevated)]'
                }`}
                aria-label="Abrir mochila e carga"
                aria-expanded={backpackOpen}
                title="Mochila (B)"
              >
                <Backpack
                  className={`w-3.5 h-3.5 shrink-0 ${
                    backpackOpen ? 'text-[#050812]' : 'text-[var(--hud-amber)]'
                  }`}
                  aria-hidden="true"
                />
                <span>
                  {inventoryCount}/{inventoryCapacity}
                </span>
              </button>
            </div>

            {/* Single Menu Button (☰) */}
            <button
              type="button"
              onClick={onToggleMenu}
              className={`hud-btn w-[44px] h-[44px] flex items-center justify-center shrink-0 cursor-pointer ${
                menuOpen ? 'hud-btn-active-amber' : ''
              }`}
              aria-label="Abrir menu de pausa"
              aria-expanded={menuOpen}
              title="Menu (Esc / H)"
            >
              <Menu className="w-5 h-5" aria-hidden="true" />
            </button>
          </div>

          {/* FPS badge (controlled by showFps, stays visible outside debug) OR invisible 7-tap touch target */}
          {showFps ? (
            <button
              type="button"
              onClick={handleSecretDebugTap}
              className="hud-panel-subtle px-2 py-1 text-[10px] font-mono-tabular text-slate-300 flex items-center gap-1.5 whitespace-nowrap cursor-pointer select-none hud-focus"
              title="FPS médio (~1s) · Toque 7x para alternar debug"
            >
              <span ref={fpsTextRef}>{initialFps} FPS</span>
              {debugEnabled && (
                <span className="text-[9px] font-bold tracking-wider text-[var(--hud-amber-bright)]">
                  DEBUG
                </span>
              )}
            </button>
          ) : (
            onToggleDebugMode && (
              <button
                type="button"
                onClick={handleSecretDebugTap}
                className="w-[44px] h-[28px] opacity-0 cursor-default select-none"
                aria-label="Alternar modo debug (7 toques)"
                tabIndex={-1}
              />
            )
          )}
        </div>
      );
    },
  ),
);

CreditsChip.displayName = 'CreditsChip';
