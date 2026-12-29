import { describe, expect, it } from 'vitest';
import { createDefaultKeyBindings } from './keyBindings';
import {
  createDefaultConfig,
  LEGACY_STORAGE_KEY,
  loadInitialSettings,
  STORAGE_KEY,
} from './settingsStorage';
import { ATMOSPHERE_HEIGHT_MAX, DEFAULT_CONFIG } from './types/simulation';

describe('settingsStorage.ts', () => {
  it('round-trips saved settings identically and removes legacy storage key', () => {
    const config = createDefaultConfig(false);
    config.ship.maxSpeed = 99;
    config.ship.invertPitch = true;
    config.planet.wireframe = true;
    config.backdrop.starCount = 1200;
    config.flora.density = 0.8;
    config.audio.thrusterVolume = 0.65;
    config.audio.jetpackVolume = 0.4;
    config.cameraMode = 'cockpit';
    config.characterCamera = 'first';
    config.showFps = false;

    localStorage.setItem(LEGACY_STORAGE_KEY, '{"old":true}');
    localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({ config, muted: true, autoQuality: false }),
    );

    const loaded = loadInitialSettings(true);
    expect(loaded).toEqual({
      config,
      muted: true,
      autoQuality: false,
      manualQuality: 1,
      reducedEffects: false,
      hudTextScale: 1,
      keyBindings: createDefaultKeyBindings(),
    });
    expect(localStorage.getItem(LEGACY_STORAGE_KEY)).toBeNull();
  });

  it('falls back safely on corrupted JSON or invalid field values without throwing', () => {
    localStorage.setItem(STORAGE_KEY, '{corrupt');
    const fromCorrupt = loadInitialSettings(false);
    expect(fromCorrupt).toEqual({
      config: createDefaultConfig(false),
      muted: false,
      autoQuality: true,
      manualQuality: 1,
      reducedEffects: false,
      hudTextScale: 1,
      keyBindings: createDefaultKeyBindings(),
    });

    localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({
        config: {
          ship: { maxSpeed: 'bad' },
          flora: { density: 99 },
          audio: { thrusterVolume: 4.5, jetpackVolume: -0.2 },
          cameraMode: 'invalid',
        },
        muted: 'yes',
        autoQuality: 1,
      }),
    );
    const fromInvalid = loadInitialSettings(true);
    expect(fromInvalid.config).toEqual(createDefaultConfig(true));
    expect(fromInvalid.muted).toBe(false);
    expect(fromInvalid.autoQuality).toBe(true);
  });

  it('migrates the old default atmosphere height (70) to the new default and keeps custom values', () => {
    const base = createDefaultConfig(false);

    const legacy = { ...base, planet: { ...base.planet, atmosphereHeight: 70 } };
    localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({ config: legacy, muted: false, autoQuality: true }),
    );
    expect(loadInitialSettings(false).config.planet.atmosphereHeight).toBe(
      DEFAULT_CONFIG.planet.atmosphereHeight,
    );

    const custom = { ...base, planet: { ...base.planet, atmosphereHeight: 90 } };
    localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({ config: custom, muted: false, autoQuality: true }),
    );
    expect(loadInitialSettings(false).config.planet.atmosphereHeight).toBe(90);

    const huge = { ...base, planet: { ...base.planet, atmosphereHeight: 9999 } };
    localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({ config: huge, muted: false, autoQuality: true }),
    );
    expect(loadInitialSettings(false).config.planet.atmosphereHeight).toBe(
      ATMOSPHERE_HEIGHT_MAX,
    );
  });

  it('loads a valid manual quality level and rejects invalid ones', () => {
    localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({ muted: false, autoQuality: false, manualQuality: 3 }),
    );
    expect(loadInitialSettings(false).manualQuality).toBe(3);
    localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({ muted: false, autoQuality: false, manualQuality: 9 }),
    );
    expect(loadInitialSettings(false).manualQuality).toBe(1);
    localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({ muted: false, autoQuality: false, manualQuality: 1.5 }),
    );
    expect(loadInitialSettings(false).manualQuality).toBe(1);
  });

  it('loads accessibility settings and rejects invalid ones', () => {
    localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({
        reducedEffects: true,
        hudTextScale: 1.3,
        keyBindings: { land: ['KeyP'], fire: ['Escape'] },
      }),
    );
    const ok = loadInitialSettings(false);
    expect(ok.reducedEffects).toBe(true);
    expect(ok.hudTextScale).toBe(1.3);
    expect(ok.keyBindings.land).toEqual(['KeyP']);
    expect(ok.keyBindings.fire).toEqual(['KeyF']);

    localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({ reducedEffects: 'x', hudTextScale: 2, keyBindings: 7 }),
    );
    const bad = loadInitialSettings(false);
    expect(bad.reducedEffects).toBe(false);
    expect(bad.hudTextScale).toBe(1);
    expect(bad.keyBindings).toEqual(createDefaultKeyBindings());
  });
});
