/**
 * Teclas remapeáveis. Cada ação guarda uma lista de `KeyboardEvent.code`
 * (a primeira é a "principal"; as demais são alternativas do padrão).
 * As setas do teclado continuam fixas (voar/olhar), assim como Esc, H, B/I, T e M (menus).
 */

export type ActionId =
  | 'forward'
  | 'back'
  | 'left'
  | 'right'
  | 'pitchUp'
  | 'pitchDown'
  | 'boost'
  | 'fire'
  | 'jump'
  | 'crouch'
  | 'sprint'
  | 'collect'
  | 'scanner'
  | 'jetpack'
  | 'dampeners'
  | 'land'
  | 'sonar'
  | 'cameraToggle';

/** Onde a ação vale: nave, astronauta, ambos ou global (conflita com tudo). */
export type ActionScope = 'ship' | 'character' | 'both' | 'global';

export interface ActionMeta {
  id: ActionId;
  label: string;
  scope: ActionScope;
}

export type KeyBindings = Record<ActionId, string[]>;

export const ACTIONS: ReadonlyArray<ActionMeta> = [
  { id: 'forward', label: 'Acelerar / Andar para frente', scope: 'both' },
  { id: 'back', label: 'Frear / Andar para trás', scope: 'both' },
  { id: 'left', label: 'Girar / Andar à esquerda', scope: 'both' },
  { id: 'right', label: 'Girar / Andar à direita', scope: 'both' },
  { id: 'pitchUp', label: 'Nave: subir o nariz', scope: 'ship' },
  { id: 'pitchDown', label: 'Nave: descer o nariz', scope: 'ship' },
  { id: 'boost', label: 'Nave: turbo', scope: 'ship' },
  { id: 'fire', label: 'Nave: atirar', scope: 'ship' },
  { id: 'jump', label: 'Astronauta: pular / subir', scope: 'character' },
  { id: 'crouch', label: 'Astronauta: agachar / descer', scope: 'character' },
  { id: 'sprint', label: 'Astronauta: correr', scope: 'character' },
  { id: 'collect', label: 'Astronauta: coletar / interagir', scope: 'character' },
  { id: 'scanner', label: 'Astronauta: scanner', scope: 'character' },
  { id: 'jetpack', label: 'Astronauta: jetpack', scope: 'character' },
  { id: 'dampeners', label: 'Astronauta: inercial', scope: 'character' },
  { id: 'land', label: 'Pousar / Decolar', scope: 'global' },
  { id: 'sonar', label: 'Sonar', scope: 'global' },
  { id: 'cameraToggle', label: 'Alternar 1ª/3ª pessoa', scope: 'global' },
];

export const ACTION_IDS: ReadonlyArray<ActionId> = ACTIONS.map((a) => a.id);

export const DEFAULT_KEY_BINDINGS: Readonly<KeyBindings> = {
  forward: ['KeyW'],
  back: ['KeyS'],
  left: ['KeyA'],
  right: ['KeyD'],
  pitchUp: ['KeyE', 'KeyR'],
  pitchDown: ['KeyC'],
  boost: ['Space', 'ShiftLeft'],
  fire: ['KeyF'],
  jump: ['Space'],
  crouch: ['KeyC', 'ControlLeft', 'ControlRight'],
  sprint: ['ShiftLeft', 'ShiftRight'],
  collect: ['KeyE'],
  scanner: ['KeyF'],
  jetpack: ['KeyX', 'KeyJ'],
  dampeners: ['KeyZ'],
  land: ['KeyL'],
  sonar: ['KeyQ'],
  cameraToggle: ['KeyV'],
};

/** Teclas que o jogo usa em menus ou que não podem ser atribuídas. */
export const RESERVED_CODES: ReadonlySet<string> = new Set([
  'Escape',
  'Enter',
  'Tab',
  'KeyH',
  'KeyB',
  'KeyI',
  'KeyT',
  'KeyM',
  'ArrowUp',
  'ArrowDown',
  'ArrowLeft',
  'ArrowRight',
  'MetaLeft',
  'MetaRight',
  'ContextMenu',
]);

export function createDefaultKeyBindings(): KeyBindings {
  const out = {} as KeyBindings;
  for (const id of ACTION_IDS) out[id] = [...DEFAULT_KEY_BINDINGS[id]];
  return out;
}

function scopesOverlap(a: ActionScope, b: ActionScope): boolean {
  if (a === 'ship' && b === 'character') return false;
  if (a === 'character' && b === 'ship') return false;
  return true;
}

function isValidCode(value: unknown): value is string {
  return (
    typeof value === 'string' &&
    value.length > 0 &&
    value.length <= 24 &&
    /^[A-Za-z0-9]+$/.test(value) &&
    !RESERVED_CODES.has(value)
  );
}

/**
 * Valida um valor lido do armazenamento. Ações ausentes ou inválidas voltam ao
 * padrão; teclas repetidas em ações que se sobrepõem fazem a ação inteira
 * voltar ao padrão.
 */
export function sanitizeKeyBindings(raw: unknown): KeyBindings {
  const out = createDefaultKeyBindings();
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) return out;
  const rec = raw as Record<string, unknown>;
  for (const id of ACTION_IDS) {
    const v = rec[id];
    if (!Array.isArray(v)) continue;
    const codes = v.filter(isValidCode).slice(0, 4);
    if (codes.length > 0) out[id] = Array.from(new Set(codes));
  }
  // Desfaz conflitos vindos de dados corrompidos ou editados à mão
  const hasConflict = (x: ActionMeta, y: ActionMeta): boolean =>
    scopesOverlap(x.scope, y.scope) && out[x.id].some((c) => out[y.id].includes(c));
  for (let i = 0; i < ACTIONS.length; i++) {
    for (let j = 0; j < i; j++) {
      if (hasConflict(ACTIONS[i], ACTIONS[j])) {
        out[ACTIONS[i].id] = [...DEFAULT_KEY_BINDINGS[ACTIONS[i].id]];
        break;
      }
    }
  }
  for (let i = 0; i < ACTIONS.length; i++) {
    for (let j = 0; j < i; j++) {
      if (hasConflict(ACTIONS[i], ACTIONS[j])) return createDefaultKeyBindings();
    }
  }
  return out;
}

export interface AssignResult {
  bindings: KeyBindings;
  /** Ações que perderam a tecla (e voltaram a ter uma livre, se possível). */
  displaced: ActionId[];
}

/**
 * Atribui `code` como tecla única da ação. Se outra ação que vale ao mesmo
 * tempo usava essa tecla, ela perde só essa tecla; se ficar sem nenhuma, recebe
 * a tecla principal antiga da ação alterada (troca), para nunca ficar sem comando.
 */
export function assignKey(
  current: KeyBindings,
  action: ActionId,
  code: string,
): AssignResult | null {
  if (!isValidCode(code)) return null;
  const meta = ACTIONS.find((a) => a.id === action);
  if (!meta) return null;
  const next = {} as KeyBindings;
  for (const id of ACTION_IDS) next[id] = [...current[id]];
  const oldPrimary = current[action][0];
  const displaced: ActionId[] = [];
  for (const other of ACTIONS) {
    if (other.id === action || !scopesOverlap(meta.scope, other.scope)) continue;
    if (!next[other.id].includes(code)) continue;
    next[other.id] = next[other.id].filter((c) => c !== code);
    displaced.push(other.id);
    if (next[other.id].length === 0 && oldPrimary && oldPrimary !== code) {
      next[other.id] = [oldPrimary];
    }
  }
  next[action] = [code];
  return { bindings: next, displaced };
}

/** Devolve uma ação às teclas padrão (alternativas só entram se estiverem livres). */
export function resetAction(current: KeyBindings, action: ActionId): KeyBindings {
  const meta = ACTIONS.find((a) => a.id === action);
  const [first, ...rest] = DEFAULT_KEY_BINDINGS[action];
  const res = assignKey(current, action, first);
  if (!meta || !res) return current;
  let next = res.bindings;
  for (const extra of rest) {
    const taken = ACTIONS.some(
      (o) =>
        o.id !== action && scopesOverlap(meta.scope, o.scope) && next[o.id].includes(extra),
    );
    if (!taken) next = { ...next, [action]: [...next[action], extra] };
  }
  return next;
}

export function bindingsEqualDefault(b: KeyBindings): boolean {
  return ACTION_IDS.every(
    (id) =>
      b[id].length === DEFAULT_KEY_BINDINGS[id].length &&
      b[id].every((c, i) => c === DEFAULT_KEY_BINDINGS[id][i]),
  );
}

/** Nome curto de uma tecla para exibir ao jogador. */
export function formatKeyCode(code: string): string {
  if (code.startsWith('Key')) return code.slice(3);
  if (code.startsWith('Digit')) return code.slice(5);
  if (code.startsWith('Numpad')) return `Num ${code.slice(6)}`;
  switch (code) {
    case 'Space':
      return 'Espaço';
    case 'ShiftLeft':
    case 'ShiftRight':
      return 'Shift';
    case 'ControlLeft':
    case 'ControlRight':
      return 'Ctrl';
    case 'AltLeft':
    case 'AltRight':
      return 'Alt';
    case 'Backspace':
      return 'Backspace';
    case 'Minus':
      return '-';
    case 'Equal':
      return '=';
    case 'Comma':
      return ',';
    case 'Period':
      return '.';
    case 'Slash':
      return '/';
    case 'Semicolon':
      return ';';
    case 'Quote':
      return "'";
    case 'BracketLeft':
      return '[';
    case 'BracketRight':
      return ']';
    case 'Backslash':
      return '\\';
    case 'Backquote':
      return '`';
    default:
      return code;
  }
}

/** Texto das teclas de uma ação ("E / R"); "—" se não tiver nenhuma. */
export function formatActionKeys(b: KeyBindings, action: ActionId): string {
  const codes = b[action];
  if (!codes || codes.length === 0) return '—';
  return Array.from(new Set(codes.map(formatKeyCode))).join(' / ');
}

// Cópia "ativa" usada por textos soltos da interface (ex.: dicas "[E] Coletar").
let activeBindings: KeyBindings = createDefaultKeyBindings();

export function setActiveKeyBindings(b: KeyBindings): void {
  activeBindings = b;
}

export function getActiveKeyBindings(): KeyBindings {
  return activeBindings;
}

export function getKeyLabel(action: ActionId): string {
  const codes = activeBindings[action];
  return codes && codes.length > 0 ? formatKeyCode(codes[0]) : '—';
}
