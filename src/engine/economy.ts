export type ResourceId = 'crystal' | 'scrap' | 'fiber' | 'relic';

export interface ResourceDefinition {
  id: ResourceId;
  name: string;
  description: string;
  baseValue: number;
  color: string;
}

export const CURRENCY_NAME = 'Créditos';
export const INVENTORY_CAPACITY = 40;

export const MAX_FUEL = 100;
export const MAX_HULL = 100;
export const FUEL_BURN_THRUST_PER_SEC = 0.35;
export const FUEL_BURN_BOOST_PER_SEC = 1.4;
export const RESERVE_THRUST_FACTOR = 0.15;

export const CRYSTAL_FUEL_REFILL = 25;
export const SCRAP_HULL_REPAIR = 15;

export const IMPACT_MIN_SPEED = 12;
export const IMPACT_DAMAGE_SCALE = 1.6;
export const IMPACT_MAX_DAMAGE = 40;
export const HULL_FAILURE_RESTORE = 25;

export const POI_COLLECT_DURATION_SEC = 1.2;
export const FLORA_COLLECT_DURATION_SEC = 0.35;
export const POI_INTERACT_RADIUS = 2.5;
export const FLORA_INTERACT_RADIUS = 1.8;
export const POI_RESPAWN_SECONDS = 600;

export const SONAR_BASE_RANGE = 1800;
export const SONAR_COOLDOWN_SEC = 6;
export const SONAR_REVEAL_SEC = 25;
export const SONAR_FADE_SEC = 5;
export const SONAR_MAX_MARKERS = 8;

export const RESOURCES: Record<ResourceId, ResourceDefinition> = {
  crystal: {
    id: 'crystal',
    name: 'Cristal Etéreo',
    description: 'Mineral energético encontrado em formações cristalinas. Recarrega +25 de combustível.',
    baseValue: 12,
    color: '#22d3ee',
  },
  scrap: {
    id: 'scrap',
    name: 'Sucata Metálica',
    description: 'Ligas aeroespaciais recuperadas de naves caídas e ruínas. Repara +15 do casco.',
    baseValue: 8,
    color: '#fb923c',
  },
  fiber: {
    id: 'fiber',
    name: 'Fibra Vegetal',
    description: 'Biomassa resistente colhida de arbustos e cogumelos planetários.',
    baseValue: 4,
    color: '#4ade80',
  },
  relic: {
    id: 'relic',
    name: 'Relíquia Alienígena',
    description: 'Artefato raro preservado apenas em ruínas antigas.',
    baseValue: 90,
    color: '#c084fc',
  },
};

export const RESOURCE_ORDER: readonly ResourceId[] = [
  'crystal',
  'scrap',
  'fiber',
  'relic',
];

export interface PlayerUpgrades {
  tankLevel: number;
  hullLevel: number;
  cargoLevel: number;
  turboLevel: number;
  engineLevel: number;
  collectorLevel: number;
  sonarLevel: number;
}

export type UpgradeId =
  | 'turboLevel'
  | 'engineLevel'
  | 'hullLevel'
  | 'tankLevel'
  | 'collectorLevel'
  | 'sonarLevel';

export interface UpgradeDefinition {
  id: UpgradeId;
  name: string;
  description: string;
  maxLevel: number;
  costs: readonly number[];
}

export const UPGRADE_DEFS: Record<UpgradeId, UpgradeDefinition> = {
  turboLevel: {
    id: 'turboLevel',
    name: 'Tanque de Turbo',
    description: '+25% duração do turbo por nível',
    maxLevel: 4,
    costs: [150, 320, 640, 1200],
  },
  engineLevel: {
    id: 'engineLevel',
    name: 'Motor de Impulso',
    description: '+6% velocidade máx. e propulsão por nível',
    maxLevel: 4,
    costs: [200, 420, 800, 1500],
  },
  hullLevel: {
    id: 'hullLevel',
    name: 'Blindagem do Casco',
    description: '-15% dano por impacto por nível',
    maxLevel: 4,
    costs: [180, 380, 720, 1300],
  },
  tankLevel: {
    id: 'tankLevel',
    name: 'Tanque de Combustível',
    description: '+30% combustível máximo e +8 carga por nível',
    maxLevel: 3,
    costs: [160, 360, 700],
  },
  collectorLevel: {
    id: 'collectorLevel',
    name: 'Raio do Coletor',
    description: '+0,8 m de alcance de coleta por nível',
    maxLevel: 3,
    costs: [100, 250, 500],
  },
  sonarLevel: {
    id: 'sonarLevel',
    name: 'Alcance do sonar',
    description: '+40% de alcance do sonar por nível',
    maxLevel: 3,
    costs: [110, 240, 480],
  },
};

export const UPGRADE_ORDER: readonly UpgradeId[] = [
  'turboLevel',
  'engineLevel',
  'hullLevel',
  'tankLevel',
  'collectorLevel',
  'sonarLevel',
];

export const REFUEL_CREDIT_PER_POINT = 1;
export const REPAIR_CREDIT_PER_POINT = 2;

export function getMaxFuel(upgrades: PlayerUpgrades): number {
  return Math.round(MAX_FUEL * (1 + 0.3 * upgrades.tankLevel));
}

export function getInventoryCapacity(upgrades: PlayerUpgrades): number {
  return INVENTORY_CAPACITY + 8 * upgrades.tankLevel;
}

export function getTurboDurationMultiplier(upgrades: PlayerUpgrades): number {
  return 1 + 0.25 * upgrades.turboLevel;
}

export function getEngineMultiplier(upgrades: PlayerUpgrades): number {
  return 1 + 0.06 * upgrades.engineLevel;
}

export function getArmorDamageMultiplier(upgrades: PlayerUpgrades): number {
  return Math.max(0.1, 1 - 0.15 * upgrades.hullLevel);
}

export function getCollectorRadiusBonus(upgrades: PlayerUpgrades): number {
  return 0.8 * upgrades.collectorLevel;
}

export function getSonarRange(upgrades: PlayerUpgrades): number {
  return SONAR_BASE_RANGE * (1 + 0.4 * upgrades.sonarLevel);
}

export function getCurrentMarketHour(nowMs = Date.now()): number {
  return Math.floor(nowMs / 3_600_000);
}

export function getDynamicResourcePrice(
  id: ResourceId,
  hour = getCurrentMarketHour(),
  reputationLevel = 0,
): { price: number; baseValue: number; pctDelta: number } {
  const baseValue = RESOURCES[id].baseValue;
  const idIdx = RESOURCE_ORDER.indexOf(id) + 1;
  const raw = Math.sin((hour + 17) * 12.9898 + idIdx * 78.233) * 43758.5453;
  const frac = raw - Math.floor(raw); // 0..1
  const mult = 0.8 + frac * 0.4; // ±20% (0.80 .. 1.20)
  const marketPrice = Math.max(1, Math.round(baseValue * mult));
  const repMult = getReputationSellMultiplier(reputationLevel);
  const price = Math.max(1, Math.round(marketPrice * repMult));
  const pctDelta = Math.round(((marketPrice - baseValue) / baseValue) * 100);
  return { price, baseValue, pctDelta };
}

// ---------------------------------------------------------------------------
// Reputation (0..4)
// ---------------------------------------------------------------------------

export const MAX_REPUTATION_LEVEL = 4;
export const REPUTATION_THRESHOLDS: readonly number[] = [0, 30, 80, 150, 250];
export const REPUTATION_TITLES: readonly string[] = [
  'Visitante',
  'Aliado',
  'Parceiro',
  'Veterano',
  'Elite',
];

export function getReputationLevel(points: number): number {
  const p = Math.max(0, Math.floor(points));
  let level = 0;
  for (let i = 1; i < REPUTATION_THRESHOLDS.length; i++) {
    if (p >= REPUTATION_THRESHOLDS[i]) {
      level = i;
    }
  }
  return Math.min(MAX_REPUTATION_LEVEL, level);
}

export function getReputationTitle(level: number): string {
  return REPUTATION_TITLES[
    Math.max(0, Math.min(MAX_REPUTATION_LEVEL, Math.floor(level)))
  ];
}

export function getReputationNextThreshold(level: number): number | null {
  const clamped = Math.max(0, Math.min(MAX_REPUTATION_LEVEL, Math.floor(level)));
  if (clamped >= MAX_REPUTATION_LEVEL) return null;
  return REPUTATION_THRESHOLDS[clamped + 1];
}

export function getReputationDiscountRate(level: number): number {
  return Math.max(0, Math.min(MAX_REPUTATION_LEVEL, Math.floor(level))) * 0.03;
}

export function getReputationSellMultiplier(level: number): number {
  return 1 + Math.max(0, Math.min(MAX_REPUTATION_LEVEL, Math.floor(level))) * 0.04;
}

export function getDiscountedCost(baseCost: number, reputationLevel: number): number {
  if (baseCost <= 0) return 0;
  const factor = 1 - getReputationDiscountRate(reputationLevel);
  return Math.max(1, Math.round(baseCost * factor));
}

export function getServicePointCost(
  baseRate: number,
  reputationLevel: number,
): number {
  const factor = 1 - getReputationDiscountRate(reputationLevel);
  return Math.max(0.5, Number((baseRate * factor).toFixed(2)));
}

// ---------------------------------------------------------------------------
// Dispatch Missions
// ---------------------------------------------------------------------------

export type MissionType = 'collect' | 'explore' | 'beacon';

export interface StationMission {
  id: string;
  offerIndex: number;
  seed: number;
  type: MissionType;
  title: string;
  description: string;
  resourceId?: 'crystal' | 'scrap' | 'fiber';
  poiId?: number;
  poiSectorLabel?: string;
  targetCount: number;
  progress: number;
  visited: boolean;
  rewardCredits: number;
  rewardRep: number;
}

export interface ExploreTargetHint {
  poiId: number;
  sectorLabel: string;
}

export const MAX_ACTIVE_MISSIONS = 3;
export const MISSION_OFFER_COUNT = 3;

function hashFraction(seed: number): number {
  const s = Math.sin(seed * 12.9898 + 78.233) * 43758.5453;
  return s - Math.floor(s);
}

export function generateMissionOffers(
  refreshSeed: number,
  exploreCandidates: readonly ExploreTargetHint[],
): StationMission[] {
  const offers: StationMission[] = [];

  // Slot 0: Coleta
  const collectRoll = hashFraction(refreshSeed * 3 + 11);
  const collectPool: ReadonlyArray<{
    res: 'crystal' | 'scrap' | 'fiber';
    min: number;
    max: number;
    crPer: number;
  }> = [
    { res: 'crystal', min: 4, max: 8, crPer: 22 },
    { res: 'scrap', min: 5, max: 10, crPer: 16 },
    { res: 'fiber', min: 6, max: 12, crPer: 11 },
  ];
  const cSpec =
    collectPool[Math.min(collectPool.length - 1, Math.floor(collectRoll * collectPool.length))];
  const cQty =
    cSpec.min +
    Math.floor(hashFraction(refreshSeed * 5 + 17) * (cSpec.max - cSpec.min + 1));
  const cName = RESOURCES[cSpec.res].name;
  offers.push({
    id: `m-${refreshSeed}-0`,
    offerIndex: 0,
    seed: refreshSeed,
    type: 'collect',
    title: `Traga ${cQty} ${cName}`,
    description: `Entregue ${cQty}× ${cName} no quiosque de Despacho da estação.`,
    resourceId: cSpec.res,
    targetCount: cQty,
    progress: 0,
    visited: false,
    rewardCredits: cQty * cSpec.crPer + 40,
    rewardRep: 12 + Math.floor(cQty * 1.2),
  });

  // Slot 1: Exploração de Ruína
  if (exploreCandidates.length > 0) {
    const idx = Math.min(
      exploreCandidates.length - 1,
      Math.floor(hashFraction(refreshSeed * 7 + 23) * exploreCandidates.length),
    );
    const target = exploreCandidates[idx];
    offers.push({
      id: `m-${refreshSeed}-1`,
      offerIndex: 1,
      seed: refreshSeed,
      type: 'explore',
      title: `Visite as Ruínas em ${target.sectorLabel}`,
      description: `Voe até as ruínas em ${target.sectorLabel} (marcador no HUD) e retorne ao Despacho.`,
      poiId: target.poiId,
      poiSectorLabel: target.sectorLabel,
      targetCount: 1,
      progress: 0,
      visited: false,
      rewardCredits: 190 + Math.floor(hashFraction(refreshSeed * 11 + 31) * 70),
      rewardRep: 18,
    });
  } else {
    offers.push({
      id: `m-${refreshSeed}-1`,
      offerIndex: 1,
      seed: refreshSeed,
      type: 'collect',
      title: 'Traga 4 Relíquias ou Cristais',
      description: 'Entregue 4× Cristal Etéreo no quiosque de Despacho da estação.',
      resourceId: 'crystal',
      targetCount: 4,
      progress: 0,
      visited: false,
      rewardCredits: 140,
      rewardRep: 14,
    });
  }

  // Slot 2: Captura de Beacons
  const beaconQty =
    2 + Math.floor(hashFraction(refreshSeed * 13 + 41) * 3); // 2..4
  offers.push({
    id: `m-${refreshSeed}-2`,
    offerIndex: 2,
    seed: refreshSeed,
    type: 'beacon',
    title: `Capture ${beaconQty} beacons`,
    description: `Intercepte ou atinja ${beaconQty} beacons com laser. Recompensa creditada na hora.`,
    targetCount: beaconQty,
    progress: 0,
    visited: false,
    rewardCredits: beaconQty * 75 + 30,
    rewardRep: beaconQty * 6 + 6,
  });

  return offers;
}

export const LOUNGE_TIPS: readonly string[] = [
  'Dica do Saguão: Cristais Etéreos podem recarregar seu tanque em campo pela Mochila [B].',
  'Dica do Saguão: Cada nível de Reputação dá +4% na venda e 3% de desconto na Oficina e Serviços.',
  'Dica do Saguão: Use o posto de serviço ao lado da plataforma de pouso para reparar o casco rapidinho.',
  'Dica do Saguão: Os preços do Mercador variam ±20% a cada hora — acompanhe as setas de tendência!',
  'Dica do Saguão: Missões de Beacons são pagas automaticamente assim que você captura o último alvo.',
  'Dica do Saguão: Ruínas antigas no planeta escondem Relíquias Alienígenas valiosas para vender.',
  'Dica do Saguão: Sucata Metálica recuperada em naves caídas restaura +15% do casco na hora.',
];


