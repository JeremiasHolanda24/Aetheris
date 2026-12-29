import { describe, expect, it } from 'vitest';
import {
  ACTION_IDS,
  assignKey,
  bindingsEqualDefault,
  createDefaultKeyBindings,
  DEFAULT_KEY_BINDINGS,
  formatActionKeys,
  formatKeyCode,
  resetAction,
  sanitizeKeyBindings,
} from './keyBindings';

describe('keyBindings', () => {
  it('defaults have no overlapping conflicts and are considered default', () => {
    const d = createDefaultKeyBindings();
    expect(bindingsEqualDefault(d)).toBe(true);
    expect(sanitizeKeyBindings(d)).toEqual(d);
  });

  it('sanitize falls back to defaults for junk input', () => {
    expect(sanitizeKeyBindings(null)).toEqual(createDefaultKeyBindings());
    expect(sanitizeKeyBindings('x')).toEqual(createDefaultKeyBindings());
    const s = sanitizeKeyBindings({ forward: ['Escape'], back: 5, left: [] });
    expect(s.forward).toEqual(DEFAULT_KEY_BINDINGS.forward);
    expect(s.back).toEqual(DEFAULT_KEY_BINDINGS.back);
    expect(s.left).toEqual(DEFAULT_KEY_BINDINGS.left);
  });

  it('sanitize keeps valid custom keys and resets overlapping duplicates', () => {
    const ok = sanitizeKeyBindings({ land: ['KeyP'] });
    expect(ok.land).toEqual(['KeyP']);
    const dup = sanitizeKeyBindings({ land: ['KeyW'] });
    expect(dup.land).toEqual(DEFAULT_KEY_BINDINGS.land);
  });

  it('assignKey sets a single key and rejects reserved keys', () => {
    const d = createDefaultKeyBindings();
    expect(assignKey(d, 'fire', 'Escape')).toBeNull();
    expect(assignKey(d, 'fire', 'KeyM')).toBeNull();
    const r = assignKey(d, 'fire', 'KeyG');
    expect(r?.bindings.fire).toEqual(['KeyG']);
    expect(r?.displaced).toEqual([]);
  });

  it('ship and character actions may share a key', () => {
    const d = createDefaultKeyBindings();
    // KeyF já é scanner (astronauta): atirar (nave) pode continuar com F
    expect(d.fire).toEqual(d.scanner);
    const r = assignKey(d, 'fire', 'KeyE');
    expect(r?.displaced).toEqual([]);
    expect(r?.bindings.collect).toEqual(['KeyE']);
  });

  it('assigning a key used by an overlapping action swaps so nothing is left unbound', () => {
    const d = createDefaultKeyBindings();
    const r = assignKey(d, 'forward', 'KeyS');
    expect(r).not.toBeNull();
    expect(r?.bindings.forward).toEqual(['KeyS']);
    expect(r?.displaced).toEqual(['back']);
    expect(r?.bindings.back).toEqual(['KeyW']);
    for (const id of ACTION_IDS) expect(r?.bindings[id].length).toBeGreaterThan(0);
  });

  it('global actions conflict with everything', () => {
    const d = createDefaultKeyBindings();
    const r = assignKey(d, 'sonar', 'KeyW');
    expect(r?.displaced).toContain('forward');
    expect(r?.bindings.forward).toEqual(['KeyQ']);
  });

  it('resetAction restores defaults', () => {
    const d = createDefaultKeyBindings();
    const changed = assignKey(d, 'pitchUp', 'KeyG')?.bindings ?? d;
    const back = resetAction(changed, 'pitchUp');
    expect(back.pitchUp).toEqual(['KeyE', 'KeyR']);
  });

  it('formats keys for display', () => {
    expect(formatKeyCode('KeyW')).toBe('W');
    expect(formatKeyCode('Space')).toBe('Espaço');
    expect(formatKeyCode('ShiftLeft')).toBe('Shift');
    expect(formatActionKeys(createDefaultKeyBindings(), 'pitchUp')).toBe('E / R');
    expect(formatActionKeys(createDefaultKeyBindings(), 'sprint')).toBe('Shift');
  });
});
