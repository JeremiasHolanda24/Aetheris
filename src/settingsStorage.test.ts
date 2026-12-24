import { describe, expect, it } from 'vitest';
import {
  createDefaultConfig,
  LEGACY_STORAGE_KEY,
  loadInitialSettings,
  STORAGE_KEY,
} from './settingsStorage';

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
    expect(loaded).toEqual({ config, muted: true, autoQuality: false });
    expect(localStorage.getItem(LEGACY_STORAGE_KEY)).toBeNull();
  });

  it('falls back safely on corrupted JSON or invalid field values without throwing', () => {
    localStorage.setItem(STORAGE_KEY, '{corrupt');
    const fromCorrupt = loadInitialSettings(false);
    expect(fromCorrupt).toEqual({
      config: createDefaultConfig(false),
      muted: false,
      autoQuality: true,
    });

    localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({
        config: {
          ship: { maxSpeed: 'bad' },
          flora: { density: 99 },
          audio: { thrusterVolume: 2.5, jetpackVolume: -0.2 },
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
});
