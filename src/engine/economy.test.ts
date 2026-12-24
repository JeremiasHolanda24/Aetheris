import { describe, expect, it } from 'vitest';
import {
  generateMissionOffers,
  getArmorDamageMultiplier,
  getDiscountedCost,
  getDynamicResourcePrice,
  getEngineMultiplier,
  getInventoryCapacity,
  getMaxFuel,
  getReputationDiscountRate,
  getReputationLevel,
  getReputationNextThreshold,
  getReputationSellMultiplier,
  getServicePointCost,
  getSonarRange,
  INVENTORY_CAPACITY,
  MAX_FUEL,
  MAX_REPUTATION_LEVEL,
  MISSION_OFFER_COUNT,
  PlayerUpgrades,
  REPUTATION_THRESHOLDS,
  RESOURCE_ORDER,
  RESOURCES,
  SONAR_BASE_RANGE,
  UPGRADE_DEFS,
} from './economy';

function makeUpgrades(overrides: Partial<PlayerUpgrades> = {}): PlayerUpgrades {
  return {
    tankLevel: 0,
    hullLevel: 0,
    cargoLevel: 0,
    turboLevel: 0,
    engineLevel: 0,
    collectorLevel: 0,
    sonarLevel: 0,
    ...overrides,
  };
}

describe('economy.ts', () => {
  describe('getDynamicResourcePrice', () => {
    it('returns positive bounded prices, is deterministic, and varies across market hours', () => {
      for (const id of RESOURCE_ORDER) {
        const base = RESOURCES[id].baseValue;
        const seenPrices = new Set<number>();
        const first = getDynamicResourcePrice(id, 42, 0);
        const repeat = getDynamicResourcePrice(id, 42, 0);
        expect(repeat).toEqual(first);

        for (let hour = 0; hour < 48; hour++) {
          const quote = getDynamicResourcePrice(id, hour, 0);
          expect(Number.isFinite(quote.price)).toBe(true);
          expect(quote.price).toBeGreaterThanOrEqual(1);
          expect(quote.baseValue).toBe(base);
          // ±20% market range rounded with floor 1
          expect(quote.price).toBeGreaterThanOrEqual(Math.max(1, Math.round(base * 0.8)));
          expect(quote.price).toBeLessThanOrEqual(Math.round(base * 1.2));
          expect(quote.pctDelta).toBeGreaterThanOrEqual(-25);
          expect(quote.pctDelta).toBeLessThanOrEqual(25);
          seenPrices.add(quote.price);
        }
        expect(seenPrices.size).toBeGreaterThan(1);
      }
    });

    it('never decreases price when reputation level increases', () => {
      for (const id of RESOURCE_ORDER) {
        let prevPrice = getDynamicResourcePrice(id, 100, 0).price;
        for (let lvl = 1; lvl <= MAX_REPUTATION_LEVEL; lvl++) {
          const cur = getDynamicResourcePrice(id, 100, lvl).price;
          expect(cur).toBeGreaterThanOrEqual(prevPrice);
          prevPrice = cur;
        }
      }
    });
  });

  describe('reputation', () => {
    it('maps exact threshold boundaries including below zero and above max', () => {
      const cases: ReadonlyArray<[number, number]> = [
        [-10, 0],
        [0, 0],
        [29, 0],
        [30, 1],
        [79, 1],
        [80, 2],
        [149, 2],
        [150, 3],
        [249, 3],
        [250, 4],
        [9999, MAX_REPUTATION_LEVEL],
      ];
      for (const [points, expectedLevel] of cases) {
        expect(getReputationLevel(points)).toBe(expectedLevel);
      }
    });

    it('returns the next threshold below max and null at max level', () => {
      for (let lvl = 0; lvl < MAX_REPUTATION_LEVEL; lvl++) {
        expect(getReputationNextThreshold(lvl)).toBe(REPUTATION_THRESHOLDS[lvl + 1]);
      }
      expect(getReputationNextThreshold(MAX_REPUTATION_LEVEL)).toBeNull();
      expect(getReputationNextThreshold(MAX_REPUTATION_LEVEL + 5)).toBeNull();
    });

    it('has non-negative strictly increasing discount rate and sell multiplier', () => {
      let prevDiscount = getReputationDiscountRate(0);
      let prevSell = getReputationSellMultiplier(0);
      expect(prevDiscount).toBeGreaterThanOrEqual(0);
      expect(prevSell).toBeGreaterThanOrEqual(1);

      for (let lvl = 1; lvl <= MAX_REPUTATION_LEVEL; lvl++) {
        const discount = getReputationDiscountRate(lvl);
        const sell = getReputationSellMultiplier(lvl);
        expect(discount).toBeGreaterThan(prevDiscount);
        expect(sell).toBeGreaterThan(prevSell);
        expect(discount).toBeLessThan(1);
        prevDiscount = discount;
        prevSell = sell;
      }
      expect(getReputationDiscountRate(99)).toBe(prevDiscount);
      expect(getReputationSellMultiplier(99)).toBe(prevSell);
    });
  });

  describe('discounts and service costs', () => {
    it('keeps getDiscountedCost and getServicePointCost non-negative and monotonic with reputation', () => {
      expect(getDiscountedCost(0, 0)).toBe(0);
      expect(getDiscountedCost(-50, 2)).toBe(0);

      for (const baseCost of [1, 10, 150, 1200]) {
        let prev = getDiscountedCost(baseCost, 0);
        for (let lvl = 1; lvl <= MAX_REPUTATION_LEVEL; lvl++) {
          const cur = getDiscountedCost(baseCost, lvl);
          expect(cur).toBeGreaterThanOrEqual(1);
          expect(cur).toBeLessThanOrEqual(prev);
          prev = cur;
        }
      }

      for (const baseRate of [1, 2, 5]) {
        let prev = getServicePointCost(baseRate, 0);
        for (let lvl = 1; lvl <= MAX_REPUTATION_LEVEL; lvl++) {
          const cur = getServicePointCost(baseRate, lvl);
          expect(cur).toBeGreaterThanOrEqual(0.5);
          expect(cur).toBeLessThanOrEqual(prev);
          prev = cur;
        }
      }
    });
  });

  describe('upgrades', () => {
    it('matches base values at level 0 and scales monotonically without NaN', () => {
      const base = makeUpgrades();
      expect(getMaxFuel(base)).toBe(MAX_FUEL);
      expect(getInventoryCapacity(base)).toBe(INVENTORY_CAPACITY);
      expect(getEngineMultiplier(base)).toBe(1);
      expect(getArmorDamageMultiplier(base)).toBe(1);
      expect(getSonarRange(base)).toBe(SONAR_BASE_RANGE);

      for (let lvl = 1; lvl <= UPGRADE_DEFS.tankLevel.maxLevel; lvl++) {
        const cur = makeUpgrades({ tankLevel: lvl });
        const prev = makeUpgrades({ tankLevel: lvl - 1 });
        expect(Number.isFinite(getMaxFuel(cur))).toBe(true);
        expect(getMaxFuel(cur)).toBeGreaterThan(getMaxFuel(prev));
        expect(getInventoryCapacity(cur)).toBeGreaterThan(getInventoryCapacity(prev));
      }

      for (let lvl = 1; lvl <= UPGRADE_DEFS.engineLevel.maxLevel; lvl++) {
        const cur = makeUpgrades({ engineLevel: lvl });
        const prev = makeUpgrades({ engineLevel: lvl - 1 });
        expect(Number.isFinite(getEngineMultiplier(cur))).toBe(true);
        expect(getEngineMultiplier(cur)).toBeGreaterThan(getEngineMultiplier(prev));
      }

      for (let lvl = 1; lvl <= UPGRADE_DEFS.hullLevel.maxLevel; lvl++) {
        const cur = makeUpgrades({ hullLevel: lvl });
        const prev = makeUpgrades({ hullLevel: lvl - 1 });
        expect(Number.isFinite(getArmorDamageMultiplier(cur))).toBe(true);
        expect(getArmorDamageMultiplier(cur)).toBeLessThan(getArmorDamageMultiplier(prev));
        expect(getArmorDamageMultiplier(cur)).toBeGreaterThanOrEqual(0.1);
      }

      for (let lvl = 1; lvl <= UPGRADE_DEFS.sonarLevel.maxLevel; lvl++) {
        const cur = makeUpgrades({ sonarLevel: lvl });
        const prev = makeUpgrades({ sonarLevel: lvl - 1 });
        expect(Number.isFinite(getSonarRange(cur))).toBe(true);
        expect(getSonarRange(cur)).toBeGreaterThan(getSonarRange(prev));
      }
    });
  });

  describe('generateMissionOffers', () => {
    it('is deterministic per seed, returns MISSION_OFFER_COUNT unique valid missions with positive rewards', () => {
      const candidates = [
        { poiId: 10, sectorLabel: 'Setor Norte' },
        { poiId: 22, sectorLabel: 'Setor Sul' },
      ];
      const first = generateMissionOffers(12345, candidates);
      const second = generateMissionOffers(12345, candidates);
      expect(second).toEqual(first);
      expect(first).toHaveLength(MISSION_OFFER_COUNT);

      const ids = new Set<string>();
      const validTypes = new Set(['collect', 'explore', 'beacon']);
      for (const m of first) {
        expect(validTypes.has(m.type)).toBe(true);
        expect(ids.has(m.id)).toBe(false);
        ids.add(m.id);
        expect(m.rewardCredits).toBeGreaterThan(0);
        expect(m.rewardRep).toBeGreaterThan(0);
        expect(m.targetCount).toBeGreaterThan(0);
      }

      // Fallback when no explore candidates exist
      const fallback = generateMissionOffers(12345, []);
      expect(fallback).toHaveLength(MISSION_OFFER_COUNT);
      expect(new Set(fallback.map((m) => m.id)).size).toBe(MISSION_OFFER_COUNT);
      for (const m of fallback) {
        expect(validTypes.has(m.type)).toBe(true);
        expect(m.rewardCredits).toBeGreaterThan(0);
        expect(m.rewardRep).toBeGreaterThan(0);
      }
    });
  });
});
