import React from 'react';
import {
  Backpack,
  Coins,
  Fuel,
  Shield,
  Sparkles,
  Wrench,
  X,
} from 'lucide-react';
import {
  CRYSTAL_FUEL_REFILL,
  CURRENCY_NAME,
  RESOURCE_ORDER,
  RESOURCES,
  ResourceId,
  SCRAP_HULL_REPAIR,
} from '../engine/economy';
import { PlayerStateSnapshot } from '../engine/playerState';
import { LandingState, PlayerMode } from '../types/simulation';

interface BackpackModalProps {
  open: boolean;
  player: PlayerStateSnapshot;
  playerMode: PlayerMode;
  landingState: LandingState;
  onClose: () => void;
  onSellResource: (id: ResourceId, amount?: number) => void;
  onSellAll: () => void;
  onUseCrystal: () => void;
  onRepairHull: () => void;
}

export const BackpackModal: React.FC<BackpackModalProps> = React.memo(
  ({
    open,
    player,
    playerMode,
    landingState,
    onClose,
    onSellResource,
    onSellAll,
    onUseCrystal,
    onRepairHull,
  }) => {
    if (!open) return null;

    const totalSellValue = RESOURCE_ORDER.reduce(
      (sum, id) => sum + player.inventory[id] * RESOURCES[id].baseValue,
      0,
    );
    const fuelPct = Math.round(
      Math.min(100, Math.max(0, (player.fuel / player.maxFuel) * 100)),
    );
    const hullPct = Math.round(
      Math.min(100, Math.max(0, (player.hull / player.maxHull) * 100)),
    );
    const capacityPct = Math.round(
      Math.min(
        100,
        Math.max(0, (player.inventoryCount / player.inventoryCapacity) * 100),
      ),
    );

    const canRefuelContext =
      playerMode === 'ship' || landingState === 'landed';
    const canUseCrystal =
      canRefuelContext &&
      player.inventory.crystal > 0 &&
      player.fuel < player.maxFuel - 0.01;
    const canRepairHull =
      player.inventory.scrap > 0 && player.hull < player.maxHull - 0.01;

    return (
      <div
        className="fixed inset-0 z-40 flex items-center justify-center hud-modal-backdrop p-3 sm:p-5"
        style={{
          paddingLeft: 'max(0.75rem, env(safe-area-inset-left))',
          paddingRight: 'max(0.75rem, env(safe-area-inset-right))',
          paddingTop: 'max(0.75rem, env(safe-area-inset-top))',
          paddingBottom: 'max(0.75rem, env(safe-area-inset-bottom))',
        }}
        role="dialog"
        aria-modal="true"
        aria-label="Mochila e Carga da Nave"
        onClick={(e) => {
          if (e.target === e.currentTarget) onClose();
        }}
      >
        <div className="w-full max-w-lg max-h-[88dvh] overflow-y-auto hud-panel bg-[#0b1020]/94 p-4 sm:p-5 text-[var(--hud-text)]">
          {/* Header */}
          <div className="flex items-center justify-between gap-3 pb-3 border-b border-[var(--hud-border-subtle)]">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="w-10 h-10 rounded-[6px] bg-[var(--hud-amber)]/15 border border-[var(--hud-border-amber)] flex items-center justify-center text-[var(--hud-amber-bright)] shrink-0">
                <Backpack className="w-4 h-4" aria-hidden="true" />
              </div>
              <div className="min-w-0">
                <h2 className="hud-label text-sm sm:text-base font-bold text-slate-100 leading-tight truncate">
                  Mochila &amp; Carga
                </h2>
                <p className="text-[11px] text-[var(--hud-muted)] font-mono-tabular">
                  {player.inventoryCount} / {player.inventoryCapacity} itens armazenados
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <div className="min-h-[36px] px-2.5 py-1 rounded-[6px] bg-[#0b1020] border border-[var(--hud-border-amber)] flex items-center gap-1.5 text-xs font-mono-tabular">
                <Coins className="w-3.5 h-3.5 text-[var(--hud-amber)]" aria-hidden="true" />
                <span className="font-semibold text-[var(--hud-amber-bright)]">
                  {player.credits}
                </span>
                <span className="text-[var(--hud-muted)] text-[11px] hidden sm:inline">
                  {CURRENCY_NAME}
                </span>
              </div>
              <button
                type="button"
                onClick={onClose}
                className="hud-btn w-[44px] h-[44px] flex items-center justify-center text-slate-200 cursor-pointer"
                aria-label="Fechar mochila"
                title="Fechar (B)"
              >
                <X className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>
          </div>

          {/* Capacity progress bar */}
          <div className="mt-3">
            <div className="flex items-center justify-between text-[11px] font-mono-tabular text-[var(--hud-muted)] mb-1">
              <span>Capacidade da mochila</span>
              <span
                className={
                  player.inventoryCount >= player.inventoryCapacity
                    ? 'text-[var(--hud-amber-bright)] font-semibold'
                    : 'text-slate-300'
                }
              >
                {player.inventoryCount}/{player.inventoryCapacity}
              </span>
            </div>
            <div className="w-full h-2 rounded-[2px] bg-slate-400/20 overflow-hidden">
              <div
                className="h-full transition-[width] duration-150"
                style={{
                  width: `${capacityPct}%`,
                  backgroundColor:
                    player.inventoryCount >= player.inventoryCapacity
                      ? 'var(--hud-amber)'
                      : 'var(--hud-cyan)',
                }}
              />
            </div>
          </div>

          {/* Ship Fuel & Hull Maintenance */}
          <div className="mt-4 grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <div className="hud-panel-subtle p-3 flex flex-col gap-2">
              <div className="flex items-center justify-between text-xs">
                <span className="flex items-center gap-1.5 font-medium text-slate-200">
                  <Fuel className="w-3.5 h-3.5 text-[var(--hud-cyan)]" aria-hidden="true" />
                  <span>Combustível (Turbo)</span>
                </span>
                <span className="font-mono-tabular text-[var(--hud-cyan-bright)] font-semibold">
                  {fuelPct}%
                  {player.reserveMode && (
                    <span className="ml-1 text-[10px] text-[var(--hud-red-bright)]">
                      VAZIO
                    </span>
                  )}
                </span>
              </div>
              <div className="w-full h-2 rounded-[2px] bg-slate-400/20 overflow-hidden">
                <div
                  className="h-full"
                  style={{
                    width: `${fuelPct}%`,
                    backgroundColor: player.reserveMode
                      ? 'var(--hud-red)'
                      : fuelPct < 25
                        ? 'var(--hud-amber)'
                        : 'var(--hud-cyan)',
                  }}
                />
              </div>
              <button
                type="button"
                disabled={!canUseCrystal}
                onClick={onUseCrystal}
                className="hud-btn w-full px-3 text-xs font-medium border-[var(--hud-border)] text-[var(--hud-cyan-bright)] disabled:opacity-40 disabled:cursor-not-allowed flex items-center justify-center gap-1.5 cursor-pointer"
                title={
                  canRefuelContext
                    ? 'Consumir 1 Cristal Etéreo para recarregar combustível'
                    : 'Disponível na nave ou com a nave pousada'
                }
              >
                <Sparkles className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                <span>Usar cristal (+{CRYSTAL_FUEL_REFILL})</span>
              </button>
            </div>

            <div className="hud-panel-subtle p-3 flex flex-col gap-2">
              <div className="flex items-center justify-between text-xs">
                <span className="flex items-center gap-1.5 font-medium text-slate-200">
                  <Shield className="w-3.5 h-3.5 text-[var(--hud-green)]" aria-hidden="true" />
                  <span>Casco da Nave</span>
                </span>
                <span className="font-mono-tabular text-[var(--hud-green)] font-semibold">
                  {hullPct}%
                </span>
              </div>
              <div className="w-full h-2 rounded-[2px] bg-slate-400/20 overflow-hidden">
                <div
                  className="h-full"
                  style={{
                    width: `${hullPct}%`,
                    backgroundColor:
                      hullPct < 35
                        ? 'var(--hud-red)'
                        : hullPct < 65
                          ? 'var(--hud-amber)'
                          : 'var(--hud-green)',
                  }}
                />
              </div>
              <button
                type="button"
                disabled={!canRepairHull}
                onClick={onRepairHull}
                className="hud-btn w-full px-3 text-xs font-medium border-[var(--hud-border-amber)] text-[var(--hud-amber-bright)] disabled:opacity-40 disabled:cursor-not-allowed flex items-center justify-center gap-1.5 cursor-pointer"
                title="Consumir 1 Sucata Metálica para reparar o casco"
              >
                <Wrench className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                <span>Reparar casco (+{SCRAP_HULL_REPAIR})</span>
              </button>
            </div>
          </div>

          {/* Resource Rows */}
          <div className="mt-4 flex flex-col gap-2">
            {RESOURCE_ORDER.map((id) => {
              const def = RESOURCES[id];
              const count = player.inventory[id];
              const stackValue = count * def.baseValue;
              return (
                <div
                  key={id}
                  className="hud-panel-subtle px-3 py-2.5 flex flex-wrap items-center justify-between gap-2"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <span
                      className="w-3 h-3 rounded-[2px] shrink-0 border border-white/25"
                      style={{ backgroundColor: def.color }}
                    />
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="text-xs sm:text-sm font-medium text-slate-100 truncate">
                          {def.name}
                        </span>
                        <span className="text-[11px] font-mono-tabular text-[var(--hud-muted)]">
                          {def.baseValue} cr/un
                        </span>
                      </div>
                      <p className="text-[11px] text-[var(--hud-muted)] truncate max-w-[260px]">
                        {def.description}
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0">
                    <span className="min-h-[36px] px-2.5 rounded-[6px] bg-[#070a14] border border-[var(--hud-border-subtle)] text-xs font-mono-tabular text-slate-100 min-w-[38px] flex items-center justify-center">
                      {count}
                    </span>
                    <button
                      type="button"
                      disabled={count <= 0}
                      onClick={() => onSellResource(id, 1)}
                      className="hud-btn px-3 text-xs font-medium disabled:opacity-35 disabled:cursor-not-allowed cursor-pointer"
                    >
                      Vender 1
                    </button>
                    <button
                      type="button"
                      disabled={count <= 0}
                      onClick={() => onSellResource(id)}
                      className="hud-btn px-3 text-xs font-semibold border-[var(--hud-border-amber)] text-[var(--hud-amber-bright)] disabled:opacity-35 disabled:cursor-not-allowed font-mono-tabular cursor-pointer"
                    >
                      +{stackValue}
                    </button>
                  </div>
                </div>
              );
            })}
          </div>

          {/* Footer */}
          <div className="mt-4 pt-3 border-t border-[var(--hud-border-subtle)] flex flex-wrap items-center justify-between gap-3">
            <span className="text-xs text-[var(--hud-muted)] font-mono-tabular">
              Valor da carga:{' '}
              <strong className="text-[var(--hud-amber-bright)] font-semibold">
                {totalSellValue} {CURRENCY_NAME}
              </strong>
            </span>
            <button
              type="button"
              disabled={player.inventoryCount <= 0}
              onClick={onSellAll}
              className="hud-btn hud-btn-active-amber px-4 text-xs hud-label disabled:opacity-40 disabled:cursor-not-allowed flex items-center gap-1.5 cursor-pointer"
            >
              <Coins className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              <span>Vender tudo (+{totalSellValue})</span>
            </button>
          </div>
        </div>
      </div>
    );
  },
);

BackpackModal.displayName = 'BackpackModal';
