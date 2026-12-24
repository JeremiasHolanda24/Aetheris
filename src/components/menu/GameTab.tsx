import React from 'react';
import { ArrowDownToLine, Crosshair, Orbit } from 'lucide-react';

interface GameTabProps {
  onLaunchOrbit: () => void;
  onLandSurface: () => void;
  onRelocateTarget: () => void;
  onResume: () => void;
}

export const GameTab: React.FC<GameTabProps> = ({
  onLaunchOrbit,
  onLandSurface,
  onRelocateTarget,
  onResume,
}) => (
  <div className="flex flex-col gap-4">
    <div>
      <h3 className="hud-label text-xs font-semibold text-[var(--hud-cyan-bright)] mb-2">
        Ações rápidas
      </h3>
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
        <button
          type="button"
          onClick={() => {
            onLaunchOrbit();
            onResume();
          }}
          className="hud-btn px-3 py-2 text-xs font-medium flex items-center justify-center gap-2 cursor-pointer border-[var(--hud-border)] text-[var(--hud-cyan-bright)]"
          title="Lançar nave para o espaço em órbita do planeta"
        >
          <Orbit className="w-4 h-4 shrink-0" aria-hidden="true" />
          <span>Ir para Órbita</span>
        </button>

        <button
          type="button"
          onClick={() => {
            onLandSurface();
            onResume();
          }}
          className="hud-btn px-3 py-2 text-xs font-medium flex items-center justify-center gap-2 cursor-pointer border-[var(--hud-border-green)] text-[var(--hud-green)]"
          title="Voltar para voo baixo na superfície do planeta"
        >
          <ArrowDownToLine className="w-4 h-4 shrink-0" aria-hidden="true" />
          <span>Superfície</span>
        </button>

        <button
          type="button"
          onClick={onRelocateTarget}
          className="hud-btn px-3 py-2 text-xs font-medium flex items-center justify-center gap-2 cursor-pointer border-[var(--hud-border-amber)] text-[var(--hud-amber-bright)]"
          title="Alternar alvo entre superfície, órbita e lua"
        >
          <Crosshair className="w-4 h-4 shrink-0" aria-hidden="true" />
          <span>Novo Alvo</span>
        </button>
      </div>
    </div>

    <div className="pt-3 border-t border-[var(--hud-border-subtle)]">
      <h3 className="hud-label text-xs font-semibold text-slate-300 mb-2">
        Indicadores do HUD
      </h3>
      <dl className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-2 text-xs">
        <div className="flex items-center justify-between gap-2 border-b border-white/5 pb-1">
          <dt className="text-[var(--hud-cyan-bright)] font-mono-tabular">m/s · m</dt>
          <dd className="text-[var(--hud-muted)] text-right">Velocidade e altitude</dd>
        </div>
        <div className="flex items-center justify-between gap-2 border-b border-white/5 pb-1">
          <dt className="text-[var(--hud-green)] font-mono-tabular">ATM % / ESPAÇO</dt>
          <dd className="text-[var(--hud-muted)] text-right">Densidade atmosférica</dd>
        </div>
        <div className="flex items-center justify-between gap-2 border-b border-white/5 pb-1">
          <dt className="text-[var(--hud-amber-bright)] font-mono-tabular">RES / BAIXO</dt>
          <dd className="text-[var(--hud-muted)] text-right">Alerta de combustível</dd>
        </div>
        <div className="flex items-center justify-between gap-2 border-b border-white/5 pb-1">
          <dt className="text-[var(--hud-red-bright)] font-mono-tabular">DANO / CRÍT</dt>
          <dd className="text-[var(--hud-muted)] text-right">Alerta de casco</dd>
        </div>
      </dl>
      <p className="mt-3 text-[11px] text-[var(--hud-muted)] leading-relaxed">
        O progresso da expedição (créditos, mochila, combustível, casco e
        melhorias) é salvo automaticamente durante o jogo.
      </p>
    </div>
  </div>
);
