import React, { useEffect, useState } from 'react';
import {
  ChevronDown,
  ChevronUp,
  Gamepad2,
  Maximize2,
  Minimize2,
  Play,
  RotateCcw,
  SlidersHorizontal,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { SavedGameSummary } from '../engine/FlightEngine';

interface StartScreenProps {
  savedSummary: SavedGameSummary | null;
  isTouchDevice: boolean;
  isFullscreen: boolean;
  isMuted: boolean;
  dockOpen: boolean;
  controlsOpen: boolean;
  onStartContinue: () => void;
  onStartNew: () => void;
  onToggleControls: () => void;
  onToggleMute: () => void;
  onToggleFullscreen: () => void;
  onToggleDock: () => void;
}

const DESKTOP_CONTROLS: ReadonlyArray<{ keys: string; action: string }> = [
  { keys: 'W A S D / Setas', action: 'Pilotar nave ou caminhar a pé' },
  { keys: 'Espaço / Shift', action: 'Propulsor / Turbo (ou pular e correr)' },
  { keys: 'Clique esquerdo', action: 'Disparar feixe de energia' },
  { keys: 'L', action: 'Pousar, decolar ou desembarcar' },
  { keys: 'Q', action: 'Acionar sonar de exploração' },
  { keys: 'F', action: 'Coletar recursos ou interagir na estação' },
  { keys: 'B / I', action: 'Abrir mochila e carga' },
  { keys: 'C / V', action: 'Alternar câmera ou modo de voo' },
  { keys: 'H', action: 'Abrir painel de ajustes' },
];

const TOUCH_CONTROLS: ReadonlyArray<{ keys: string; action: string }> = [
  { keys: 'Joystick esquerdo', action: 'Direção, atitude e movimento' },
  { keys: 'Botões direitos', action: 'Propulsor, turbo, disparo e coleta' },
  { keys: 'Arrastar na tela', action: 'Olhar ao redor a pé ou na órbita' },
  { keys: 'Barra superior', action: 'Sonar, mochila, câmera, som e ajustes' },
];

export const StartScreen: React.FC<StartScreenProps> = React.memo(
  ({
    savedSummary,
    isTouchDevice,
    isFullscreen,
    isMuted,
    dockOpen,
    controlsOpen,
    onStartContinue,
    onStartNew,
    onToggleControls,
    onToggleMute,
    onToggleFullscreen,
    onToggleDock,
  }) => {
    const [confirmNewGame, setConfirmNewGame] = useState(false);

    useEffect(() => {
      if (!savedSummary) {
        setConfirmNewGame(false);
      }
    }, [savedSummary]);

    const fuelPct = savedSummary
      ? Math.round(
          Math.min(
            100,
            Math.max(
              0,
              (savedSummary.fuel / Math.max(savedSummary.maxFuel, 1)) * 100,
            ),
          ),
        )
      : 100;
    const hullPct = savedSummary
      ? Math.round(
          Math.min(
            100,
            Math.max(
              0,
              (savedSummary.hull / Math.max(savedSummary.maxHull, 1)) * 100,
            ),
          ),
        )
      : 100;

    return (
      <section
        aria-label="Tela inicial"
        className={`fixed inset-0 z-20 flex flex-col justify-between overflow-y-auto px-5 py-4 sm:px-10 sm:py-8 lg:px-16 lg:py-10 transition-opacity duration-200 motion-reduce:transition-none ${
          dockOpen ? 'opacity-30 pointer-events-none' : 'opacity-100'
        }`}
      >
        {/* Directional scrim preserves starfighter visibility on the right while keeping AA contrast on the left */}
        <div
          aria-hidden="true"
          className="fixed inset-0 -z-10 pointer-events-none bg-gradient-to-t from-[#05050d]/92 via-[#05050d]/58 to-[#05050d]/35 md:bg-gradient-to-r md:from-[#05050d]/92 md:via-[#05050d]/55 md:to-transparent"
        />

        {/* Top utility bar */}
        <header className="flex items-center justify-end gap-2 shrink-0">
          <button
            type="button"
            onClick={onToggleMute}
            className="min-h-[44px] px-3.5 py-2 rounded-lg border border-white/15 bg-[#090c16]/85 hover:bg-[#0f1629] hover:border-white/30 text-slate-200 text-xs sm:text-sm font-medium flex items-center gap-2 whitespace-nowrap shrink-0 cursor-pointer transition-colors motion-reduce:transition-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-400"
            aria-label={isMuted ? 'Ativar som' : 'Silenciar som'}
            aria-pressed={!isMuted}
          >
            {isMuted ? (
              <VolumeX className="w-4 h-4 text-rose-400" aria-hidden="true" />
            ) : (
              <Volume2 className="w-4 h-4 text-sky-400" aria-hidden="true" />
            )}
            <span>{isMuted ? 'Mudo' : 'Som'}</span>
          </button>

          <button
            type="button"
            onClick={onToggleFullscreen}
            className="min-h-[44px] px-3.5 py-2 rounded-lg border border-white/15 bg-[#090c16]/85 hover:bg-[#0f1629] hover:border-white/30 text-slate-200 text-xs sm:text-sm font-medium flex items-center gap-2 whitespace-nowrap shrink-0 cursor-pointer transition-colors motion-reduce:transition-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-400"
            aria-label={
              isFullscreen ? 'Sair da tela cheia' : 'Ativar tela cheia'
            }
          >
            {isFullscreen ? (
              <Minimize2 className="w-4 h-4 text-sky-400" aria-hidden="true" />
            ) : (
              <Maximize2 className="w-4 h-4 text-sky-400" aria-hidden="true" />
            )}
            <span>{isFullscreen ? 'Sair' : 'Tela cheia'}</span>
          </button>

          <button
            type="button"
            onClick={onToggleDock}
            className="min-h-[44px] px-3.5 py-2 rounded-lg border border-white/15 bg-[#090c16]/85 hover:bg-[#0f1629] hover:border-white/30 text-slate-200 text-xs sm:text-sm font-medium flex items-center gap-2 whitespace-nowrap shrink-0 cursor-pointer transition-colors motion-reduce:transition-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-400"
            aria-label="Abrir ajustes gráficos e de voo"
            aria-expanded={dockOpen}
          >
            <SlidersHorizontal
              className="w-4 h-4 text-amber-400"
              aria-hidden="true"
            />
            <span>Ajustes</span>
          </button>
        </header>

        {/* Main left-anchored hero column */}
        <div className="my-auto py-4 sm:py-6 max-w-xl">
          <p className="text-xs sm:text-sm font-medium uppercase tracking-[0.2em] text-sky-300">
            Exploração planetária e voo orbital
          </p>

          <h1 className="mt-2 font-display text-5xl sm:text-6xl lg:text-7xl font-bold tracking-tight text-slate-50 leading-none">
            Aetheris
          </h1>

          <p className="mt-3 sm:mt-4 max-w-md text-sm sm:text-base text-slate-300 leading-relaxed text-balance">
            Decole da superfície planetária, colete cristais e relíquias e voe
            até a estação orbital Aetheris-9.
          </p>

          {savedSummary && (
            <div className="mt-5 pt-3.5 border-t border-white/15 max-w-md">
              <div className="text-xs font-medium uppercase tracking-wider text-slate-400">
                Voo salvo · {savedSummary.reputationTitle}
              </div>
              <div className="mt-1 font-mono-tabular text-sm text-slate-100 flex flex-wrap items-center gap-x-2 gap-y-0.5">
                <span className="text-amber-300 font-semibold">
                  {savedSummary.credits} cr
                </span>
                <span className="text-slate-500" aria-hidden="true">
                  ·
                </span>
                <span>Casco {hullPct}%</span>
                <span className="text-slate-500" aria-hidden="true">
                  ·
                </span>
                <span>Combustível {fuelPct}%</span>
                {savedSummary.upgradesCount > 0 && (
                  <>
                    <span className="text-slate-500" aria-hidden="true">
                      ·
                    </span>
                    <span className="text-sky-300">
                      {savedSummary.upgradesCount}{' '}
                      {savedSummary.upgradesCount === 1
                        ? 'melhoria'
                        : 'melhorias'}
                    </span>
                  </>
                )}
              </div>
            </div>
          )}

          {/* Action cluster */}
          <div className="mt-6 flex flex-wrap items-center gap-3">
            {savedSummary ? (
              <button
                type="button"
                onClick={onStartContinue}
                className="min-h-[48px] px-6 py-3 rounded-lg bg-amber-500 hover:bg-amber-400 active:bg-amber-300 text-slate-950 font-display text-base font-bold tracking-wide flex items-center gap-2.5 whitespace-nowrap shrink-0 cursor-pointer transition-colors motion-reduce:transition-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-300"
              >
                <Play className="w-4 h-4 fill-current" aria-hidden="true" />
                <span>Continuar voo</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={onStartNew}
                className="min-h-[48px] px-6 py-3 rounded-lg bg-amber-500 hover:bg-amber-400 active:bg-amber-300 text-slate-950 font-display text-base font-bold tracking-wide flex items-center gap-2.5 whitespace-nowrap shrink-0 cursor-pointer transition-colors motion-reduce:transition-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-300"
              >
                <Play className="w-4 h-4 fill-current" aria-hidden="true" />
                <span>Iniciar voo</span>
              </button>
            )}

            {savedSummary &&
              (confirmNewGame ? (
                <div className="min-h-[48px] px-3 py-1.5 rounded-lg border border-rose-400/45 bg-[#190c14]/92 flex items-center gap-2">
                  <span className="text-xs font-medium text-rose-200 whitespace-nowrap">
                    Zerar progresso?
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      setConfirmNewGame(false);
                      onStartNew();
                    }}
                    className="min-h-[36px] px-3 py-1.5 rounded bg-rose-500 hover:bg-rose-400 text-white text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer transition-colors motion-reduce:transition-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-rose-300"
                  >
                    Confirmar
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmNewGame(false)}
                    className="min-h-[36px] px-2.5 py-1.5 rounded text-xs font-medium text-slate-300 hover:text-white whitespace-nowrap shrink-0 cursor-pointer transition-colors motion-reduce:transition-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-slate-300"
                  >
                    Cancelar
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => setConfirmNewGame(true)}
                  className="min-h-[48px] px-4 py-3 rounded-lg border border-white/15 bg-[#090c16]/85 hover:bg-[#0f1629] hover:border-white/30 text-slate-200 text-sm font-medium flex items-center gap-2 whitespace-nowrap shrink-0 cursor-pointer transition-colors motion-reduce:transition-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-400"
                >
                  <RotateCcw
                    className="w-4 h-4 text-rose-300"
                    aria-hidden="true"
                  />
                  <span>Novo jogo</span>
                </button>
              ))}

            <button
              type="button"
              onClick={onToggleControls}
              className={`min-h-[48px] px-4 py-3 rounded-lg border text-sm font-medium flex items-center gap-2 whitespace-nowrap shrink-0 cursor-pointer transition-colors motion-reduce:transition-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-400 ${
                controlsOpen
                  ? 'bg-sky-500/20 border-sky-400/50 text-sky-100'
                  : 'bg-[#090c16]/85 border-white/15 hover:bg-[#0f1629] hover:border-white/30 text-slate-200'
              }`}
              aria-expanded={controlsOpen}
              aria-controls="start-screen-controls-panel"
            >
              <Gamepad2
                className="w-4 h-4 text-sky-400"
                aria-hidden="true"
              />
              <span>Controles</span>
              {controlsOpen ? (
                <ChevronUp className="w-4 h-4" aria-hidden="true" />
              ) : (
                <ChevronDown className="w-4 h-4" aria-hidden="true" />
              )}
            </button>
          </div>

          {controlsOpen && (
            <div
              id="start-screen-controls-panel"
              className="mt-4 rounded-xl border border-white/15 bg-[#090c16]/94 p-4 sm:p-5 max-w-xl"
            >
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 sm:gap-6">
                <div>
                  <h2 className="text-xs font-semibold uppercase tracking-wider text-amber-300 mb-2">
                    {isTouchDevice ? 'Teclado (opcional)' : 'Teclado e mouse'}
                  </h2>
                  <dl className="space-y-1.5 text-xs">
                    {DESKTOP_CONTROLS.map((row) => (
                      <div
                        key={row.keys}
                        className="flex items-baseline justify-between gap-3 border-b border-white/5 pb-1 last:border-b-0 last:pb-0"
                      >
                        <dt className="font-mono-tabular text-slate-100 shrink-0">
                          {row.keys}
                        </dt>
                        <dd className="text-slate-400 text-right">
                          {row.action}
                        </dd>
                      </div>
                    ))}
                  </dl>
                </div>

                <div>
                  <h2 className="text-xs font-semibold uppercase tracking-wider text-sky-300 mb-2">
                    Toque (celular e tablet)
                  </h2>
                  <dl className="space-y-1.5 text-xs">
                    {TOUCH_CONTROLS.map((row) => (
                      <div
                        key={row.keys}
                        className="flex items-baseline justify-between gap-3 border-b border-white/5 pb-1 last:border-b-0 last:pb-0"
                      >
                        <dt className="font-medium text-slate-100 shrink-0">
                          {row.keys}
                        </dt>
                        <dd className="text-slate-400 text-right">
                          {row.action}
                        </dd>
                      </div>
                    ))}
                  </dl>
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Quiet bottom line matching telemetry style */}
        <footer className="text-xs text-slate-400 shrink-0">
          {isTouchDevice
            ? 'Toque em Iniciar para liberar os comandos em tela.'
            : 'Pressione Enter para decolar ou clique em Ajustes para calibrar o voo.'}
        </footer>
      </section>
    );
  },
);
