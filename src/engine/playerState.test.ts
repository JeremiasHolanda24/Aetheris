import { describe, expect, it } from 'vitest';
import {
  CRYSTAL_FUEL_REFILL,
  getDiscountedCost,
  getInventoryCapacity,
  getMaxFuel,
  INVENTORY_CAPACITY,
  MAX_ACTIVE_MISSIONS,
  MAX_FUEL,
  MAX_HULL,
  RESOURCES,
  SCRAP_HULL_REPAIR,
  StationMission,
  UPGRADE_DEFS,
} from './economy';
import {
  PLAYER_STORAGE_KEY,
  PlayerState,
  SAVE_SCHEMA_VERSION,
} from './playerState';

function makeMission(overrides: Partial<StationMission> = {}): StationMission {
  return {
    id: overrides.id ?? 'm-test-0',
    offerIndex: overrides.offerIndex ?? 0,
    seed: overrides.seed ?? 1,
    type: overrides.type ?? 'collect',
    title: overrides.title ?? 'Missão de teste',
    description: overrides.description ?? 'Descrição',
    resourceId: overrides.resourceId,
    poiId: overrides.poiId,
    poiSectorLabel: overrides.poiSectorLabel,
    targetCount: overrides.targetCount ?? 3,
    progress: overrides.progress ?? 0,
    visited: overrides.visited ?? false,
    rewardCredits: overrides.rewardCredits ?? 120,
    rewardRep: overrides.rewardRep ?? 20,
  };
}

describe('playerState.ts', () => {
  it('starts with coherent initial state within valid bounds', () => {
    const state = new PlayerState();
    expect(state.credits).toBe(0);
    expect(state.fuel).toBeGreaterThanOrEqual(0);
    expect(state.fuel).toBeLessThanOrEqual(state.getMaxFuel());
    expect(state.hull).toBeGreaterThanOrEqual(0);
    expect(state.hull).toBeLessThanOrEqual(MAX_HULL);
    expect(state.getMaxFuel()).toBe(MAX_FUEL);
    expect(state.getCapacity()).toBe(INVENTORY_CAPACITY);
    expect(state.getInventoryCount()).toBe(0);
  });

  it('respects INVENTORY_CAPACITY on collection and rejects overflow', () => {
    const state = new PlayerState();
    const first = state.addResource('crystal', INVENTORY_CAPACITY - 5);
    expect(first).toEqual({ added: INVENTORY_CAPACITY - 5, overflow: 0, isFull: false });

    const partial = state.addResource('scrap', 10);
    expect(partial).toEqual({ added: 5, overflow: 5, isFull: true });
    expect(state.getInventoryCount()).toBe(INVENTORY_CAPACITY);

    const rejected = state.addResource('relic', 2);
    expect(rejected).toEqual({ added: 0, overflow: 2, isFull: true });
    expect(state.inventory.relic).toBe(0);
  });

  it('sells resources for the expected credits, removes stock, and never goes negative', () => {
    const state = new PlayerState();
    state.addResource('crystal', 4);
    state.addResource('fiber', 3);

    const soldPartial = state.sellResource('crystal', 2, false);
    expect(soldPartial).toEqual({
      sold: 2,
      earned: 2 * RESOURCES.crystal.baseValue,
    });
    expect(state.inventory.crystal).toBe(2);

    const oversell = state.sellResource('crystal', 99, false);
    expect(oversell).toEqual({
      sold: 2,
      earned: 2 * RESOURCES.crystal.baseValue,
    });
    expect(state.inventory.crystal).toBe(0);

    const soldEmpty = state.sellResource('crystal', 1, false);
    expect(soldEmpty).toEqual({ sold: 0, earned: 0 });
    expect(state.inventory.crystal).toBe(0);

    const expectedTotal =
      4 * RESOURCES.crystal.baseValue + 3 * RESOURCES.fiber.baseValue;
    const allRes = state.sellAllResources(false);
    expect(allRes).toEqual({
      soldTotal: 3,
      earned: 3 * RESOURCES.fiber.baseValue,
    });
    expect(state.credits).toBe(expectedTotal);
    expect(state.getInventoryCount()).toBe(0);
  });

  it('handles upgrade purchases: debits credits, increments level, rejects insufficient funds and max level', () => {
    const state = new PlayerState();
    const baseCost0 = UPGRADE_DEFS.tankLevel.costs[0];

    const noCredits = state.buyUpgrade('tankLevel');
    expect(noCredits.ok).toBe(false);
    expect(noCredits.reason).toBe('credits');
    expect(state.upgrades.tankLevel).toBe(0);

    state.addCredits(baseCost0);
    const bought = state.buyUpgrade('tankLevel');
    expect(bought.ok).toBe(true);
    expect(bought.level).toBe(1);
    expect(bought.cost).toBe(getDiscountedCost(baseCost0, 0));
    expect(state.credits).toBe(0);
    expect(state.getMaxFuel()).toBe(getMaxFuel(state.upgrades));
    expect(state.getCapacity()).toBe(getInventoryCapacity(state.upgrades));

    // Advance to max level and ensure further purchases fail with 'max'
    state.addCredits(10_000);
    while (state.upgrades.tankLevel < UPGRADE_DEFS.tankLevel.maxLevel) {
      expect(state.buyUpgrade('tankLevel').ok).toBe(true);
    }
    const atMax = state.buyUpgrade('tankLevel');
    expect(atMax.ok).toBe(false);
    expect(atMax.reason).toBe('max');
    expect(state.upgrades.tankLevel).toBe(UPGRADE_DEFS.tankLevel.maxLevel);
  });

  it('clamps fuel and hull strictly within [0, max] including after tank upgrades', () => {
    const state = new PlayerState();
    state.consumeFuel(9999, true, true);
    expect(state.fuel).toBe(0);
    expect(state.isReserveMode()).toBe(true);

    // Refill with crystal respects maxFuel
    state.addResource('crystal', 10);
    state.useCrystalForFuel();
    expect(state.fuel).toBe(CRYSTAL_FUEL_REFILL);
    for (let i = 0; i < 6; i++) state.useCrystalForFuel();
    expect(state.fuel).toBe(MAX_FUEL);

    // Upgrade tankLevel increases maxFuel and preserves upper clamp
    state.addCredits(UPGRADE_DEFS.tankLevel.costs[0]);
    state.buyUpgrade('tankLevel');
    expect(state.fuel).toBeLessThanOrEqual(state.getMaxFuel());
    state.fuel = state.getMaxFuel() - 5;
    state.addResource('crystal', 2);
    state.useCrystalForFuel();
    expect(state.fuel).toBe(state.getMaxFuel());

    // Hull damage & scrap repair clamp to [0, MAX_HULL]
    const dmg = state.applyHullDamage(9999);
    expect(dmg.hull).toBe(0);
    expect(dmg.failed).toBe(true);

    state.addResource('scrap', 10);
    state.repairHullWithScrap();
    expect(state.hull).toBe(SCRAP_HULL_REPAIR);
    for (let i = 0; i < 10; i++) state.repairHullWithScrap();
    expect(state.hull).toBe(MAX_HULL);
  });

  it('enforces mission limit, abandon, and turn-in rewards & reputation', () => {
    const state = new PlayerState();
    const m1 = makeMission({ id: 'm1', type: 'collect', resourceId: 'crystal', targetCount: 2, rewardCredits: 100, rewardRep: 35 });
    const m2 = makeMission({ id: 'm2', type: 'explore', poiId: 7, rewardCredits: 200, rewardRep: 15 });
    const m3 = makeMission({ id: 'm3', type: 'beacon', targetCount: 2, rewardCredits: 150, rewardRep: 10 });
    const m4 = makeMission({ id: 'm4', type: 'beacon', targetCount: 1 });

    expect(state.acceptMission(m1).ok).toBe(true);
    expect(state.acceptMission(m2).ok).toBe(true);
    expect(state.acceptMission(m3).ok).toBe(true);
    expect(state.activeMissions).toHaveLength(MAX_ACTIVE_MISSIONS);

    const overLimit = state.acceptMission(m4);
    expect(overLimit).toEqual({ ok: false, reason: 'limit' });

    expect(state.abandonMission('m3')).toBe(true);
    expect(state.abandonMission('does-not-exist')).toBe(false);
    expect(state.activeMissions).toHaveLength(MAX_ACTIVE_MISSIONS - 1);

    // Collect mission cannot be turned in without items
    expect(state.turnInMission('m1').ok).toBe(false);
    state.addResource('crystal', 2);
    const turnedIn = state.turnInMission('m1');
    expect(turnedIn.ok).toBe(true);
    expect(turnedIn.leveledUp).toBe(true);
    expect(state.inventory.crystal).toBe(0);
    expect(state.credits).toBe(100);
    expect(state.reputationPoints).toBe(35);

    // Explore mission requires visiting POI first
    expect(state.turnInMission('m2').ok).toBe(false);
    expect(state.markExplorePoiVisited(7)?.id).toBe('m2');
    expect(state.turnInMission('m2').ok).toBe(true);
    expect(state.credits).toBe(300);
    expect(state.reputationPoints).toBe(50);
  });

  it('round-trips save/load identically and recovers cleanly from corrupted or unknown schema versions', () => {
    const state = new PlayerState();
    state.addCredits(420);
    state.addResource('crystal', 3);
    state.addResource('relic', 1);
    state.addReputation(45);
    state.buyUpgrade('sonarLevel');
    state.fuel = 67.5;
    state.hull = 82.25;
    state.markStationDiscovered();
    state.acceptMission(
      makeMission({ id: 'm-persist', type: 'explore', poiId: 9, targetCount: 1, seed: state.missionRefreshSeed }),
    );
    state.save();

    const reloaded = new PlayerState();
    expect(reloaded.createSnapshot()).toEqual(state.createSnapshot());

    // Corrupted JSON falls back to initial defaults without throwing
    localStorage.setItem(PLAYER_STORAGE_KEY, '{not valid json');
    const fromCorrupt = new PlayerState();
    expect(fromCorrupt.credits).toBe(0);
    expect(fromCorrupt.fuel).toBe(MAX_FUEL);
    expect(fromCorrupt.hull).toBe(MAX_HULL);
    expect(fromCorrupt.getInventoryCount()).toBe(0);

    // Unknown schema version falls back to initial defaults
    localStorage.setItem(
      PLAYER_STORAGE_KEY,
      JSON.stringify({ version: SAVE_SCHEMA_VERSION + 99, credits: 99999 }),
    );
    const fromUnknownVer = new PlayerState();
    expect(fromUnknownVer.credits).toBe(0);
    expect(fromUnknownVer.fuel).toBe(MAX_FUEL);
    expect(fromUnknownVer.hull).toBe(MAX_HULL);
  });

  it('records scanned species uniquely, persists them, and loads legacy saves safely', () => {
    const state = new PlayerState();
    expect(state.recordScannedSpecies('conifer')).toBe(true);
    expect(state.recordScannedSpecies('conifer')).toBe(false);
    expect(state.recordScannedSpecies('rock')).toBe(true);
    expect(state.hasScannedSpecies('conifer')).toBe(true);
    expect(state.hasScannedSpecies('mushroom')).toBe(false);
    expect(state.getScannedSpeciesCount()).toBe(2);
    state.save();

    const reloaded = new PlayerState();
    expect(reloaded.scannedSpecies).toEqual(['conifer', 'rock']);

    // Older save missing scannedSpecies loads cleanly with empty list
    localStorage.setItem(
      PLAYER_STORAGE_KEY,
      JSON.stringify({
        version: SAVE_SCHEMA_VERSION,
        credits: 50,
        fuel: MAX_FUEL,
        hull: MAX_HULL,
      }),
    );
    const legacy = new PlayerState();
    expect(legacy.credits).toBe(50);
    expect(legacy.scannedSpecies).toEqual([]);
  });
});
