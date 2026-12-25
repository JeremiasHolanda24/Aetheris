import React from 'react';
import { ArrowDownToLine, CheckCircle2, Compass, Crosshair, Orbit } from 'lucide-react';
import { PlayerStateSnapshot } from '../../engine/playerState';
import { RESOURCES } from '../../engine/economy';

interface GameTabProps {
  player: PlayerStateSnapshot;
  onLaunchOrbit: () => void;
  onLandSurface: () => void;
  onRelocateTarget: () => void;
  onResume: () => void;
}

export const GameTab: React.FC<GameTabProps> = ({
  player,
  onLaunchOrbit,
  onLandSurface,
  onRelocateTarget,
  onResume,
}) => {
  const activeMissions = player.activeMissions;

  return (
    <div className="flex flex-col gap-4">
      <div>
        <h3 className="hud-label text-xs font-semibold text-[var(--hud-cyan-bright)] mb-2">
          Missões ativas ({activeMissions.length})
        </h3>
        {activeMissions.length === 0 ? (
          <div className="hud-panel-subtle px-3 py-2.5 text-xs text-[var(--hud-muted)] leading-relaxed">
            Nenhum contrato ativo. Pouse na estação e visite o Despacho para
            aceitar missões.
          </div>
        ) : (
          <div className="flex flex-col gap-2">
            {activeMissions.map((m) => {
              const current =
                m.type === 'collect'
                  ? m.resourceId
                    ? player.inventory[m.resourceId]
                    : 0
                  : m.type === 'explore'
                    ? m.visited
                      ? 1
                      : 0
                    : m.progress;
              const target = Math.max(1, m.targetCount);
              const clamped = Math.min(target, current);
              const pct = Math.round((clamped / target) * 100);
              const ready = clamped >= target;
              const typeLabel =
                m.type === 'collect'
                  ? m.resourceId
                    ? `Coleta · ${RESOURCES[m.resourceId].name}`
                    : 'Coleta'
                  : m.type === 'explore'
                    ? 'Exploração'
                    : 'Farol';

              return (
                <div
                  key={m.id}
                  className={`hud-panel-subtle p-2.5 border ${
                    ready
                      ? 'border-[var(--hud-border-green)]'
                      : 'border-[var(--hud-border-amber)]'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5 text-[10px] font-semibold hud-label text-[var(--hud-amber-bright)]">
                        {ready ? (
                          <CheckCircle2 className="w-3.5 h-3.5 text-[var(--hud-green)] shrink-0" aria-hidden="true" />
                        ) : (
                          <Compass className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                        )}
                        <span className={ready ? 'text-[var(--hud-green)]' : undefined}>
                          {typeLabel}
                        </span>
                      </div>
                      <p className="mt-0.5 text-xs font-semibold text-slate-100 leading-snug">
                        {m.title}
                      </p>
                    </div>
                    <span className="shrink-0 text-[10px] font-mono-tabular font-semibold text-[var(--hud-amber-bright)]">
                      +{m.rewardCredits} cr
                    </span>
                  </div>

                  <p className="mt-1 text-[11px] text-[var(--hud-muted)] leading-snug">
                    {ready
                      ? 'Objetivo concluído — entregue no Despacho da estação.'
                      : m.description}
                  </p>

                  <div className="mt-2 flex items-center gap-2">
                    <div className="flex-1 h-1.5 rounded-[2px] bg-slate-400/20 overflow-hidden">
                      <div
                        className="h-full"
                        style={{
                          width: `${pct}%`,
                          backgroundColor: ready
                            ? 'var(--hud-green)'
                            : 'var(--hud-amber)',
                        }}
                      />
                    </div>
                    <span className="text-[10px] font-mono-tabular text-slate-200 whitespace-nowrap">
                      {m.type === 'explore'
                        ? m.visited
                          ? 'Visitado'
                          : m.poiSectorLabel ?? 'Em aberto'
                        : `${clamped}/${target}`}
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      <div className="pt-3 border-t border-[var(--hud-border-subtle)]">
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
};
