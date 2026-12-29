import { KeyBindings, sanitizeKeyBindings } from './keyBindings';
import {
  ATMOSPHERE_HEIGHT_MAX,
  ATMOSPHERE_HEIGHT_MIN,
  AUDIO_VOLUME_MAX,
  CameraMode,
  CharacterCameraMode,
  DEFAULT_CONFIG,
  LEGACY_ATMOSPHERE_HEIGHT,
  HUD_TEXT_SCALES,
  HudTextScale,
  PLANET_RADIUS_MAX,
  PLANET_RADIUS_MIN,
  QualityLevel,
  SimulationConfig,
} from './types/simulation';

export const STORAGE_KEY = 'aetheris.config.v2';
export const LEGACY_STORAGE_KEY = 'aetheris.config.v1';

export interface LoadedSettings {
  config: SimulationConfig;
  muted: boolean;
  autoQuality: boolean;
  /** Nível escolhido pelo jogador quando a qualidade automática está desligada. */
  manualQuality: QualityLevel;
  /** Menos movimento: sem tremor de câmera, menos partículas e sem animações. */
  reducedEffects: boolean;
  hudTextScale: HudTextScale;
  keyBindings: KeyBindings;
}

export function prefersReducedMotion(): boolean {
  try {
    return (
      typeof window !== 'undefined' &&
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches
    );
  } catch {
    return false;
  }
}

export function detectTouchDevice(): boolean {
  if (typeof window === 'undefined') return false;
  return (
    window.matchMedia('(pointer: coarse)').matches ||
    'ontouchstart' in window ||
    navigator.maxTouchPoints > 0
  );
}

export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function isFiniteNum(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}

export function isCameraMode(value: unknown): value is CameraMode {
  return value === 'chase' || value === 'cockpit' || value === 'orbit';
}

export function isCharacterCameraMode(
  value: unknown,
): value is CharacterCameraMode {
  return value === 'third' || value === 'first';
}

export function readStoredSettingsRaw(): Record<string, unknown> | null {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return null;
    if (window.localStorage.getItem(LEGACY_STORAGE_KEY) !== null) {
      window.localStorage.removeItem(LEGACY_STORAGE_KEY);
    }
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed: unknown = JSON.parse(raw);
    return isRecord(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

export function createDefaultConfig(isTouch: boolean): SimulationConfig {
  const base = structuredClone(DEFAULT_CONFIG);
  if (isTouch) {
    base.backdrop.starCount = 900;
  }
  return base;
}

export function createInitialConfig(isTouch: boolean): SimulationConfig {
  const base = structuredClone(DEFAULT_CONFIG);
  const stored = readStoredSettingsRaw();
  const rawConfig = stored
    ? isRecord(stored.config)
      ? stored.config
      : stored
    : null;

  let hasSavedStarCount = false;

  if (rawConfig) {
    if (isRecord(rawConfig.ship)) {
      const s = rawConfig.ship;
      if (isFiniteNum(s.rotationSpeed)) base.ship.rotationSpeed = s.rotationSpeed;
      if (isFiniteNum(s.thrustForce)) base.ship.thrustForce = s.thrustForce;
      if (isFiniteNum(s.maxSpeed)) base.ship.maxSpeed = s.maxSpeed;
      if (isFiniteNum(s.drag)) base.ship.drag = s.drag;
      if (typeof s.invertPitch === 'boolean') base.ship.invertPitch = s.invertPitch;
    }

    if (isRecord(rawConfig.planet)) {
      const p = rawConfig.planet;
      const migratedFromSmallPlanet =
        isFiniteNum(p.planetRadius) && p.planetRadius < PLANET_RADIUS_MIN;
      if (isFiniteNum(p.planetRadius)) {
        base.planet.planetRadius = Math.min(
          PLANET_RADIUS_MAX,
          Math.max(PLANET_RADIUS_MIN, p.planetRadius),
        );
      }
      if (isFiniteNum(p.maxHeight)) {
        base.planet.maxHeight =
          migratedFromSmallPlanet && p.maxHeight <= 28
            ? DEFAULT_CONFIG.planet.maxHeight
            : p.maxHeight;
      }
      if (isFiniteNum(p.noiseScale)) base.planet.noiseScale = p.noiseScale;
      // Quem ainda tem o antigo padrão (70 m) salvo passa ao novo padrão;
      // valores personalizados são mantidos (limitados ao intervalo do slider).
      if (
        isFiniteNum(p.atmosphereHeight) &&
        p.atmosphereHeight !== LEGACY_ATMOSPHERE_HEIGHT &&
        !(migratedFromSmallPlanet && p.atmosphereHeight <= 150)
      ) {
        base.planet.atmosphereHeight = Math.min(
          ATMOSPHERE_HEIGHT_MAX,
          Math.max(ATMOSPHERE_HEIGHT_MIN, p.atmosphereHeight),
        );
      }
      if (isFiniteNum(p.seaLevel)) base.planet.seaLevel = p.seaLevel;
      if (typeof p.wireframe === 'boolean') base.planet.wireframe = p.wireframe;
      if (typeof p.showContours === 'boolean') base.planet.showContours = p.showContours;
    }

    if (isRecord(rawConfig.backdrop)) {
      const b = rawConfig.backdrop;
      if (isFiniteNum(b.starCount)) {
        base.backdrop.starCount = b.starCount;
        hasSavedStarCount = true;
      }
      if (isFiniteNum(b.minStarSize)) base.backdrop.minStarSize = b.minStarSize;
      if (isFiniteNum(b.maxStarSize)) base.backdrop.maxStarSize = b.maxStarSize;
      if (isFiniteNum(b.nebulaOpacity)) base.backdrop.nebulaOpacity = b.nebulaOpacity;
      if (isFiniteNum(b.indicatorMargin)) {
        base.backdrop.indicatorMargin = b.indicatorMargin;
      }
    }

    if (isRecord(rawConfig.flora)) {
      const f = rawConfig.flora;
      if (typeof f.enabled === 'boolean') base.flora.enabled = f.enabled;
      if (isFiniteNum(f.density) && f.density >= 0 && f.density <= 1.5) {
        base.flora.density = f.density;
      }
    }

    if (isRecord(rawConfig.audio)) {
      const a = rawConfig.audio;
      if (isFiniteNum(a.thrusterVolume) && a.thrusterVolume >= 0 && a.thrusterVolume <= AUDIO_VOLUME_MAX) {
        base.audio.thrusterVolume = a.thrusterVolume;
      }
      if (isFiniteNum(a.jetpackVolume) && a.jetpackVolume >= 0 && a.jetpackVolume <= AUDIO_VOLUME_MAX) {
        base.audio.jetpackVolume = a.jetpackVolume;
      }
    }

    if (isCameraMode(rawConfig.cameraMode)) {
      base.cameraMode = rawConfig.cameraMode;
    }

    if (isCharacterCameraMode(rawConfig.characterCamera)) {
      base.characterCamera = rawConfig.characterCamera;
    }

    if (typeof rawConfig.showFps === 'boolean') {
      base.showFps = rawConfig.showFps;
    }
  }

  if (isTouch && !hasSavedStarCount) {
    base.backdrop.starCount = 900;
  }

  return base;
}

export function loadInitialSettings(isTouch: boolean): LoadedSettings {
  const stored = readStoredSettingsRaw();
  return {
    config: createInitialConfig(isTouch),
    muted: stored && typeof stored.muted === 'boolean' ? stored.muted : false,
    autoQuality:
      stored && typeof stored.autoQuality === 'boolean' ? stored.autoQuality : true,
    manualQuality:
      stored &&
      typeof stored.manualQuality === 'number' &&
      Number.isInteger(stored.manualQuality) &&
      stored.manualQuality >= 0 &&
      stored.manualQuality <= 3
        ? (stored.manualQuality as QualityLevel)
        : 1,
    reducedEffects:
      stored && typeof stored.reducedEffects === 'boolean'
        ? stored.reducedEffects
        : prefersReducedMotion(),
    hudTextScale:
      stored && HUD_TEXT_SCALES.includes(stored.hudTextScale as HudTextScale)
        ? (stored.hudTextScale as HudTextScale)
        : 1,
    keyBindings: sanitizeKeyBindings(stored ? stored.keyBindings : null),
  };
}
