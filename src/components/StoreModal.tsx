import React, { useEffect, useState } from 'react';
import {
  ArrowUpRight,
  Award,
  CheckCircle2,
  ClipboardList,
  Coins,
  Compass,
  Fuel,
  Package,
  Radio,
  Shield,
  Sparkles,
  Store,
  Trash2,
  Wrench,
  X,
} from 'lucide-react';
import {
  CURRENCY_NAME,
  getCurrentMarketHour,
  getDiscountedCost,
  getDynamicResourcePrice,
  getServicePointCost,
  MAX_ACTIVE_MISSIONS,
  REFUEL_CREDIT_PER_POINT,
  REPAIR_CREDIT_PER_POINT,
  REPUTATION_THRESHOLDS,
  RESOURCE_ORDER,
  RESOURCES,
  ResourceId,
  StationMission,
  UPGRADE_DEFS,
  UPGRADE_ORDER,
  UpgradeId,
} from '../engine/economy';
import {
  computeServiceQuote,
  PlayerStateSnapshot,
} from '../engine/playerState';

export type StoreTab = 'sell' | 'upgrades' | 'dispatch' | 'services';

interface StoreModalProps {
  open: boolean;
  initialTab?: StoreTab;
  player: PlayerStateSnapshot;
  missionOffers: StationMission[];
  onClose: () => void;
  onSellResource: (id: ResourceId, amount?: number) => void;
  onSellAll: () => void;
  onBuyUpgrade: (id: UpgradeId) => void;
  onBuyRefuel: () => void;
  onBuyRepair: () => void;
  onAcceptMission: (offer: StationMission) => void;
  onTurnInMission: (missionId: string) => void;
  onAbandonMission: (missionId: string) => void;
}

export const StoreModal: React.FC<StoreModalProps> = React.memo(
  ({
    open,
    initialTab = 'sell',
    player,
    missionOffers,
    onClose,
    onSellResource,
    onSellAll,
    onBuyUpgrade,
    onBuyRefuel,
    onBuyRepair,
    onAcceptMission,
    onTurnInMission,
    onAbandonMission,
  }) => {
    const [activeTab, setActiveTab] = useState<StoreTab>(initialTab);

    useEffect(() => {
      if (open) {
        setActiveTab(initialTab);
      }
    }, [open, initialTab]);

    if (!open) return null;

    const repLevel = player.reputationLevel;
    const sellBonusPct = repLevel * 4;
    const discountPct = repLevel * 3;
    const curFloorPts = REPUTATION_THRESHOLDS[repLevel] ?? 0;
    const nextThreshold = player.reputationNextPoints;
    const repProgressPct =
      nextThreshold === null
        ? 100
        : Math.round(
            Math.min(
              100,
              Math.max(
                0,
                ((player.reputationPoints - curFloorPts) /
                  Math.max(1, nextThreshold - curFloorPts)) *
                  100,
              ),
            ),
          );

    const marketHour = getCurrentMarketHour();
    const totalSellValue = RESOURCE_ORDER.reduce((sum, id) => {
      const { price } = getDynamicResourcePrice(id, marketHour, repLevel);
      return sum + player.inventory[id] * price;
    }, 0);

    const fuelPct = Math.round(
      Math.min(100, Math.max(0, (player.fuel / Math.max(player.maxFuel, 1)) * 100)),
    );
    const hullPct = Math.round(
      Math.min(100, Math.max(0, (player.hull / Math.max(player.maxHull, 1)) * 100)),
    );
    const capacityPct = Math.round(
      Math.min(
        100,
        Math.max(
          0,
          (player.inventoryCount / Math.max(player.inventoryCapacity, 1)) * 100,
        ),
      ),
    );

    const missingFuel = Math.max(0, Math.ceil(player.maxFuel - player.fuel));
    const fuelQuote = computeServiceQuote(
      missingFuel,
      REFUEL_CREDIT_PER_POINT,
      repLevel,
      player.credits,
    );
    const fuelPointRate = getServicePointCost(REFUEL_CREDIT_PER_POINT, repLevel);
    const minOneFuelCost = getDiscountedCost(REFUEL_CREDIT_PER_POINT, repLevel);

    const missingHull = Math.max(0, Math.ceil(player.maxHull - player.hull));
    const hullQuote = computeServiceQuote(
      missingHull,
      REPAIR_CREDIT_PER_POINT,
      repLevel,
      player.credits,
    );
    const hullPointRate = getServicePointCost(REPAIR_CREDIT_PER_POINT, repLevel);
    const minOneHullCost = getDiscountedCost(REPAIR_CREDIT_PER_POINT, repLevel);

    const completedSet = new Set(player.completedOfferIds);
    const atMissionLimit = player.activeMissions.length >= MAX_ACTIVE_MISSIONS;

    return (
      <div
        className="fixed inset-0 z-40 flex items-center justify-center hud-modal-backdrop sm:p-5"
        style={{
          paddingLeft: 'env(safe-area-inset-left)',
          paddingRight: 'env(safe-area-inset-right)',
          paddingTop: 'env(safe-area-inset-top)',
          paddingBottom: 'env(safe-area-inset-bottom)',
        }}
        role="dialog"
        aria-modal="true"
        aria-label="Terminal da Estação Aetheris-9"
        onClick={(e) => {
          if (e.target === e.currentTarget) onClose();
        }}
      >
        <div className="w-full h-full sm:h-auto sm:max-h-[90dvh] sm:max-w-2xl overflow-y-auto hud-panel bg-[#0b1020]/94 border-0 sm:border sm:border-[var(--hud-border)] rounded-none sm:rounded-[6px] p-4 sm:p-5 text-[var(--hud-text)] flex flex-col">
          {/* Header */}
          <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-[var(--hud-border-subtle)] shrink-0">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="w-10 h-10 rounded-[6px] bg-violet-500/15 border border-violet-400/40 flex items-center justify-center text-violet-300 shrink-0">
                <Store className="w-4 h-4" aria-hidden="true" />
              </div>
              <div className="min-w-0">
                <h2 className="hud-label text-sm sm:text-base font-bold text-slate-100 leading-tight truncate">
                  Saguão Comercial — Aetheris-9
                </h2>
                <p className="text-[11px] text-[var(--hud-cyan-bright)] truncate">
                  Rede de Quiosques · Cotação e contratos da hora
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2 shrink-0 flex-wrap">
              {/* Reputation badge + progress */}
              <div
                className="hud-panel-subtle px-2.5 py-1.5 flex flex-col gap-1 min-w-[128px] border-[var(--hud-border)]"
                title={`Reputação Nv. ${repLevel}: +${sellBonusPct}% na venda e -${discountPct}% na Oficina e Serviços`}
              >
                <div className="flex items-center justify-between gap-2 text-[11px] font-mono-tabular leading-none">
                  <span className="flex items-center gap-1 text-[var(--hud-cyan-bright)] font-semibold">
                    <Award className="w-3 h-3 shrink-0" aria-hidden="true" />
                    <span>
                      {player.reputationTitle} (Nv.{repLevel})
                    </span>
                  </span>
                  <span className="text-[var(--hud-muted)] text-[10px]">
                    {nextThreshold === null
                      ? 'Máx'
                      : `${player.reputationPoints}/${nextThreshold}`}
                  </span>
                </div>
                <div className="w-full h-1 rounded-[2px] bg-slate-400/20 overflow-hidden">
                  <div
                    className="h-full transition-[width] duration-150"
                    style={{
                      width: `${repProgressPct}%`,
                      backgroundColor: 'var(--hud-cyan)',
                    }}
                  />
                </div>
              </div>

              {/* Credits */}
              <div className="min-h-[44px] px-2.5 rounded-[6px] bg-[#0b1020] border border-[var(--hud-border-amber)] flex items-center gap-1.5 text-xs font-mono-tabular">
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
                className="hud-btn px-3 flex items-center justify-center gap-1.5 text-xs font-medium text-slate-200 cursor-pointer"
                aria-label="Sair da loja"
                title="Sair (ESC)"
              >
                <X className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span>Sair</span>
              </button>
            </div>
          </div>

          {/* 4 Tabs */}
          <div className="mt-3 grid grid-cols-2 sm:grid-cols-4 gap-1.5 shrink-0">
            {(
              [
                { id: 'sell', label: 'Vender' },
                { id: 'upgrades', label: 'Melhorias' },
                {
                  id: 'dispatch',
                  label:
                    player.activeMissions.length > 0
                      ? `Despacho (${player.activeMissions.length})`
                      : 'Despacho',
                },
                { id: 'services', label: 'Serviços' },
              ] as Array<{ id: StoreTab; label: string }>
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={`hud-btn px-2 text-xs hud-label cursor-pointer truncate ${
                  activeTab === tab.id
                    ? 'hud-btn-active-cyan'
                    : 'text-slate-300'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          {/* Tab Body */}
          <div className="mt-3 flex-1 overflow-y-auto pr-0.5">
            {activeTab === 'sell' && (
              <div className="flex flex-col gap-3">
                {/* Capacity bar + rep bonus banner */}
                <div>
                  <div className="flex items-center justify-between text-[11px] font-mono-tabular text-[var(--hud-muted)] mb-1">
                    <span>
                      Mercador Zylos · Carga da nave / mochila
                      {sellBonusPct > 0 && (
                        <strong className="ml-1.5 text-[var(--hud-green)] font-medium">
                          (+{sellBonusPct}% rep)
                        </strong>
                      )}
                    </span>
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
                  <div className="w-full h-1.5 rounded-[2px] bg-slate-400/20 overflow-hidden">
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

                {/* Resource rows */}
                <div className="flex flex-col gap-2">
                  {RESOURCE_ORDER.map((id) => {
                    const def = RESOURCES[id];
                    const count = player.inventory[id];
                    const { price, pctDelta } = getDynamicResourcePrice(
                      id,
                      marketHour,
                      repLevel,
                    );
                    const stackValue = count * price;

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
                            <div className="flex items-center gap-2 flex-wrap">
                              <span className="text-xs sm:text-sm font-medium text-slate-100">
                                {def.name}
                              </span>
                              <span className="text-[11px] font-mono-tabular text-[var(--hud-amber-bright)] font-semibold">
                                {price} cr/un
                              </span>
                              {pctDelta !== 0 && (
                                <span
                                  className={`text-[10px] font-mono-tabular font-semibold px-1.5 py-0.5 rounded-[4px] border ${
                                    pctDelta > 0
                                      ? 'bg-[#071610] text-[var(--hud-green)] border-[var(--hud-border-green)]'
                                      : 'bg-[#1a090d] text-[var(--hud-red-bright)] border-[var(--hud-border-red)]'
                                  }`}
                                >
                                  {pctDelta > 0
                                    ? `▲ +${pctDelta}%`
                                    : `▼ ${pctDelta}%`}
                                </span>
                              )}
                            </div>
                            <p className="text-[11px] text-[var(--hud-muted)] truncate max-w-[300px]">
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

                {/* Sell all footer */}
                <div className="pt-3 border-t border-[var(--hud-border-subtle)] flex flex-wrap items-center justify-between gap-3">
                  <span className="text-xs text-[var(--hud-muted)] font-mono-tabular">
                    Valor total na estação:{' '}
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
            )}

            {activeTab === 'upgrades' && (
              <div className="flex flex-col gap-2.5">
                {discountPct > 0 && (
                  <div className="hud-panel-subtle px-3 py-2 border-[var(--hud-border-green)] text-[11px] text-[var(--hud-green)] font-mono-tabular">
                    Oficina da Engenheira Vex · Desconto de reputação ativo: -{discountPct}%
                  </div>
                )}
                {UPGRADE_ORDER.map((id) => {
                  const def = UPGRADE_DEFS[id];
                  const level = player.upgrades[id];
                  const isMax = level >= def.maxLevel;
                  const baseCost = isMax ? 0 : def.costs[level];
                  const nextCost = isMax
                    ? 0
                    : getDiscountedCost(baseCost, repLevel);
                  const canAfford = !isMax && player.credits >= nextCost;
                  const missingCredits = Math.max(0, nextCost - player.credits);

                  return (
                    <div
                      key={id}
                      className="hud-panel-subtle p-3 flex flex-wrap items-center justify-between gap-3"
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2">
                          <Sparkles className="w-3.5 h-3.5 text-[var(--hud-cyan)] shrink-0" aria-hidden="true" />
                          <span className="text-xs sm:text-sm font-semibold text-slate-100">
                            {def.name}
                          </span>
                          <span className="text-[11px] font-mono-tabular text-[var(--hud-cyan-bright)]">
                            Nv. {level}/{def.maxLevel}
                          </span>
                        </div>
                        <p className="mt-0.5 text-[11px] text-[var(--hud-muted)]">
                          {def.description}
                        </p>
                        <div className="mt-2 flex items-center gap-1">
                          {Array.from({ length: def.maxLevel }).map((_, i) => (
                            <span
                              key={i}
                              className="h-1.5 w-6 rounded-[2px]"
                              style={{
                                backgroundColor:
                                  i < level
                                    ? 'var(--hud-cyan)'
                                    : 'rgba(148, 163, 184, 0.2)',
                              }}
                            />
                          ))}
                        </div>
                      </div>

                      <div className="shrink-0 flex flex-col items-end gap-1">
                        {isMax ? (
                          <span className="min-h-[36px] px-3 text-[11px] font-semibold hud-label rounded-[6px] bg-[#071610] text-[var(--hud-green)] border border-[var(--hud-border-green)] inline-flex items-center">
                            Máximo
                          </span>
                        ) : (
                          <>
                            <button
                              type="button"
                              disabled={!canAfford}
                              onClick={() => onBuyUpgrade(id)}
                              className={`hud-btn px-3.5 text-xs font-mono-tabular flex items-center gap-1.5 cursor-pointer ${
                                canAfford
                                  ? 'hud-btn-active-cyan'
                                  : 'text-[var(--hud-muted)] opacity-60 cursor-not-allowed'
                              }`}
                            >
                              <ArrowUpRight className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                              <span>
                                Comprar · {nextCost} cr
                                {nextCost < baseCost && (
                                  <span className="ml-1 text-[10px] opacity-75 line-through">
                                    {baseCost}
                                  </span>
                                )}
                              </span>
                            </button>
                            {!canAfford && (
                              <span className="text-[10px] font-mono-tabular text-[var(--hud-amber-bright)]">
                                Faltam {missingCredits} cr
                              </span>
                            )}
                          </>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            {activeTab === 'dispatch' && (
              <div className="flex flex-col gap-4">
                {/* Active Missions */}
                <div className="flex flex-col gap-2">
                  <div className="flex items-center justify-between text-xs">
                    <span className="hud-label font-semibold text-slate-200 flex items-center gap-1.5">
                      <ClipboardList className="w-3.5 h-3.5 text-[var(--hud-amber)]" aria-hidden="true" />
                      <span>Contratos Ativos</span>
                    </span>
                    <span className="font-mono-tabular text-[11px] text-[var(--hud-muted)]">
                      {player.activeMissions.length}/{MAX_ACTIVE_MISSIONS}
                    </span>
                  </div>

                  {player.activeMissions.length === 0 ? (
                    <div className="hud-panel-subtle px-3 py-3 text-xs text-[var(--hud-muted)]">
                      Nenhum contrato ativo. Aceite até {MAX_ACTIVE_MISSIONS} missões
                      abaixo para ganhar {CURRENCY_NAME} e Reputação.
                    </div>
                  ) : (
                    player.activeMissions.map((m) => {
                      const curHave =
                        m.type === 'collect' && m.resourceId
                          ? player.inventory[m.resourceId]
                          : m.type === 'explore'
                            ? m.visited
                              ? 1
                              : 0
                            : m.progress;
                      const readyToTurnIn =
                        (m.type === 'collect' && curHave >= m.targetCount) ||
                        (m.type === 'explore' && m.visited);
                      const pct = Math.round(
                        Math.min(1, curHave / Math.max(1, m.targetCount)) * 100,
                      );

                      return (
                        <div
                          key={m.id}
                          className={`hud-panel-subtle p-3 flex flex-col gap-2 ${
                            readyToTurnIn
                              ? 'border-[var(--hud-border-green)]'
                              : 'border-[var(--hud-border-amber)]'
                          }`}
                        >
                          <div className="flex flex-wrap items-start justify-between gap-2">
                            <div className="min-w-0 flex-1">
                              <div className="flex items-center gap-1.5 flex-wrap">
                                {m.type === 'collect' ? (
                                  <Package className="w-3.5 h-3.5 text-[var(--hud-cyan)] shrink-0" aria-hidden="true" />
                                ) : m.type === 'explore' ? (
                                  <Compass className="w-3.5 h-3.5 text-[var(--hud-amber)] shrink-0" aria-hidden="true" />
                                ) : (
                                  <Radio className="w-3.5 h-3.5 text-violet-400 shrink-0" aria-hidden="true" />
                                )}
                                <span className="text-xs sm:text-sm font-semibold text-slate-100">
                                  {m.title}
                                </span>
                                <span className="text-[10px] font-mono-tabular px-1.5 py-0.5 rounded-[4px] bg-[var(--hud-amber)]/15 text-[var(--hud-amber-bright)] border border-[var(--hud-border-amber)]">
                                  +{m.rewardCredits} Cr · +{m.rewardRep} Rep
                                </span>
                              </div>
                              <p className="mt-0.5 text-[11px] text-[var(--hud-muted)]">
                                {m.description}
                              </p>
                            </div>

                            <div className="flex items-center gap-1.5 shrink-0">
                              {readyToTurnIn ? (
                                <button
                                  type="button"
                                  onClick={() => onTurnInMission(m.id)}
                                  className="hud-btn hud-btn-active-green px-3 text-xs flex items-center gap-1.5 cursor-pointer"
                                >
                                  <CheckCircle2 className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                                  <span>Entregar</span>
                                </button>
                              ) : m.type === 'beacon' ? (
                                <span className="min-h-[36px] px-2.5 text-[10px] font-mono-tabular rounded-[6px] bg-[#070a14] text-slate-300 border border-[var(--hud-border-subtle)] inline-flex items-center">
                                  Pago na captura
                                </span>
                              ) : null}
                              <button
                                type="button"
                                onClick={() => onAbandonMission(m.id)}
                                className="hud-btn hud-btn-danger px-3 text-xs font-medium flex items-center gap-1.5 cursor-pointer"
                                title="Abandonar missão"
                              >
                                <Trash2 className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                                <span>Abandonar</span>
                              </button>
                            </div>
                          </div>

                          <div className="flex items-center gap-2">
                            <div className="flex-1 h-1.5 rounded-[2px] bg-slate-400/20 overflow-hidden">
                              <div
                                className="h-full transition-[width] duration-150"
                                style={{
                                  width: `${pct}%`,
                                  backgroundColor: readyToTurnIn
                                    ? 'var(--hud-green)'
                                    : 'var(--hud-amber)',
                                }}
                              />
                            </div>
                            <span className="text-[11px] font-mono-tabular text-slate-300 shrink-0">
                              {m.type === 'explore'
                                ? m.visited
                                  ? 'Visitado (1/1)'
                                  : 'Pendente (0/1)'
                                : `${Math.min(m.targetCount, curHave)}/${m.targetCount}`}
                            </span>
                          </div>
                        </div>
                      );
                    })
                  )}
                </div>

                {/* Hourly Offers */}
                <div className="flex flex-col gap-2 pt-3 border-t border-[var(--hud-border-subtle)]">
                  <div className="flex items-center justify-between text-xs">
                    <span className="hud-label font-semibold text-slate-200">
                      Ofertas da Hora (Despacho)
                    </span>
                    <span className="text-[11px] text-[var(--hud-muted)]">
                      Renova a cada hora
                    </span>
                  </div>

                  {missionOffers.map((offer) => {
                    const alreadyTaken = completedSet.has(offer.id);
                    const disabled = alreadyTaken || atMissionLimit;

                    return (
                      <div
                        key={offer.id}
                        className="hud-panel-subtle p-3 flex flex-wrap items-center justify-between gap-3"
                      >
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            {offer.type === 'collect' ? (
                              <Package className="w-3.5 h-3.5 text-[var(--hud-cyan)] shrink-0" aria-hidden="true" />
                            ) : offer.type === 'explore' ? (
                              <Compass className="w-3.5 h-3.5 text-[var(--hud-amber)] shrink-0" aria-hidden="true" />
                            ) : (
                              <Radio className="w-3.5 h-3.5 text-violet-400 shrink-0" aria-hidden="true" />
                            )}
                            <span className="text-xs sm:text-sm font-semibold text-slate-100">
                              {offer.title}
                            </span>
                            <span className="text-[10px] font-mono-tabular px-1.5 py-0.5 rounded-[4px] bg-[#071610] text-[var(--hud-green)] border border-[var(--hud-border-green)]">
                              +{offer.rewardCredits} Cr · +{offer.rewardRep} Rep
                            </span>
                          </div>
                          <p className="mt-0.5 text-[11px] text-[var(--hud-muted)]">
                            {offer.description}
                          </p>
                        </div>

                        <div className="shrink-0">
                          {alreadyTaken ? (
                            <span className="min-h-[36px] px-3 text-[11px] font-medium rounded-[6px] bg-[#070a14] text-[var(--hud-muted)] border border-[var(--hud-border-subtle)] inline-flex items-center">
                              Já aceita
                            </span>
                          ) : (
                            <button
                              type="button"
                              disabled={disabled}
                              onClick={() => onAcceptMission(offer)}
                              className={`hud-btn px-4 text-xs hud-label cursor-pointer ${
                                !disabled
                                  ? 'hud-btn-active-cyan'
                                  : 'text-[var(--hud-muted)] opacity-60 cursor-not-allowed'
                              }`}
                            >
                              {atMissionLimit ? 'Limite 3/3' : 'Aceitar'}
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {activeTab === 'services' && (
              <div className="flex flex-col gap-3">
                {discountPct > 0 && (
                  <div className="hud-panel-subtle px-3 py-2 border-[var(--hud-border-green)] text-[11px] text-[var(--hud-green)] font-mono-tabular">
                    Desconto de reputação aplicado: -{discountPct}% nos serviços da estação
                  </div>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {/* Refuel card */}
                  <div className="hud-panel-subtle p-3.5 flex flex-col justify-between gap-3">
                    <div>
                      <div className="flex items-center justify-between text-xs">
                        <span className="flex items-center gap-1.5 font-semibold text-slate-100">
                          <Fuel className="w-4 h-4 text-[var(--hud-cyan)]" aria-hidden="true" />
                          <span>Reabastecer</span>
                        </span>
                        <span className="font-mono-tabular text-[var(--hud-cyan-bright)] font-semibold">
                          {Math.round(player.fuel)} / {player.maxFuel}
                        </span>
                      </div>
                      <div className="mt-2 w-full h-2 rounded-[2px] bg-slate-400/20 overflow-hidden">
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
                      <p className="mt-2 text-[11px] text-[var(--hud-muted)]">
                        Taxa da estação: {fuelPointRate} Crédito por ponto de
                        combustível.
                      </p>
                    </div>

                    <div className="flex flex-col gap-1">
                      <button
                        type="button"
                        disabled={!fuelQuote.canAffordAny}
                        onClick={onBuyRefuel}
                        className="hud-btn w-full px-3 text-xs font-semibold border-[var(--hud-border)] text-[var(--hud-cyan-bright)] disabled:opacity-45 disabled:cursor-not-allowed flex items-center justify-center gap-1.5 cursor-pointer font-mono-tabular"
                      >
                        <Fuel className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                        <span>
                          {fuelQuote.missingPoints <= 0
                            ? 'Tanque cheio'
                            : fuelQuote.partial
                              ? `Abastecer parcial +${fuelQuote.affordablePoints} (${fuelQuote.affordableCost} cr)`
                              : `Reabastecer (${fuelQuote.fullCost} cr)`}
                        </span>
                      </button>
                      {fuelQuote.missingPoints > 0 && !fuelQuote.canAffordAny && (
                        <span className="text-[10px] text-center font-mono-tabular text-[var(--hud-amber-bright)]">
                          Faltam {Math.max(1, minOneFuelCost - player.credits)} cr (completo: {fuelQuote.fullCost} cr)
                        </span>
                      )}
                    </div>
                  </div>

                  {/* Repair hull card */}
                  <div className="hud-panel-subtle p-3.5 flex flex-col justify-between gap-3">
                    <div>
                      <div className="flex items-center justify-between text-xs">
                        <span className="flex items-center gap-1.5 font-semibold text-slate-100">
                          <Shield className="w-4 h-4 text-[var(--hud-green)]" aria-hidden="true" />
                          <span>Reparar casco</span>
                        </span>
                        <span className="font-mono-tabular text-[var(--hud-green)] font-semibold">
                          {Math.round(player.hull)} / {player.maxHull}
                        </span>
                      </div>
                      <div className="mt-2 w-full h-2 rounded-[2px] bg-slate-400/20 overflow-hidden">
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
                      <p className="mt-2 text-[11px] text-[var(--hud-muted)]">
                        Taxa da estação: {hullPointRate} Créditos por ponto de
                        casco restaurado.
                      </p>
                    </div>

                    <div className="flex flex-col gap-1">
                      <button
                        type="button"
                        disabled={!hullQuote.canAffordAny}
                        onClick={onBuyRepair}
                        className="hud-btn w-full px-3 text-xs font-semibold border-[var(--hud-border-green)] text-[var(--hud-green)] disabled:opacity-45 disabled:cursor-not-allowed flex items-center justify-center gap-1.5 cursor-pointer font-mono-tabular"
                      >
                        <Wrench className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                        <span>
                          {hullQuote.missingPoints <= 0
                            ? 'Casco intacto'
                            : hullQuote.partial
                              ? `Reparar parcial +${hullQuote.affordablePoints}% (${hullQuote.affordableCost} cr)`
                              : `Reparar casco (${hullQuote.fullCost} cr)`}
                        </span>
                      </button>
                      {hullQuote.missingPoints > 0 && !hullQuote.canAffordAny && (
                        <span className="text-[10px] text-center font-mono-tabular text-[var(--hud-amber-bright)]">
                          Faltam {Math.max(1, minOneHullCost - player.credits)} cr (completo: {hullQuote.fullCost} cr)
                        </span>
                      )}
                    </div>
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    );
  },
);

StoreModal.displayName = 'StoreModal';
