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
        className="fixed inset-0 z-40 flex items-center justify-center bg-[#05050d]/88 sm:p-5"
        role="dialog"
        aria-modal="true"
        aria-label="Terminal da Estação Aetheris-9"
        onClick={(e) => {
          if (e.target === e.currentTarget) onClose();
        }}
      >
        <div className="w-full h-full sm:h-auto sm:max-h-[90dvh] sm:max-w-2xl overflow-y-auto bg-[#090c16] border-0 sm:border sm:border-white/15 rounded-none sm:rounded-xl p-4 sm:p-5 shadow-2xl text-slate-100 flex flex-col">
          {/* Header */}
          <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-white/10 shrink-0">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="w-9 h-9 rounded-lg bg-violet-500/20 border border-violet-400/40 flex items-center justify-center text-violet-300 shrink-0">
                <Store className="w-4 h-4" />
              </div>
              <div className="min-w-0">
                <h2 className="font-display text-sm sm:text-base font-semibold text-slate-100 leading-tight truncate">
                  Saguão Comercial — Estação Aetheris-9
                </h2>
                <p className="text-[11px] text-teal-300/90 truncate">
                  Rede de Quiosques · Cotação e contratos da hora
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2 shrink-0 flex-wrap">
              {/* Reputation badge + progress */}
              <div
                className="px-2.5 py-1 rounded-lg bg-slate-900 border border-teal-400/30 flex flex-col gap-0.5 min-w-[120px]"
                title={`Reputação Nv. ${repLevel}: +${sellBonusPct}% na venda e -${discountPct}% na Oficina e Serviços`}
              >
                <div className="flex items-center justify-between gap-2 text-[11px] font-mono-tabular">
                  <span className="flex items-center gap-1 text-teal-300 font-semibold">
                    <Award className="w-3 h-3 shrink-0" />
                    <span>
                      {player.reputationTitle} (Nv.{repLevel})
                    </span>
                  </span>
                  <span className="text-slate-400 text-[10px]">
                    {nextThreshold === null
                      ? 'Máx'
                      : `${player.reputationPoints}/${nextThreshold}`}
                  </span>
                </div>
                <div className="w-full h-1 rounded-sm bg-slate-800 overflow-hidden">
                  <div
                    className="h-full bg-teal-400 transition-[width] duration-150"
                    style={{ width: `${repProgressPct}%` }}
                  />
                </div>
              </div>

              {/* Credits */}
              <div className="px-2.5 py-1.5 rounded-lg bg-slate-900 border border-amber-400/35 flex items-center gap-1.5 text-xs font-mono-tabular">
                <Coins className="w-3.5 h-3.5 text-amber-400" />
                <span className="font-semibold text-amber-300">
                  {player.credits}
                </span>
                <span className="text-slate-400 text-[11px] hidden sm:inline">
                  {CURRENCY_NAME}
                </span>
              </div>

              <button
                type="button"
                onClick={onClose}
                className="px-2.5 h-8 rounded-lg bg-slate-900 hover:bg-slate-800 border border-white/15 text-slate-200 hover:text-white flex items-center justify-center gap-1 text-xs font-medium transition-colors cursor-pointer"
                aria-label="Sair da loja"
                title="Sair (ESC)"
              >
                <X className="w-3.5 h-3.5" />
                <span>Sair</span>
              </button>
            </div>
          </div>

          {/* 4 Tabs */}
          <div className="mt-3 grid grid-cols-4 gap-1 bg-slate-900/90 p-1 rounded-lg border border-white/10 shrink-0">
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
                className={`px-2 py-1.5 text-xs font-semibold rounded-md transition-colors cursor-pointer truncate ${
                  activeTab === tab.id
                    ? 'bg-violet-500 text-white'
                    : 'text-slate-300 hover:text-white hover:bg-slate-800/80'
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
                  <div className="flex items-center justify-between text-[11px] font-mono-tabular text-slate-400 mb-1">
                    <span>
                      Mercador Zylos · Carga da nave / mochila
                      {sellBonusPct > 0 && (
                        <strong className="ml-1.5 text-teal-300 font-medium">
                          (+{sellBonusPct}% rep)
                        </strong>
                      )}
                    </span>
                    <span
                      className={
                        player.inventoryCount >= player.inventoryCapacity
                          ? 'text-amber-300 font-semibold'
                          : 'text-slate-300'
                      }
                    >
                      {player.inventoryCount}/{player.inventoryCapacity}
                    </span>
                  </div>
                  <div className="w-full h-1.5 rounded-sm bg-slate-800 overflow-hidden">
                    <div
                      className={`h-full transition-[width] duration-150 ${
                        player.inventoryCount >= player.inventoryCapacity
                          ? 'bg-amber-400'
                          : 'bg-cyan-400'
                      }`}
                      style={{ width: `${capacityPct}%` }}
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
                        className="bg-slate-900/75 border border-white/10 rounded-lg px-3 py-2.5 flex flex-wrap items-center justify-between gap-2"
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <span
                            className="w-3 h-3 rounded-sm shrink-0 border border-white/20"
                            style={{ backgroundColor: def.color }}
                          />
                          <div className="min-w-0">
                            <div className="flex items-center gap-2 flex-wrap">
                              <span className="text-xs sm:text-sm font-medium text-slate-100">
                                {def.name}
                              </span>
                              <span className="text-[11px] font-mono-tabular text-amber-300 font-semibold">
                                {price} cr/un
                              </span>
                              {pctDelta !== 0 && (
                                <span
                                  className={`text-[10px] font-mono-tabular font-semibold px-1.5 py-0.5 rounded ${
                                    pctDelta > 0
                                      ? 'bg-emerald-500/15 text-emerald-300 border border-emerald-400/30'
                                      : 'bg-rose-500/15 text-rose-300 border border-rose-400/30'
                                  }`}
                                >
                                  {pctDelta > 0
                                    ? `▲ +${pctDelta}%`
                                    : `▼ ${pctDelta}%`}
                                </span>
                              )}
                            </div>
                            <p className="text-[11px] text-slate-400 truncate max-w-[300px]">
                              {def.description}
                            </p>
                          </div>
                        </div>

                        <div className="flex items-center gap-1.5 shrink-0">
                          <span className="px-2 py-0.5 rounded bg-slate-950 border border-white/10 text-xs font-mono-tabular text-slate-100 min-w-[34px] text-center">
                            {count}
                          </span>
                          <button
                            type="button"
                            disabled={count <= 0}
                            onClick={() => onSellResource(id, 1)}
                            className="px-2.5 py-1.5 text-[11px] font-medium rounded-md border bg-slate-800 hover:bg-slate-700 text-slate-200 border-white/10 disabled:opacity-35 disabled:cursor-not-allowed transition-colors cursor-pointer"
                          >
                            Vender 1
                          </button>
                          <button
                            type="button"
                            disabled={count <= 0}
                            onClick={() => onSellResource(id)}
                            className="px-2.5 py-1.5 text-[11px] font-semibold rounded-md border bg-amber-500/15 hover:bg-amber-500/25 text-amber-200 border-amber-400/35 disabled:opacity-35 disabled:cursor-not-allowed transition-colors font-mono-tabular cursor-pointer"
                          >
                            Vender tudo (+{stackValue})
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>

                {/* Sell all footer */}
                <div className="pt-2 border-t border-white/10 flex items-center justify-between gap-3">
                  <span className="text-xs text-slate-400 font-mono-tabular">
                    Valor total na estação:{' '}
                    <strong className="text-amber-300 font-semibold">
                      {totalSellValue} {CURRENCY_NAME}
                    </strong>
                  </span>
                  <button
                    type="button"
                    disabled={player.inventoryCount <= 0}
                    onClick={onSellAll}
                    className="px-3.5 py-2 text-xs font-semibold rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 disabled:opacity-40 disabled:cursor-not-allowed transition-colors flex items-center gap-1.5 cursor-pointer"
                  >
                    <Coins className="w-3.5 h-3.5" />
                    <span>Vender tudo (+{totalSellValue})</span>
                  </button>
                </div>
              </div>
            )}

            {activeTab === 'upgrades' && (
              <div className="flex flex-col gap-2.5">
                {discountPct > 0 && (
                  <div className="px-3 py-1.5 rounded-lg bg-teal-500/10 border border-teal-400/25 text-[11px] text-teal-200 font-mono-tabular">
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
                      className="bg-slate-900/75 border border-white/10 rounded-lg p-3 flex flex-wrap items-center justify-between gap-3"
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2">
                          <Sparkles className="w-3.5 h-3.5 text-violet-400 shrink-0" />
                          <span className="text-xs sm:text-sm font-semibold text-slate-100">
                            {def.name}
                          </span>
                          <span className="text-[11px] font-mono-tabular text-violet-300">
                            Nv. {level}/{def.maxLevel}
                          </span>
                        </div>
                        <p className="mt-0.5 text-[11px] text-slate-400">
                          {def.description}
                        </p>
                        <div className="mt-2 flex items-center gap-1">
                          {Array.from({ length: def.maxLevel }).map((_, i) => (
                            <span
                              key={i}
                              className={`h-1.5 w-6 rounded-sm ${
                                i < level
                                  ? 'bg-violet-400'
                                  : 'bg-slate-800 border border-white/10'
                              }`}
                            />
                          ))}
                        </div>
                      </div>

                      <div className="shrink-0 flex flex-col items-end gap-1">
                        {isMax ? (
                          <span className="px-3 py-1.5 text-[11px] font-semibold rounded-md bg-emerald-500/15 text-emerald-300 border border-emerald-400/35 inline-block">
                            Máximo
                          </span>
                        ) : (
                          <>
                            <button
                              type="button"
                              disabled={!canAfford}
                              onClick={() => onBuyUpgrade(id)}
                              className={`px-3 py-1.5 text-xs font-semibold rounded-md border transition-colors flex items-center gap-1.5 font-mono-tabular cursor-pointer ${
                                canAfford
                                  ? 'bg-violet-500 hover:bg-violet-400 text-white border-violet-300'
                                  : 'bg-slate-800/80 text-slate-400 border-white/10 opacity-70 cursor-not-allowed'
                              }`}
                            >
                              <ArrowUpRight className="w-3.5 h-3.5" />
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
                              <span className="text-[10px] font-mono-tabular text-amber-300/90">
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
                    <span className="font-semibold text-slate-200 flex items-center gap-1.5">
                      <ClipboardList className="w-3.5 h-3.5 text-amber-400" />
                      <span>Contratos Ativos</span>
                    </span>
                    <span className="font-mono-tabular text-[11px] text-slate-400">
                      {player.activeMissions.length}/{MAX_ACTIVE_MISSIONS}
                    </span>
                  </div>

                  {player.activeMissions.length === 0 ? (
                    <div className="bg-slate-900/55 border border-white/10 rounded-lg px-3 py-3 text-xs text-slate-400">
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
                          className="bg-slate-900/80 border border-amber-400/25 rounded-lg p-3 flex flex-col gap-2"
                        >
                          <div className="flex flex-wrap items-start justify-between gap-2">
                            <div className="min-w-0 flex-1">
                              <div className="flex items-center gap-1.5 flex-wrap">
                                {m.type === 'collect' ? (
                                  <Package className="w-3.5 h-3.5 text-cyan-400 shrink-0" />
                                ) : m.type === 'explore' ? (
                                  <Compass className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                                ) : (
                                  <Radio className="w-3.5 h-3.5 text-violet-400 shrink-0" />
                                )}
                                <span className="text-xs sm:text-sm font-semibold text-slate-100">
                                  {m.title}
                                </span>
                                <span className="text-[10px] font-mono-tabular px-1.5 py-0.5 rounded bg-amber-500/15 text-amber-300 border border-amber-400/30">
                                  +{m.rewardCredits} Cr · +{m.rewardRep} Rep
                                </span>
                              </div>
                              <p className="mt-0.5 text-[11px] text-slate-400">
                                {m.description}
                              </p>
                            </div>

                            <div className="flex items-center gap-1.5 shrink-0">
                              {readyToTurnIn ? (
                                <button
                                  type="button"
                                  onClick={() => onTurnInMission(m.id)}
                                  className="px-2.5 py-1.5 text-[11px] font-semibold rounded-md bg-emerald-500 hover:bg-emerald-400 text-slate-950 flex items-center gap-1 cursor-pointer transition-colors"
                                >
                                  <CheckCircle2 className="w-3.5 h-3.5" />
                                  <span>Entregar</span>
                                </button>
                              ) : m.type === 'beacon' ? (
                                <span className="px-2 py-1 text-[10px] font-mono-tabular rounded bg-slate-800 text-slate-300 border border-white/10">
                                  Pago na captura
                                </span>
                              ) : null}
                              <button
                                type="button"
                                onClick={() => onAbandonMission(m.id)}
                                className="px-2 py-1.5 text-[11px] font-medium rounded-md bg-slate-800 hover:bg-rose-500/20 text-slate-300 hover:text-rose-200 border border-white/10 hover:border-rose-400/35 flex items-center gap-1 cursor-pointer transition-colors"
                                title="Abandonar missão"
                              >
                                <Trash2 className="w-3 h-3" />
                                <span>Abandonar</span>
                              </button>
                            </div>
                          </div>

                          <div className="flex items-center gap-2">
                            <div className="flex-1 h-1.5 rounded-sm bg-slate-800 overflow-hidden">
                              <div
                                className={`h-full transition-[width] duration-150 ${
                                  readyToTurnIn ? 'bg-emerald-400' : 'bg-amber-400'
                                }`}
                                style={{ width: `${pct}%` }}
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
                <div className="flex flex-col gap-2 pt-2 border-t border-white/10">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-semibold text-slate-200">
                      Ofertas da Hora (Painel de Despacho)
                    </span>
                    <span className="text-[11px] text-slate-400">
                      Renova a cada hora
                    </span>
                  </div>

                  {missionOffers.map((offer) => {
                    const alreadyTaken = completedSet.has(offer.id);
                    const disabled = alreadyTaken || atMissionLimit;

                    return (
                      <div
                        key={offer.id}
                        className="bg-slate-900/75 border border-white/10 rounded-lg p-3 flex flex-wrap items-center justify-between gap-3"
                      >
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            {offer.type === 'collect' ? (
                              <Package className="w-3.5 h-3.5 text-cyan-400 shrink-0" />
                            ) : offer.type === 'explore' ? (
                              <Compass className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                            ) : (
                              <Radio className="w-3.5 h-3.5 text-violet-400 shrink-0" />
                            )}
                            <span className="text-xs sm:text-sm font-semibold text-slate-100">
                              {offer.title}
                            </span>
                            <span className="text-[10px] font-mono-tabular px-1.5 py-0.5 rounded bg-teal-500/15 text-teal-300 border border-teal-400/30">
                              +{offer.rewardCredits} Cr · +{offer.rewardRep} Rep
                            </span>
                          </div>
                          <p className="mt-0.5 text-[11px] text-slate-400">
                            {offer.description}
                          </p>
                        </div>

                        <div className="shrink-0">
                          {alreadyTaken ? (
                            <span className="px-2.5 py-1.5 text-[11px] font-medium rounded-md bg-slate-800 text-slate-400 border border-white/10 inline-block">
                              Já aceita
                            </span>
                          ) : (
                            <button
                              type="button"
                              disabled={disabled}
                              onClick={() => onAcceptMission(offer)}
                              className={`px-3 py-1.5 text-xs font-semibold rounded-md border transition-colors cursor-pointer ${
                                !disabled
                                  ? 'bg-teal-500 hover:bg-teal-400 text-slate-950 border-teal-300'
                                  : 'bg-slate-800/80 text-slate-400 border-white/10 opacity-60 cursor-not-allowed'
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
                  <div className="px-3 py-1.5 rounded-lg bg-teal-500/10 border border-teal-400/25 text-[11px] text-teal-200 font-mono-tabular">
                    Desconto de reputação aplicado: -{discountPct}% nos serviços da estação
                  </div>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {/* Refuel card */}
                  <div className="bg-slate-900/75 border border-white/10 rounded-lg p-3.5 flex flex-col justify-between gap-3">
                    <div>
                      <div className="flex items-center justify-between text-xs">
                        <span className="flex items-center gap-1.5 font-semibold text-slate-100">
                          <Fuel className="w-4 h-4 text-cyan-400" />
                          <span>Reabastecer</span>
                        </span>
                        <span className="font-mono-tabular text-cyan-300 font-semibold">
                          {Math.round(player.fuel)} / {player.maxFuel}
                        </span>
                      </div>
                      <div className="mt-2 w-full h-2 rounded-sm bg-slate-800 overflow-hidden">
                        <div
                          className={`h-full ${
                            player.reserveMode
                              ? 'bg-rose-500'
                              : fuelPct < 25
                                ? 'bg-amber-400'
                                : 'bg-cyan-400'
                          }`}
                          style={{ width: `${fuelPct}%` }}
                        />
                      </div>
                      <p className="mt-2 text-[11px] text-slate-400">
                        Taxa da estação: {fuelPointRate} Crédito por ponto de
                        combustível.
                      </p>
                    </div>

                    <div className="flex flex-col gap-1">
                      <button
                        type="button"
                        disabled={!fuelQuote.canAffordAny}
                        onClick={onBuyRefuel}
                        className="w-full px-3 py-2 text-xs font-semibold rounded-lg border bg-cyan-500/20 hover:bg-cyan-500/30 text-cyan-200 border-cyan-400/45 disabled:opacity-45 disabled:cursor-not-allowed transition-colors flex items-center justify-center gap-1.5 cursor-pointer font-mono-tabular"
                      >
                        <Fuel className="w-3.5 h-3.5" />
                        <span>
                          {fuelQuote.missingPoints <= 0
                            ? 'Tanque cheio'
                            : fuelQuote.partial
                              ? `Abastecer parcial +${fuelQuote.affordablePoints} (${fuelQuote.affordableCost} cr)`
                              : `Reabastecer (${fuelQuote.fullCost} cr)`}
                        </span>
                      </button>
                      {fuelQuote.missingPoints > 0 && !fuelQuote.canAffordAny && (
                        <span className="text-[10px] text-center font-mono-tabular text-amber-300/90">
                          Faltam {Math.max(1, minOneFuelCost - player.credits)} cr (completo: {fuelQuote.fullCost} cr)
                        </span>
                      )}
                    </div>
                  </div>

                  {/* Repair hull card */}
                  <div className="bg-slate-900/75 border border-white/10 rounded-lg p-3.5 flex flex-col justify-between gap-3">
                    <div>
                      <div className="flex items-center justify-between text-xs">
                        <span className="flex items-center gap-1.5 font-semibold text-slate-100">
                          <Shield className="w-4 h-4 text-emerald-400" />
                          <span>Reparar casco</span>
                        </span>
                        <span className="font-mono-tabular text-emerald-300 font-semibold">
                          {Math.round(player.hull)} / {player.maxHull}
                        </span>
                      </div>
                      <div className="mt-2 w-full h-2 rounded-sm bg-slate-800 overflow-hidden">
                        <div
                          className={`h-full ${
                            hullPct < 35
                              ? 'bg-rose-500'
                              : hullPct < 65
                                ? 'bg-amber-400'
                                : 'bg-emerald-400'
                          }`}
                          style={{ width: `${hullPct}%` }}
                        />
                      </div>
                      <p className="mt-2 text-[11px] text-slate-400">
                        Taxa da estação: {hullPointRate} Créditos por ponto de
                        casco restaurado.
                      </p>
                    </div>

                    <div className="flex flex-col gap-1">
                      <button
                        type="button"
                        disabled={!hullQuote.canAffordAny}
                        onClick={onBuyRepair}
                        className="w-full px-3 py-2 text-xs font-semibold rounded-lg border bg-emerald-500/20 hover:bg-emerald-500/30 text-emerald-200 border-emerald-400/45 disabled:opacity-45 disabled:cursor-not-allowed transition-colors flex items-center justify-center gap-1.5 cursor-pointer font-mono-tabular"
                      >
                        <Wrench className="w-3.5 h-3.5" />
                        <span>
                          {hullQuote.missingPoints <= 0
                            ? 'Casco intacto'
                            : hullQuote.partial
                              ? `Reparar parcial +${hullQuote.affordablePoints}% (${hullQuote.affordableCost} cr)`
                              : `Reparar casco (${hullQuote.fullCost} cr)`}
                        </span>
                      </button>
                      {hullQuote.missingPoints > 0 && !hullQuote.canAffordAny && (
                        <span className="text-[10px] text-center font-mono-tabular text-amber-300/90">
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
