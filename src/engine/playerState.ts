import {
  CRYSTAL_FUEL_REFILL,
  FUEL_BURN_BOOST_PER_SEC,
  FUEL_BURN_THRUST_PER_SEC,
  getCurrentMarketHour,
  getDiscountedCost,
  getDynamicResourcePrice,
  getInventoryCapacity,
  getMaxFuel,
  getReputationLevel,
  getReputationNextThreshold,
  getReputationTitle,
  HULL_FAILURE_RESTORE,
  MAX_ACTIVE_MISSIONS,
  MAX_FUEL,
  MAX_HULL,
  PlayerUpgrades,
  REFUEL_CREDIT_PER_POINT,
  REPAIR_CREDIT_PER_POINT,
  RESOURCE_ORDER,
  RESOURCES,
  ResourceId,
  SCRAP_HULL_REPAIR,
  StationMission,
  UPGRADE_DEFS,
  UpgradeId,
} from './economy';

export const PLAYER_STORAGE_KEY = 'aetheris.player.v1';
export const SAVE_SCHEMA_VERSION = 2;

export interface ServiceQuote {
  missingPoints: number;
  baseFullCost: number;
  fullCost: number;
  affordablePoints: number;
  affordableCost: number;
  partial: boolean;
  canAffordAny: boolean;
  missingForFull: number;
}

export function computeServiceQuote(
  missingPoints: number,
  baseRate: number,
  reputationLevel: number,
  credits: number,
): ServiceQuote {
  const missing = Math.max(0, Math.ceil(missingPoints));
  if (missing <= 0) {
    return {
      missingPoints: 0,
      baseFullCost: 0,
      fullCost: 0,
      affordablePoints: 0,
      affordableCost: 0,
      partial: false,
      canAffordAny: false,
      missingForFull: 0,
    };
  }
  const baseFullCost = missing * baseRate;
  const fullCost = getDiscountedCost(baseFullCost, reputationLevel);
  if (credits >= fullCost) {
    return {
      missingPoints: missing,
      baseFullCost,
      fullCost,
      affordablePoints: missing,
      affordableCost: fullCost,
      partial: false,
      canAffordAny: true,
      missingForFull: 0,
    };
  }
  // Find max points N in [0..missing-1] whose discounted cost <= credits
  let bestPts = 0;
  let bestCost = 0;
  for (let n = missing - 1; n >= 1; n--) {
    const c = getDiscountedCost(n * baseRate, reputationLevel);
    if (c <= credits) {
      bestPts = n;
      bestCost = c;
      break;
    }
  }
  return {
    missingPoints: missing,
    baseFullCost,
    fullCost,
    affordablePoints: bestPts,
    affordableCost: bestCost,
    partial: bestPts > 0 && bestPts < missing,
    canAffordAny: bestPts > 0,
    missingForFull: Math.max(0, fullCost - credits),
  };
}

export interface PlayerStateSnapshot {
  credits: number;
  inventory: Record<ResourceId, number>;
  inventoryCount: number;
  inventoryCapacity: number;
  fuel: number;
  maxFuel: number;
  hull: number;
  maxHull: number;
  reserveMode: boolean;
  stationDiscovered: boolean;
  reputationPoints: number;
  reputationLevel: number;
  reputationTitle: string;
  reputationNextPoints: number | null;
  missionRefreshSeed: number;
  activeMissions: StationMission[];
  completedOfferIds: string[];
  scannedSpecies: string[];
  upgrades: PlayerUpgrades;
}

export interface SavedGameSummary {
  credits: number;
  fuel: number;
  maxFuel: number;
  hull: number;
  maxHull: number;
  inventoryCount: number;
  inventoryCapacity: number;
  upgradesCount: number;
  reputationTitle: string;
  stationDiscovered: boolean;
}

interface StoredPlayerPayload {
  version: number;
  credits: number;
  inventory: Record<ResourceId, number>;
  fuel: number;
  hull: number;
  stationDiscovered?: boolean;
  reputationPoints?: number;
  missionRefreshSeed?: number;
  activeMissions?: StationMission[];
  completedOfferIds?: string[];
  scannedSpecies?: string[];
  upgrades: PlayerUpgrades;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function clampNonNegInt(value: unknown, max: number): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return 0;
  return Math.max(0, Math.min(max, Math.floor(value)));
}

function clampFinite(value: unknown, min: number, max: number, fallback: number): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return fallback;
  return Math.max(min, Math.min(max, value));
}

function createEmptyInventory(): Record<ResourceId, number> {
  return {
    crystal: 0,
    scrap: 0,
    fiber: 0,
    relic: 0,
  };
}

function createDefaultUpgrades(): PlayerUpgrades {
  return {
    tankLevel: 0,
    hullLevel: 0,
    cargoLevel: 0,
    turboLevel: 0,
    engineLevel: 0,
    collectorLevel: 0,
    sonarLevel: 0,
  };
}

function sanitizeStoredMission(raw: unknown): StationMission | null {
  if (!isRecord(raw)) return null;
  const type = raw.type;
  if (type !== 'collect' && type !== 'explore' && type !== 'beacon') return null;
  if (typeof raw.id !== 'string' || typeof raw.title !== 'string') return null;

  const targetCount = clampNonNegInt(raw.targetCount, 999);
  if (targetCount <= 0) return null;

  const resId = raw.resourceId;
  const validRes =
    resId === 'crystal' || resId === 'scrap' || resId === 'fiber'
      ? resId
      : undefined;

  return {
    id: raw.id,
    offerIndex: clampNonNegInt(raw.offerIndex, 10),
    seed: clampNonNegInt(raw.seed, 999_999_999),
    type,
    title: raw.title,
    description: typeof raw.description === 'string' ? raw.description : '',
    resourceId: validRes,
    poiId:
      typeof raw.poiId === 'number' && Number.isFinite(raw.poiId)
        ? Math.floor(raw.poiId)
        : undefined,
    poiSectorLabel:
      typeof raw.poiSectorLabel === 'string' ? raw.poiSectorLabel : undefined,
    targetCount,
    progress: clampNonNegInt(raw.progress, targetCount),
    visited: Boolean(raw.visited),
    rewardCredits: clampNonNegInt(raw.rewardCredits, 100_000),
    rewardRep: clampNonNegInt(raw.rewardRep, 1000),
  };
}

export class PlayerState {
  public credits = 0;
  public readonly inventory: Record<ResourceId, number> = createEmptyInventory();
  public fuel = MAX_FUEL;
  public hull = MAX_HULL;
  public stationDiscovered = false;
  public reputationPoints = 0;
  public missionRefreshSeed = getCurrentMarketHour();
  public activeMissions: StationMission[] = [];
  public completedOfferIds: string[] = [];
  public scannedSpecies: string[] = [];
  public upgrades: PlayerUpgrades = createDefaultUpgrades();
  public dirty = false;

  private lastSaveMs = 0;
  private idleSaveHandle: number | null = null;
  private idleSaveIsRic = false;

  constructor() {
    this.load();
  }

  public getInventoryCount(): number {
    return (
      this.inventory.crystal +
      this.inventory.scrap +
      this.inventory.fiber +
      this.inventory.relic
    );
  }

  public getCapacity(): number {
    return getInventoryCapacity(this.upgrades);
  }

  public getMaxFuel(): number {
    return getMaxFuel(this.upgrades);
  }

  public getReputationLevel(): number {
    return getReputationLevel(this.reputationPoints);
  }

  public isReserveMode(): boolean {
    return this.fuel <= 0.001;
  }

  public markStationDiscovered(): boolean {
    if (this.stationDiscovered) return false;
    this.stationDiscovered = true;
    this.dirty = true;
    return true;
  }

  public hasScannedSpecies(speciesId: string): boolean {
    return this.scannedSpecies.includes(speciesId);
  }

  public recordScannedSpecies(speciesId: string): boolean {
    if (!speciesId || this.scannedSpecies.includes(speciesId)) return false;
    if (this.scannedSpecies.length >= 32) return false;
    this.scannedSpecies.push(speciesId);
    this.dirty = true;
    return true;
  }

  public getScannedSpeciesCount(): number {
    return this.scannedSpecies.length;
  }

  public addReputation(points: number): {
    oldLevel: number;
    newLevel: number;
    leveledUp: boolean;
  } {
    const delta = Math.max(0, Math.floor(points));
    const oldLevel = this.getReputationLevel();
    if (delta > 0) {
      this.reputationPoints += delta;
      this.dirty = true;
    }
    const newLevel = this.getReputationLevel();
    return {
      oldLevel,
      newLevel,
      leveledUp: newLevel > oldLevel,
    };
  }

  public syncMissionHour(currentHour = getCurrentMarketHour()): boolean {
    if (this.missionRefreshSeed === currentHour) return false;
    this.missionRefreshSeed = currentHour;
    this.completedOfferIds = [];
    this.dirty = true;
    return true;
  }

  public addResource(
    id: ResourceId,
    amount: number,
  ): { added: number; overflow: number; isFull: boolean } {
    const qty = Math.max(0, Math.floor(amount));
    const cap = this.getCapacity();
    const used = this.getInventoryCount();
    const space = Math.max(0, cap - used);
    if (space <= 0 || qty <= 0) {
      return { added: 0, overflow: qty, isFull: used >= cap };
    }
    const added = Math.min(qty, space);
    this.inventory[id] += added;
    const overflow = qty - added;
    this.dirty = true;
    return { added, overflow, isFull: used + added >= cap };
  }

  public sellResource(
    id: ResourceId,
    amount?: number,
    useDynamicPrice = false,
  ): { sold: number; earned: number } {
    const available = this.inventory[id];
    if (available <= 0) return { sold: 0, earned: 0 };
    const req = amount === undefined ? available : Math.max(0, Math.floor(amount));
    const sold = Math.min(available, req);
    if (sold <= 0) return { sold: 0, earned: 0 };
    const repLevel = this.getReputationLevel();
    const unitPrice = useDynamicPrice
      ? getDynamicResourcePrice(id, getCurrentMarketHour(), repLevel).price
      : RESOURCES[id].baseValue;
    const earned = sold * unitPrice;
    this.inventory[id] -= sold;
    this.credits += earned;
    this.dirty = true;
    return { sold, earned };
  }

  public sellAllResources(
    useDynamicPrice = false,
  ): { soldTotal: number; earned: number } {
    let soldTotal = 0;
    let earned = 0;
    const hour = useDynamicPrice ? getCurrentMarketHour() : 0;
    const repLevel = this.getReputationLevel();
    for (let i = 0; i < RESOURCE_ORDER.length; i++) {
      const id = RESOURCE_ORDER[i];
      const count = this.inventory[id];
      if (count > 0) {
        const unitPrice = useDynamicPrice
          ? getDynamicResourcePrice(id, hour, repLevel).price
          : RESOURCES[id].baseValue;
        soldTotal += count;
        earned += count * unitPrice;
        this.inventory[id] = 0;
      }
    }
    if (soldTotal > 0) {
      this.credits += earned;
      this.dirty = true;
    }
    return { soldTotal, earned };
  }

  public buyUpgrade(
    id: UpgradeId,
  ): {
    ok: boolean;
    reason?: 'max' | 'credits';
    level: number;
    cost: number;
    missingCredits: number;
  } {
    const def = UPGRADE_DEFS[id];
    const current = this.upgrades[id];
    if (current >= def.maxLevel) {
      return { ok: false, reason: 'max', level: current, cost: 0, missingCredits: 0 };
    }
    const baseCost = def.costs[current];
    const cost = getDiscountedCost(baseCost, this.getReputationLevel());
    if (this.credits < cost) {
      return {
        ok: false,
        reason: 'credits',
        level: current,
        cost,
        missingCredits: cost - this.credits,
      };
    }
    this.credits -= cost;
    this.upgrades[id] = current + 1;
    if (id === 'tankLevel') {
      this.fuel = Math.min(this.getMaxFuel(), this.fuel + 30);
    }
    this.dirty = true;
    return { ok: true, level: this.upgrades[id], cost, missingCredits: 0 };
  }

  public buyRefuelService(): {
    ok: boolean;
    gained: number;
    cost: number;
    partial: boolean;
    missingCredits: number;
  } {
    const maxFuel = this.getMaxFuel();
    const quote = computeServiceQuote(
      maxFuel - this.fuel,
      REFUEL_CREDIT_PER_POINT,
      this.getReputationLevel(),
      this.credits,
    );
    if (quote.missingPoints <= 0) {
      return { ok: false, gained: 0, cost: 0, partial: false, missingCredits: 0 };
    }
    if (!quote.canAffordAny) {
      return {
        ok: false,
        gained: 0,
        cost: quote.fullCost,
        partial: false,
        missingCredits: quote.missingForFull,
      };
    }
    const prev = this.fuel;
    this.credits -= quote.affordableCost;
    this.fuel = Math.min(maxFuel, this.fuel + quote.affordablePoints);
    this.dirty = true;
    return {
      ok: true,
      gained: Math.round(this.fuel - prev),
      cost: quote.affordableCost,
      partial: quote.partial,
      missingCredits: quote.partial ? quote.missingForFull : 0,
    };
  }

  public buyRepairService(): {
    ok: boolean;
    repaired: number;
    cost: number;
    partial: boolean;
    missingCredits: number;
  } {
    const quote = computeServiceQuote(
      MAX_HULL - this.hull,
      REPAIR_CREDIT_PER_POINT,
      this.getReputationLevel(),
      this.credits,
    );
    if (quote.missingPoints <= 0) {
      return { ok: false, repaired: 0, cost: 0, partial: false, missingCredits: 0 };
    }
    if (!quote.canAffordAny) {
      return {
        ok: false,
        repaired: 0,
        cost: quote.fullCost,
        partial: false,
        missingCredits: quote.missingForFull,
      };
    }
    const prev = this.hull;
    this.credits -= quote.affordableCost;
    this.hull = Math.min(MAX_HULL, this.hull + quote.affordablePoints);
    this.dirty = true;
    return {
      ok: true,
      repaired: Math.round(this.hull - prev),
      cost: quote.affordableCost,
      partial: quote.partial,
      missingCredits: quote.partial ? quote.missingForFull : 0,
    };
  }

  public acceptMission(
    offer: StationMission,
  ): { ok: boolean; reason?: 'limit' | 'duplicate' } {
    if (this.activeMissions.length >= MAX_ACTIVE_MISSIONS) {
      return { ok: false, reason: 'limit' };
    }
    if (
      this.activeMissions.some((m) => m.id === offer.id) ||
      this.completedOfferIds.includes(offer.id)
    ) {
      return { ok: false, reason: 'duplicate' };
    }
    this.activeMissions.push({
      ...offer,
      progress: 0,
      visited: false,
    });
    this.completedOfferIds.push(offer.id);
    this.dirty = true;
    return { ok: true };
  }

  public abandonMission(missionId: string): boolean {
    const idx = this.activeMissions.findIndex((m) => m.id === missionId);
    if (idx < 0) return false;
    this.activeMissions.splice(idx, 1);
    this.dirty = true;
    return true;
  }

  public turnInMission(missionId: string): {
    ok: boolean;
    mission?: StationMission;
    leveledUp?: boolean;
    newLevel?: number;
  } {
    const idx = this.activeMissions.findIndex((m) => m.id === missionId);
    if (idx < 0) return { ok: false };
    const m = this.activeMissions[idx];

    if (m.type === 'collect') {
      if (!m.resourceId || this.inventory[m.resourceId] < m.targetCount) {
        return { ok: false };
      }
      this.inventory[m.resourceId] -= m.targetCount;
    } else if (m.type === 'explore') {
      if (!m.visited) {
        return { ok: false };
      }
    } else {
      return { ok: false };
    }

    this.activeMissions.splice(idx, 1);
    this.credits += m.rewardCredits;
    const repRes = this.addReputation(m.rewardRep);
    this.dirty = true;
    return {
      ok: true,
      mission: m,
      leveledUp: repRes.leveledUp,
      newLevel: repRes.newLevel,
    };
  }

  public recordBeaconCaptured(): {
    completed: StationMission[];
    leveledUp: boolean;
    newLevel: number;
  } {
    const completed: StationMission[] = [];
    let leveledUp = false;
    let newLevel = this.getReputationLevel();

    for (let i = this.activeMissions.length - 1; i >= 0; i--) {
      const m = this.activeMissions[i];
      if (m.type !== 'beacon') continue;
      m.progress = Math.min(m.targetCount, m.progress + 1);
      this.dirty = true;
      if (m.progress >= m.targetCount) {
        this.activeMissions.splice(i, 1);
        this.credits += m.rewardCredits;
        const repRes = this.addReputation(m.rewardRep);
        if (repRes.leveledUp) leveledUp = true;
        newLevel = repRes.newLevel;
        completed.push(m);
      }
    }
    return { completed, leveledUp, newLevel };
  }

  public markExplorePoiVisited(poiId: number): StationMission | null {
    for (let i = 0; i < this.activeMissions.length; i++) {
      const m = this.activeMissions[i];
      if (m.type === 'explore' && m.poiId === poiId && !m.visited) {
        m.visited = true;
        m.progress = 1;
        this.dirty = true;
        return m;
      }
    }
    return null;
  }

  public completeFirstActiveMissionDebug(): {
    ok: boolean;
    mission?: StationMission;
    leveledUp?: boolean;
    newLevel?: number;
  } {
    if (this.activeMissions.length === 0) {
      return { ok: false };
    }
    const m = this.activeMissions.shift()!;
    m.progress = m.targetCount;
    m.visited = true;
    this.credits += m.rewardCredits;
    const repRes = this.addReputation(m.rewardRep);
    this.dirty = true;
    return {
      ok: true,
      mission: m,
      leveledUp: repRes.leveledUp,
      newLevel: repRes.newLevel,
    };
  }

  public useCrystalForFuel(): { ok: boolean; gained: number } {
    const maxFuel = this.getMaxFuel();
    if (this.inventory.crystal <= 0 || this.fuel >= maxFuel - 0.01) {
      return { ok: false, gained: 0 };
    }
    const prev = this.fuel;
    this.inventory.crystal -= 1;
    this.fuel = Math.min(maxFuel, this.fuel + CRYSTAL_FUEL_REFILL);
    this.dirty = true;
    return { ok: true, gained: Math.round(this.fuel - prev) };
  }

  public repairHullWithScrap(): { ok: boolean; repaired: number } {
    if (this.inventory.scrap <= 0 || this.hull >= MAX_HULL - 0.01) {
      return { ok: false, repaired: 0 };
    }
    const prev = this.hull;
    this.inventory.scrap -= 1;
    this.hull = Math.min(MAX_HULL, this.hull + SCRAP_HULL_REPAIR);
    this.dirty = true;
    return { ok: true, repaired: Math.round(this.hull - prev) };
  }

  public consumeFuel(dt: number, isThrusting: boolean, isBoosting: boolean): void {
    if (!isThrusting && !isBoosting) return;
    if (this.fuel <= 0) return;
    const rate = isBoosting ? FUEL_BURN_BOOST_PER_SEC : FUEL_BURN_THRUST_PER_SEC;
    this.fuel = Math.max(0, this.fuel - rate * dt);
    this.dirty = true;
  }

  public applyHullDamage(amount: number): { hull: number; failed: boolean } {
    if (amount <= 0) {
      return { hull: this.hull, failed: this.hull <= 0 };
    }
    this.hull = Math.max(0, this.hull - amount);
    this.dirty = true;
    const failed = this.hull <= 0.001;
    return { hull: this.hull, failed };
  }

  public handleHullFailure(): { lostCredits: number; hullRestored: number } {
    const prevCredits = this.credits;
    this.credits = Math.floor(this.credits * 0.5);
    const lostCredits = prevCredits - this.credits;
    this.hull = HULL_FAILURE_RESTORE;
    this.dirty = true;
    return { lostCredits, hullRestored: this.hull };
  }

  public addCredits(amount: number): void {
    const delta = Math.max(0, Math.floor(amount));
    if (delta <= 0) return;
    this.credits += delta;
    this.dirty = true;
  }

  public fillInventoryDebug(): number {
    let space = Math.max(0, this.getCapacity() - this.getInventoryCount());
    if (space <= 0) return 0;
    const initialSpace = space;
    const weights: readonly { id: ResourceId; batch: number }[] = [
      { id: 'crystal', batch: 4 },
      { id: 'scrap', batch: 4 },
      { id: 'fiber', batch: 3 },
      { id: 'relic', batch: 1 },
    ];
    let guard = 0;
    while (space > 0 && guard < 80) {
      guard++;
      for (let i = 0; i < weights.length && space > 0; i++) {
        const give = Math.min(space, weights[i].batch);
        this.inventory[weights[i].id] += give;
        space -= give;
      }
    }
    this.dirty = true;
    return initialSpace - space;
  }

  public resetNewGame(): void {
    this.cancelScheduledSave();
    this.credits = 0;
    this.inventory.crystal = 0;
    this.inventory.scrap = 0;
    this.inventory.fiber = 0;
    this.inventory.relic = 0;
    this.upgrades = createDefaultUpgrades();
    this.fuel = this.getMaxFuel();
    this.hull = MAX_HULL;
    this.stationDiscovered = false;
    this.reputationPoints = 0;
    this.missionRefreshSeed = getCurrentMarketHour();
    this.activeMissions = [];
    this.completedOfferIds = [];
    this.scannedSpecies = [];
    this.dirty = true;
    this.save();
  }

  public requestSave(nowMs: number, canSaveNow: boolean): void {
    if (!this.dirty || !canSaveNow) return;
    if (this.idleSaveHandle !== null) return;
    if (nowMs - this.lastSaveMs < 30_000) return;
    if (typeof window === 'undefined') return;

    const run = () => {
      this.idleSaveHandle = null;
      this.idleSaveIsRic = false;
      if (this.dirty) {
        this.save();
      }
    };

    const winWithRic = window as Window & {
      requestIdleCallback?: (
        cb: () => void,
        opts?: { timeout: number },
      ) => number;
    };
    if (typeof winWithRic.requestIdleCallback === 'function') {
      this.idleSaveIsRic = true;
      this.idleSaveHandle = winWithRic.requestIdleCallback(run, {
        timeout: 2000,
      });
    } else {
      this.idleSaveIsRic = false;
      this.idleSaveHandle = window.setTimeout(run, 100);
    }
  }

  public cancelScheduledSave(): void {
    if (this.idleSaveHandle === null || typeof window === 'undefined') return;
    const winWithRic = window as Window & {
      cancelIdleCallback?: (handle: number) => void;
    };
    if (this.idleSaveIsRic && typeof winWithRic.cancelIdleCallback === 'function') {
      winWithRic.cancelIdleCallback(this.idleSaveHandle);
    } else {
      window.clearTimeout(this.idleSaveHandle);
    }
    this.idleSaveHandle = null;
    this.idleSaveIsRic = false;
  }

  public createSnapshot(): PlayerStateSnapshot {
    const repLevel = this.getReputationLevel();
    return {
      credits: this.credits,
      inventory: {
        crystal: this.inventory.crystal,
        scrap: this.inventory.scrap,
        fiber: this.inventory.fiber,
        relic: this.inventory.relic,
      },
      inventoryCount: this.getInventoryCount(),
      inventoryCapacity: this.getCapacity(),
      fuel: this.fuel,
      maxFuel: this.getMaxFuel(),
      hull: this.hull,
      maxHull: MAX_HULL,
      reserveMode: this.isReserveMode(),
      stationDiscovered: this.stationDiscovered,
      reputationPoints: this.reputationPoints,
      reputationLevel: repLevel,
      reputationTitle: getReputationTitle(repLevel),
      reputationNextPoints: getReputationNextThreshold(repLevel),
      missionRefreshSeed: this.missionRefreshSeed,
      activeMissions: this.activeMissions.map((m) => ({ ...m })),
      completedOfferIds: [...this.completedOfferIds],
      scannedSpecies: [...this.scannedSpecies],
      upgrades: { ...this.upgrades },
    };
  }

  public save(): void {
    this.cancelScheduledSave();
    try {
      if (typeof window === 'undefined' || !window.localStorage) return;
      const payload: StoredPlayerPayload = {
        version: SAVE_SCHEMA_VERSION,
        credits: Math.floor(this.credits),
        inventory: {
          crystal: this.inventory.crystal,
          scrap: this.inventory.scrap,
          fiber: this.inventory.fiber,
          relic: this.inventory.relic,
        },
        fuel: Number(this.fuel.toFixed(2)),
        hull: Number(this.hull.toFixed(2)),
        stationDiscovered: this.stationDiscovered,
        reputationPoints: Math.floor(this.reputationPoints),
        missionRefreshSeed: Math.floor(this.missionRefreshSeed),
        activeMissions: this.activeMissions.map((m) => ({ ...m })),
        completedOfferIds: [...this.completedOfferIds],
        scannedSpecies: [...this.scannedSpecies],
        upgrades: { ...this.upgrades },
      };
      window.localStorage.setItem(PLAYER_STORAGE_KEY, JSON.stringify(payload));
      this.dirty = false;
      this.lastSaveMs =
        typeof performance !== 'undefined' ? performance.now() : Date.now();
    } catch {
      // Ignore storage quota or private browsing errors
    }
  }

  public load(): void {
    try {
      if (typeof window === 'undefined' || !window.localStorage) return;
      const raw = window.localStorage.getItem(PLAYER_STORAGE_KEY);
      if (!raw) return;
      const parsed: unknown = JSON.parse(raw);
      if (
        !isRecord(parsed) ||
        (parsed.version !== 1 && parsed.version !== SAVE_SCHEMA_VERSION)
      ) {
        return;
      }

      const migratedFromV1 = parsed.version === 1;

      if (isRecord(parsed.upgrades)) {
        this.upgrades = {
          tankLevel: clampNonNegInt(
            parsed.upgrades.tankLevel,
            UPGRADE_DEFS.tankLevel.maxLevel,
          ),
          hullLevel: clampNonNegInt(
            parsed.upgrades.hullLevel,
            UPGRADE_DEFS.hullLevel.maxLevel,
          ),
          cargoLevel: clampNonNegInt(parsed.upgrades.cargoLevel, 10),
          turboLevel: clampNonNegInt(
            parsed.upgrades.turboLevel,
            UPGRADE_DEFS.turboLevel.maxLevel,
          ),
          engineLevel: clampNonNegInt(
            parsed.upgrades.engineLevel,
            UPGRADE_DEFS.engineLevel.maxLevel,
          ),
          collectorLevel: clampNonNegInt(
            parsed.upgrades.collectorLevel,
            UPGRADE_DEFS.collectorLevel.maxLevel,
          ),
          sonarLevel: clampNonNegInt(
            parsed.upgrades.sonarLevel,
            UPGRADE_DEFS.sonarLevel.maxLevel,
          ),
        };
      }

      this.credits = clampNonNegInt(parsed.credits, 99_999_999);
      this.fuel = clampFinite(parsed.fuel, 0, this.getMaxFuel(), this.getMaxFuel());
      this.hull = clampFinite(parsed.hull, 1, MAX_HULL, MAX_HULL);
      this.stationDiscovered = Boolean(parsed.stationDiscovered);

      if (isRecord(parsed.inventory)) {
        let remaining = this.getCapacity();
        for (let i = 0; i < RESOURCE_ORDER.length; i++) {
          const id = RESOURCE_ORDER[i];
          const val = clampNonNegInt(parsed.inventory[id], remaining);
          this.inventory[id] = val;
          remaining -= val;
        }
      }

      if (migratedFromV1) {
        this.reputationPoints = 0;
        this.missionRefreshSeed = getCurrentMarketHour();
        this.activeMissions = [];
        this.completedOfferIds = [];
        // Persist migrated v2 format cleanly
        this.save();
      } else {
        this.reputationPoints = clampNonNegInt(parsed.reputationPoints, 999_999);
        const curHour = getCurrentMarketHour();
        const storedSeed = clampNonNegInt(parsed.missionRefreshSeed, 999_999_999);
        this.missionRefreshSeed = storedSeed > 0 ? storedSeed : curHour;

        const missions: StationMission[] = [];
        if (Array.isArray(parsed.activeMissions)) {
          for (let i = 0; i < parsed.activeMissions.length && missions.length < MAX_ACTIVE_MISSIONS; i++) {
            const m = sanitizeStoredMission(parsed.activeMissions[i]);
            if (m) missions.push(m);
          }
        }
        this.activeMissions = missions;

        if (Array.isArray(parsed.completedOfferIds) && this.missionRefreshSeed === curHour) {
          this.completedOfferIds = parsed.completedOfferIds.filter(
            (id): id is string => typeof id === 'string',
          );
        } else {
          this.completedOfferIds = [];
          this.missionRefreshSeed = curHour;
        }
        this.dirty = false;
      }

      if (Array.isArray(parsed.scannedSpecies)) {
        const seen = new Set<string>();
        const cleaned: string[] = [];
        for (let i = 0; i < parsed.scannedSpecies.length && cleaned.length < 32; i++) {
          const item = parsed.scannedSpecies[i];
          if (typeof item === 'string' && item.length > 0 && item.length <= 32 && !seen.has(item)) {
            seen.add(item);
            cleaned.push(item);
          }
        }
        this.scannedSpecies = cleaned;
      } else {
        this.scannedSpecies = [];
      }
    } catch {
      // Ignore corrupted localStorage payloads
    }
  }
}

export function readSavedPlayerSummary(): SavedGameSummary | null {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return null;
    const raw = window.localStorage.getItem(PLAYER_STORAGE_KEY);
    if (!raw) return null;
    const parsed: unknown = JSON.parse(raw);
    if (
      !isRecord(parsed) ||
      (parsed.version !== 1 && parsed.version !== SAVE_SCHEMA_VERSION)
    ) {
      return null;
    }

    const upgrades = createDefaultUpgrades();
    if (isRecord(parsed.upgrades)) {
      upgrades.tankLevel = clampNonNegInt(
        parsed.upgrades.tankLevel,
        UPGRADE_DEFS.tankLevel.maxLevel,
      );
      upgrades.hullLevel = clampNonNegInt(
        parsed.upgrades.hullLevel,
        UPGRADE_DEFS.hullLevel.maxLevel,
      );
      upgrades.cargoLevel = clampNonNegInt(parsed.upgrades.cargoLevel, 10);
      upgrades.turboLevel = clampNonNegInt(
        parsed.upgrades.turboLevel,
        UPGRADE_DEFS.turboLevel.maxLevel,
      );
      upgrades.engineLevel = clampNonNegInt(
        parsed.upgrades.engineLevel,
        UPGRADE_DEFS.engineLevel.maxLevel,
      );
      upgrades.collectorLevel = clampNonNegInt(
        parsed.upgrades.collectorLevel,
        UPGRADE_DEFS.collectorLevel.maxLevel,
      );
      upgrades.sonarLevel = clampNonNegInt(
        parsed.upgrades.sonarLevel,
        UPGRADE_DEFS.sonarLevel.maxLevel,
      );
    }

    const maxFuel = getMaxFuel(upgrades);
    const inventoryCapacity = getInventoryCapacity(upgrades);
    let inventoryCount = 0;
    if (isRecord(parsed.inventory)) {
      let remaining = inventoryCapacity;
      for (let i = 0; i < RESOURCE_ORDER.length; i++) {
        const id = RESOURCE_ORDER[i];
        const val = clampNonNegInt(parsed.inventory[id], remaining);
        inventoryCount += val;
        remaining -= val;
      }
    }

    const repPoints = clampNonNegInt(parsed.reputationPoints, 999_999);
    const repLevel = getReputationLevel(repPoints);
    const upgradesCount =
      upgrades.tankLevel +
      upgrades.hullLevel +
      upgrades.cargoLevel +
      upgrades.turboLevel +
      upgrades.engineLevel +
      upgrades.collectorLevel +
      upgrades.sonarLevel;

    return {
      credits: clampNonNegInt(parsed.credits, 99_999_999),
      fuel: clampFinite(parsed.fuel, 0, maxFuel, maxFuel),
      maxFuel,
      hull: clampFinite(parsed.hull, 1, MAX_HULL, MAX_HULL),
      maxHull: MAX_HULL,
      inventoryCount,
      inventoryCapacity,
      upgradesCount,
      reputationTitle: getReputationTitle(repLevel),
      stationDiscovered: Boolean(parsed.stationDiscovered),
    };
  } catch {
    return null;
  }
}
