export interface HudToastEvent {
  text: string;
  tone: 'info' | 'warn' | 'danger' | 'success';
  durationMs?: number;
  icon?: 'sonar';
}
import {
  CRYSTAL_FUEL_REFILL,
  generateMissionOffers,
  REPUTATION_TITLES,
  ResourceId,
  RESOURCES,
  SCRAP_HULL_REPAIR,
  StationMission,
  UPGRADE_DEFS,
  UpgradeId,
} from './economy';
import { PlayerState } from './playerState';
import { PoiManager } from './PoiManager';
import { SoundEngine } from './SoundEngine';

export interface EconomyActionsContext {
  playerState: PlayerState;
  poiManager: PoiManager;
  soundEngine: SoundEngine;
  emitToast: (event: HudToastEvent) => void;
  emitTelemetry: () => void;
  emitFuelHullIfChanged: () => void;
  clearReserveToast: () => void;
  canRefuelInField: () => boolean;
  triggerHullDamageFeedback: () => void;
  handleHullFailure: () => void;
  resetWorldForNewGame: () => void;
}

export function sellResourceAction(
  ctx: EconomyActionsContext,
  id: ResourceId,
  amount?: number,
): void {
  const res = ctx.playerState.sellResource(id, amount);
  if (res.sold > 0) {
    ctx.soundEngine.playCollect('crystal');
    ctx.emitToast({
      text: `Vendido ${res.sold}× ${RESOURCES[id].name} (+${res.earned} Créditos)`,
      tone: 'success',
    });
    ctx.emitTelemetry();
  }
}

export function sellAllResourcesAction(ctx: EconomyActionsContext): void {
  const res = ctx.playerState.sellAllResources();
  if (res.soldTotal > 0) {
    ctx.soundEngine.playCollect('ruin');
    ctx.emitToast({
      text: `Carga vendida: +${res.earned} Créditos (${res.soldTotal} itens)`,
      tone: 'success',
    });
    ctx.emitTelemetry();
  }
}

export function sellResourceAtStationAction(
  ctx: EconomyActionsContext,
  id: ResourceId,
  amount?: number,
): void {
  const res = ctx.playerState.sellResource(id, amount, true);
  if (res.sold > 0) {
    ctx.soundEngine.playTradeSell();
    ctx.emitToast({
      text: `Vendido ${res.sold}× ${RESOURCES[id].name} (+${res.earned} Créditos)`,
      tone: 'success',
    });
    ctx.emitTelemetry();
  }
}

export function sellAllResourcesAtStationAction(
  ctx: EconomyActionsContext,
): void {
  const res = ctx.playerState.sellAllResources(true);
  if (res.soldTotal > 0) {
    ctx.soundEngine.playTradeSell();
    ctx.emitToast({
      text: `Carga vendida na estação: +${res.earned} Créditos (${res.soldTotal} itens)`,
      tone: 'success',
    });
    ctx.emitTelemetry();
  }
}

export function buyUpgradeAction(
  ctx: EconomyActionsContext,
  id: UpgradeId,
): void {
  const res = ctx.playerState.buyUpgrade(id);
  if (res.ok) {
    ctx.soundEngine.playTradeBuy();
    ctx.emitToast({
      text: `${UPGRADE_DEFS[id].name} Nv. ${res.level} instalado (-${res.cost} Créditos)`,
      tone: 'success',
    });
    ctx.emitFuelHullIfChanged();
    ctx.emitTelemetry();
  } else if (res.reason === 'credits') {
    ctx.emitToast({
      text: 'Créditos insuficientes',
      tone: 'warn',
    });
  }
}

export function buyRefuelServiceAction(ctx: EconomyActionsContext): void {
  const res = ctx.playerState.buyRefuelService();
  if (res.ok) {
    ctx.clearReserveToast();
    ctx.soundEngine.playTradeBuy();
    ctx.emitToast({
      text: res.partial
        ? `Abastecimento parcial (+${res.gained} comb., -${res.cost} Créditos)`
        : `Tanque cheio (+${res.gained} comb., -${res.cost} Créditos)`,
      tone: 'success',
    });
    ctx.emitFuelHullIfChanged();
    ctx.emitTelemetry();
  } else if (ctx.playerState.fuel < ctx.playerState.getMaxFuel() - 0.5) {
    ctx.emitToast({
      text: 'Créditos insuficientes para abastecer',
      tone: 'warn',
    });
  }
}

export function buyRepairServiceAction(ctx: EconomyActionsContext): void {
  const res = ctx.playerState.buyRepairService();
  if (res.ok) {
    ctx.soundEngine.playTradeBuy();
    ctx.emitToast({
      text: res.partial
        ? `Reparo parcial (+${res.repaired}% casco, -${res.cost} Créditos)`
        : `Casco restaurado (+${res.repaired}%, -${res.cost} Créditos)`,
      tone: 'success',
    });
    ctx.emitFuelHullIfChanged();
    ctx.emitTelemetry();
  } else if (ctx.playerState.hull < 99.5) {
    ctx.emitToast({
      text: 'Créditos insuficientes para reparar',
      tone: 'warn',
    });
  }
}

export function useCrystalForFuelAction(ctx: EconomyActionsContext): void {
  if (!ctx.canRefuelInField()) {
    ctx.emitToast({
      text: 'Aproxime ou pouse a nave para reabastecer',
      tone: 'warn',
    });
    return;
  }
  const res = ctx.playerState.useCrystalForFuel();
  if (res.ok) {
    ctx.clearReserveToast();
    ctx.soundEngine.playCollect('crystal');
    ctx.emitToast({
      text: `Combustível recarregado (+${res.gained || CRYSTAL_FUEL_REFILL})`,
      tone: 'success',
    });
    ctx.emitFuelHullIfChanged();
    ctx.emitTelemetry();
  }
}

export function repairHullWithScrapAction(ctx: EconomyActionsContext): void {
  const res = ctx.playerState.repairHullWithScrap();
  if (res.ok) {
    ctx.soundEngine.playCollect('wreck');
    ctx.emitToast({
      text: `Casco reparado (+${res.repaired || SCRAP_HULL_REPAIR}%)`,
      tone: 'success',
    });
    ctx.emitFuelHullIfChanged();
    ctx.emitTelemetry();
  }
}

export function resetNewGameAction(
  ctx: EconomyActionsContext,
  showToast = true,
): void {
  ctx.playerState.resetNewGame();
  ctx.poiManager.resetAllPois();
  ctx.resetWorldForNewGame();
  if (showToast) {
    ctx.emitToast({
      text: 'Novo jogo iniciado · Progresso zerado',
      tone: 'info',
    });
  }
  ctx.emitFuelHullIfChanged();
  ctx.emitTelemetry();
}

export function debugAddCreditsAction(
  ctx: EconomyActionsContext,
  amount = 100,
): void {
  ctx.playerState.addCredits(amount);
  ctx.emitToast({
    text: `+${amount} Créditos adicionados (diagnóstico)`,
    tone: 'info',
  });
  ctx.emitTelemetry();
}

export function debugFillInventoryAction(ctx: EconomyActionsContext): void {
  const added = ctx.playerState.fillInventoryDebug();
  const cap = ctx.playerState.getCapacity();
  ctx.emitToast({
    text:
      added > 0
        ? `Inventário preenchido (+${added} itens)`
        : `Inventário já está cheio (${cap}/${cap})`,
    tone: added > 0 ? 'info' : 'warn',
  });
  ctx.emitTelemetry();
}

export function getMissionOffersAction(
  ctx: EconomyActionsContext,
): StationMission[] {
  ctx.playerState.syncMissionHour();
  const hints = ctx.poiManager.getPlanetRuinHints();
  return generateMissionOffers(ctx.playerState.missionRefreshSeed, hints);
}

export function acceptMissionAction(
  ctx: EconomyActionsContext,
  offer: StationMission,
): void {
  const res = ctx.playerState.acceptMission(offer);
  if (res.ok) {
    ctx.soundEngine.playMissionAccepted();
    ctx.emitToast({
      text: `Missão aceita: ${offer.title}`,
      tone: 'info',
    });
    ctx.emitTelemetry();
  } else if (res.reason === 'limit') {
    ctx.emitToast({
      text: 'Limite de 3 missões ativas atingido',
      tone: 'warn',
    });
  }
}

export function abandonMissionAction(
  ctx: EconomyActionsContext,
  missionId: string,
): void {
  if (ctx.playerState.abandonMission(missionId)) {
    ctx.emitToast({
      text: 'Missão abandonada',
      tone: 'info',
    });
    ctx.emitTelemetry();
  }
}

export function turnInMissionAction(
  ctx: EconomyActionsContext,
  missionId: string,
): void {
  const res = ctx.playerState.turnInMission(missionId);
  if (res.ok && res.mission) {
    ctx.soundEngine.playMissionCompleted();
    ctx.emitToast({
      text: `Missão entregue: +${res.mission.rewardCredits} Cr · +${res.mission.rewardRep} Rep`,
      tone: 'success',
    });
    if (res.leveledUp && res.newLevel !== undefined) {
      ctx.emitToast({
        text: `Reputação elevada: ${REPUTATION_TITLES[res.newLevel]}!`,
        tone: 'success',
      });
    }
    ctx.emitTelemetry();
  }
}

export function debugCompleteActiveMissionAction(
  ctx: EconomyActionsContext,
): void {
  const res = ctx.playerState.completeFirstActiveMissionDebug();
  if (res.ok && res.mission) {
    ctx.soundEngine.playMissionCompleted();
    ctx.emitToast({
      text: `Missão concluída (diagnóstico): +${res.mission.rewardCredits} Cr · +${res.mission.rewardRep} Rep`,
      tone: 'success',
    });
    if (res.leveledUp && res.newLevel !== undefined) {
      ctx.emitToast({
        text: `Reputação elevada: ${REPUTATION_TITLES[res.newLevel]}!`,
        tone: 'success',
      });
    }
    ctx.emitTelemetry();
  } else {
    ctx.emitToast({
      text: 'Nenhuma missão ativa para concluir',
      tone: 'warn',
    });
  }
}

export function debugDamageHullAction(ctx: EconomyActionsContext): void {
  ctx.triggerHullDamageFeedback();
  const res = ctx.playerState.applyHullDamage(30);
  if (res.failed) {
    ctx.handleHullFailure();
  } else {
    ctx.emitToast({
      text: `Dano de 30 aplicado ao casco (${Math.round(res.hull)}%)`,
      tone: 'warn',
    });
    ctx.emitFuelHullIfChanged();
    ctx.emitTelemetry();
  }
}
