import React, { useEffect, useState } from 'react';
import { RotateCcw } from 'lucide-react';
import {
  ACTIONS,
  ActionId,
  assignKey,
  bindingsEqualDefault,
  createDefaultKeyBindings,
  formatActionKeys,
  KeyBindings,
  RESERVED_CODES,
  resetAction,
} from '../../keyBindings';
import { HUD_TEXT_SCALES, HudTextScale } from '../../types/simulation';
import { ToggleRow } from './ToggleRow';

interface AccessibilityTabProps {
  reducedEffects: boolean;
  hudTextScale: HudTextScale;
  keyBindings: KeyBindings;
  isTouchDevice: boolean;
  onToggleReducedEffects: () => void;
  onSelectTextScale: (scale: HudTextScale) => void;
  onChangeKeyBindings: (bindings: KeyBindings) => void;
}

const SCALE_LABELS: Record<string, string> = {
  '1': 'Normal',
  '1.15': 'Grande',
  '1.3': 'Muito grande',
};

const actionLabel = (id: ActionId): string =>
  ACTIONS.find((a) => a.id === id)?.label ?? id;

export const AccessibilityTab: React.FC<AccessibilityTabProps> = ({
  reducedEffects,
  hudTextScale,
  keyBindings,
  isTouchDevice,
  onToggleReducedEffects,
  onSelectTextScale,
  onChangeKeyBindings,
}) => {
  const [listening, setListening] = useState<ActionId | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  useEffect(() => {
    if (!listening) return;
    const onKey = (e: KeyboardEvent): void => {
      // Captura a tecla antes do jogo e dos atalhos do menu
      e.preventDefault();
      e.stopPropagation();
      if (e.repeat) return;
      if (e.code === 'Escape') {
        setListening(null);
        setMessage(null);
        return;
      }
      if (RESERVED_CODES.has(e.code)) {
        setMessage('Essa tecla é reservada para menus. Escolha outra.');
        return;
      }
      const res = assignKey(keyBindings, listening, e.code);
      if (!res) {
        setMessage('Tecla não aceita. Escolha outra.');
        return;
      }
      onChangeKeyBindings(res.bindings);
      setMessage(
        res.displaced.length > 0
          ? `Tecla trocada com: ${res.displaced.map(actionLabel).join(', ')}.`
          : null,
      );
      setListening(null);
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [listening, keyBindings, onChangeKeyBindings]);

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-col gap-2">
        <h3 className="hud-label text-xs font-semibold text-[var(--hud-cyan-bright)]">
          Tamanho do texto da interface
        </h3>
        <div className="grid grid-cols-3 gap-1.5">
          {HUD_TEXT_SCALES.map((scale) => {
            const selected = hudTextScale === scale;
            return (
              <button
                key={scale}
                type="button"
                aria-pressed={selected}
                onClick={() => onSelectTextScale(scale)}
                className={`rounded border px-1 py-2 text-xs font-semibold transition-colors ${
                  selected
                    ? 'border-[var(--hud-cyan-bright)] bg-[var(--hud-cyan-bright)]/15 text-[var(--hud-cyan-bright)]'
                    : 'border-[var(--hud-border-subtle)] text-slate-300 hover:border-[var(--hud-cyan-bright)]/60'
                }`}
              >
                {SCALE_LABELS[String(scale)]}
              </button>
            );
          })}
        </div>
        <span className="text-[11px] text-[var(--hud-muted)]">
          Aumenta os textos do HUD e dos menus.
        </span>
      </div>

      <div className="flex flex-col gap-2 pt-3 border-t border-[var(--hud-border-subtle)]">
        <h3 className="hud-label text-xs font-semibold text-[var(--hud-cyan-bright)]">
          Movimento e efeitos
        </h3>
        <ToggleRow
          label="Reduzir efeitos"
          description="Sem tremor de câmera, sem variação de campo de visão, menos partículas e sem animações da interface"
          checked={reducedEffects}
          onToggle={onToggleReducedEffects}
        />
      </div>

      <div className="flex flex-col gap-2 pt-3 border-t border-[var(--hud-border-subtle)]">
        <div className="flex items-center justify-between gap-2">
          <h3 className="hud-label text-xs font-semibold text-[var(--hud-cyan-bright)]">
            Teclas (teclado)
          </h3>
          <button
            type="button"
            disabled={bindingsEqualDefault(keyBindings)}
            onClick={() => {
              onChangeKeyBindings(createDefaultKeyBindings());
              setListening(null);
              setMessage(null);
            }}
            className="hud-btn px-3 text-xs font-medium flex items-center gap-1.5 cursor-pointer text-slate-300 disabled:opacity-40"
          >
            <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Restaurar teclas</span>
          </button>
        </div>
        {isTouchDevice && (
          <span className="text-[11px] text-[var(--hud-muted)]">
            No toque, os controles ficam na tela. Estas teclas valem quando houver teclado.
          </span>
        )}
        <span className="text-[11px] text-[var(--hud-muted)]">
          Toque em uma tecla e pressione a nova. Esc cancela. Setas, Esc, H, B/I, T e M
          são fixas.
        </span>
        <div className="flex flex-col gap-1.5">
          {ACTIONS.map((action) => {
            const isListening = listening === action.id;
            const isDefault =
              formatActionKeys(keyBindings, action.id) ===
              formatActionKeys(createDefaultKeyBindings(), action.id);
            return (
              <div
                key={action.id}
                className="hud-panel-subtle px-3 py-2 flex items-center justify-between gap-2"
              >
                <span className="text-xs text-slate-200 min-w-0">{action.label}</span>
                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    aria-label={`Mudar tecla: ${action.label}`}
                    onClick={() => {
                      setMessage(null);
                      setListening(isListening ? null : action.id);
                    }}
                    className={`rounded border px-2.5 py-1.5 text-xs font-mono-tabular font-semibold min-w-[4.5rem] ${
                      isListening
                        ? 'border-[var(--hud-amber-bright)] text-[var(--hud-amber-bright)]'
                        : 'border-[var(--hud-border-subtle)] text-slate-100 hover:border-[var(--hud-cyan-bright)]/60'
                    }`}
                  >
                    {isListening ? 'Pressione…' : formatActionKeys(keyBindings, action.id)}
                  </button>
                  {!isDefault && (
                    <button
                      type="button"
                      aria-label={`Restaurar padrão: ${action.label}`}
                      onClick={() => {
                        onChangeKeyBindings(resetAction(keyBindings, action.id));
                        setMessage(null);
                      }}
                      className="rounded border border-[var(--hud-border-subtle)] p-1.5 text-slate-300 hover:border-[var(--hud-cyan-bright)]/60"
                    >
                      <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
        {message && (
          <span role="status" className="text-[11px] text-[var(--hud-amber-bright)]">
            {message}
          </span>
        )}
      </div>
    </div>
  );
};
