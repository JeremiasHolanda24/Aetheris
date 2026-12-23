import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowDownToLine,
  ArrowUp,
  ArrowUpFromLine,
  Eye,
  Flame,
  Gauge,
  LocateFixed,
  Pickaxe,
  RotateCw,
  Settings,
  Smartphone,
  Store,
  Wind,
  X,
} from 'lucide-react';
import { VirtualInputs } from '../engine/FlightEngine';
import {
  CharacterCameraMode,
  LandingState,
  PlayerMode,
  StationKioskId,
} from '../types/simulation';

interface MobileControlsProps {
  visible: boolean;
  playerMode: PlayerMode;
  characterCamera: CharacterCameraMode;
  jetpackEnabled: boolean;
  dampenersEnabled: boolean;
  targetLocked: boolean;
  landingState: LandingState;
  canLand: boolean;
  collectAvailable?: boolean;
  collectLabel?: string;
  nearStationInteract?: boolean;
  stationInteractKiosk?: StationKioskId;
  stationInteractLabel?: string;
  showSettingsFallback?: boolean;
  isPortraitMobile: boolean;
  portraitDismissed: boolean;
  onDismissPortrait: () => void;
  onRequestLandscapeFullscreen: () => void;
  onToggleTargetLock: () => void;
  onToggleLanding: () => void;
  onToggleCharacterCamera: () => void;
  onToggleJetpack: () => void;
  onToggleDampeners: () => void;
  onInteractStation?: () => void;
  onOpenDock?: () => void;
  onVirtualInputChange: (inputs: VirtualInputs) => void;
}

export const MobileControls: React.FC<MobileControlsProps> = React.memo(
  ({
    visible,
    playerMode,
    characterCamera,
    jetpackEnabled,
    dampenersEnabled,
    targetLocked,
    landingState,
    canLand,
    collectAvailable = false,
    collectLabel = '',
    nearStationInteract = false,
    stationInteractKiosk = 'merchant',
    stationInteractLabel = '',
    showSettingsFallback = false,
    isPortraitMobile,
    portraitDismissed,
    onDismissPortrait,
    onRequestLandscapeFullscreen,
    onToggleTargetLock,
    onToggleLanding,
    onToggleCharacterCamera,
    onToggleJetpack,
    onToggleDampeners,
    onInteractStation,
    onOpenDock,
    onVirtualInputChange,
  }) => {
    const stickStateRef = useRef({ turn: 0, pitch: 0 });
    const pedalStateRef = useRef({
      thrustPressed: false,
      boostPressed: false,
      brakePressed: false,
      charUpPressed: false,
      charDownPressed: false,
      collectPressed: false,
    });

    const activeStickPointerRef = useRef<number | null>(null);
    const stickZoneRef = useRef<HTMLDivElement | null>(null);
    const puckRef = useRef<HTMLDivElement | null>(null);
    const stickActiveRef = useRef(false);
    const stickMetricsRef = useRef({
      cx: 0,
      cy: 0,
      maxRadius: 48,
      valid: false,
    });
    const lastEmittedStickRef = useRef({ turn: 0, pitch: 0 });
    const virtualInputRef = useRef<VirtualInputs>({
      turn: 0,
      pitch: 0,
      thrust: 0,
      boost: false,
      firing: false,
      charUp: false,
      charDown: false,
      collect: false,
    });

    const [pedalsUi, setPedalsUi] = useState({
      thrust: false,
      boost: false,
      brake: false,
      charUp: false,
      charDown: false,
      collect: false,
    });

    const applyStickVisual = useCallback(
      (dx: number, dy: number, active: boolean) => {
        const puck = puckRef.current;
        if (puck) {
          puck.style.transform = `translate3d(${dx.toFixed(1)}px, ${dy.toFixed(1)}px, 0)`;
        }
        if (stickActiveRef.current === active) return;
        stickActiveRef.current = active;

        const zone = stickZoneRef.current;
        if (zone) {
          zone.classList.toggle('bg-[#090c16]/80', active);
          zone.classList.toggle('border-amber-400/50', active);
          zone.classList.toggle('bg-[#090c16]/65', !active);
          zone.classList.toggle('border-white/15', !active);
        }
        if (puck) {
          puck.classList.toggle('bg-amber-500', active);
          puck.classList.toggle('border-amber-200', active);
          puck.classList.toggle('text-slate-950', active);
          puck.classList.toggle('bg-slate-800/90', !active);
          puck.classList.toggle('border-white/30', !active);
          puck.classList.toggle('text-slate-200', !active);
        }
      },
      [],
    );

    const measureStickMetrics = useCallback(() => {
      const el = stickZoneRef.current;
      if (!el) return false;
      const rect = el.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return false;
      stickMetricsRef.current.cx = rect.left + rect.width * 0.5;
      stickMetricsRef.current.cy = rect.top + rect.height * 0.5;
      stickMetricsRef.current.maxRadius = rect.width * 0.38;
      stickMetricsRef.current.valid = true;
      return true;
    }, []);

    const emitCombinedInputs = useCallback(
      (force = false) => {
        const { turn, pitch } = stickStateRef.current;
        if (!force) {
          const prev = lastEmittedStickRef.current;
          const snappedToEdge =
            (turn === 0 && prev.turn !== 0) ||
            (pitch === 0 && prev.pitch !== 0) ||
            (Math.abs(turn) === 1 && Math.abs(prev.turn) !== 1) ||
            (Math.abs(pitch) === 1 && Math.abs(prev.pitch) !== 1);
          if (
            !snappedToEdge &&
            Math.abs(turn - prev.turn) < 0.005 &&
            Math.abs(pitch - prev.pitch) < 0.005
          ) {
            return;
          }
        }
        lastEmittedStickRef.current.turn = turn;
        lastEmittedStickRef.current.pitch = pitch;

        const {
          thrustPressed,
          boostPressed,
          brakePressed,
          charUpPressed,
          charDownPressed,
          collectPressed,
        } = pedalStateRef.current;

        let pedalThrust = 0;
        if (thrustPressed || boostPressed) pedalThrust += 1;
        if (brakePressed) pedalThrust -= 0.5;

        const out = virtualInputRef.current;
        out.turn = turn;
        out.pitch = pitch;
        out.thrust = Math.max(-0.5, Math.min(1, pedalThrust));
        out.boost = boostPressed;
        out.firing = false;
        out.charUp = charUpPressed;
        out.charDown = charDownPressed;
        out.collect = collectPressed;
        onVirtualInputChange(out);
      },
      [onVirtualInputChange],
    );

    useEffect(() => {
      const invalidateStick = () => {
        stickMetricsRef.current.valid = false;
      };
      window.addEventListener('resize', invalidateStick, { passive: true });
      window.addEventListener('orientationchange', invalidateStick, {
        passive: true,
      });
      return () => {
        window.removeEventListener('resize', invalidateStick);
        window.removeEventListener('orientationchange', invalidateStick);
      };
    }, []);

    useEffect(() => {
      if (!visible) {
        stickStateRef.current.turn = 0;
        stickStateRef.current.pitch = 0;
        pedalStateRef.current.thrustPressed = false;
        pedalStateRef.current.boostPressed = false;
        pedalStateRef.current.brakePressed = false;
        pedalStateRef.current.charUpPressed = false;
        pedalStateRef.current.charDownPressed = false;
        pedalStateRef.current.collectPressed = false;
        activeStickPointerRef.current = null;
        stickMetricsRef.current.valid = false;
        applyStickVisual(0, 0, false);
        setPedalsUi({
          thrust: false,
          boost: false,
          brake: false,
          charUp: false,
          charDown: false,
          collect: false,
        });
        emitCombinedInputs(true);
      }
    }, [visible, applyStickVisual, emitCombinedInputs]);

    const updateStickFromPointer = (clientX: number, clientY: number) => {
      const metrics = stickMetricsRef.current;
      if (!metrics.valid && !measureStickMetrics()) return;
      const { cx, cy, maxRadius } = metrics;

      let dx = clientX - cx;
      let dy = clientY - cy;
      const distSq = dx * dx + dy * dy;

      if (distSq > maxRadius * maxRadius) {
        const scale = maxRadius / Math.sqrt(distSq);
        dx *= scale;
        dy *= scale;
      }

      const normX = dx / maxRadius;
      const normY = dy / maxRadius;

      const deadzone = 0.12;
      const rawTurn = -normX;
      const turn =
        Math.abs(rawTurn) < deadzone
          ? 0
          : (Math.sign(rawTurn) * (Math.abs(rawTurn) - deadzone)) /
            (1 - deadzone);

      const rawPitch = -normY;
      const pitch =
        Math.abs(rawPitch) < deadzone
          ? 0
          : (Math.sign(rawPitch) * (Math.abs(rawPitch) - deadzone)) /
            (1 - deadzone);

      stickStateRef.current.turn = turn;
      stickStateRef.current.pitch = pitch;
      applyStickVisual(dx, dy, true);
      emitCombinedInputs(false);
    };

    const handleStickPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
      if (activeStickPointerRef.current !== null) return;
      e.preventDefault();
      e.currentTarget.setPointerCapture(e.pointerId);
      activeStickPointerRef.current = e.pointerId;
      measureStickMetrics();
      updateStickFromPointer(e.clientX, e.clientY);
    };

    const handleStickPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
      if (activeStickPointerRef.current !== e.pointerId) return;
      e.preventDefault();
      updateStickFromPointer(e.clientX, e.clientY);
    };

    const handleStickPointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
      if (activeStickPointerRef.current !== e.pointerId) return;
      e.preventDefault();
      activeStickPointerRef.current = null;
      stickStateRef.current.turn = 0;
      stickStateRef.current.pitch = 0;
      applyStickVisual(0, 0, false);
      emitCombinedInputs(true);
    };

    const setPedal = (
      key:
        | 'thrustPressed'
        | 'boostPressed'
        | 'brakePressed'
        | 'charUpPressed'
        | 'charDownPressed'
        | 'collectPressed',
      pressed: boolean,
    ) => {
      pedalStateRef.current[key] = pressed;
      setPedalsUi({
        thrust: pedalStateRef.current.thrustPressed,
        boost: pedalStateRef.current.boostPressed,
        brake: pedalStateRef.current.brakePressed,
        charUp: pedalStateRef.current.charUpPressed,
        charDown: pedalStateRef.current.charDownPressed,
        collect: pedalStateRef.current.collectPressed,
      });
      emitCombinedInputs(true);
    };

    return (
      <>
        {/* Portrait Orientation Prompt on Mobile Devices */}
        {isPortraitMobile && !portraitDismissed && (
          <div className="fixed inset-0 z-40 flex items-center justify-center bg-[#05050d]/95 p-6">
            <div className="w-full max-w-sm bg-[#090c16] border border-white/15 rounded-2xl p-6 text-center shadow-2xl">
              <div className="mx-auto mb-4 w-14 h-14 rounded-xl bg-amber-500/15 border border-amber-400/35 flex items-center justify-center text-amber-400">
                <Smartphone className="w-7 h-7 -rotate-90" />
              </div>
              <h2 className="font-display text-lg font-semibold text-slate-100">
                Jogue na Horizontal
              </h2>
              <p className="mt-2 text-sm text-slate-300 leading-relaxed">
                Gire o celular para o modo paisagem para pilotar com o manche
                3D à esquerda e controles à direita.
              </p>
              <div className="mt-5 flex flex-col gap-2.5">
                <button
                  type="button"
                  onClick={onRequestLandscapeFullscreen}
                  className="w-full min-h-[46px] px-4 py-2.5 text-sm font-semibold bg-amber-500 hover:bg-amber-400 text-slate-950 rounded-xl transition-colors flex items-center justify-center gap-2 cursor-pointer"
                >
                  <RotateCw className="w-4 h-4" />
                  <span>Tela Cheia Horizontal</span>
                </button>
                <button
                  type="button"
                  onClick={onDismissPortrait}
                  className="w-full min-h-[44px] px-4 py-2 text-xs font-medium text-slate-300 hover:text-white bg-slate-900 border border-white/10 rounded-xl transition-colors cursor-pointer"
                >
                  Continuar na Vertical
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Dual-Thumb Landscape Touch Controls */}
        {visible && (
          <div className="pointer-events-none hidden [@media(min-height:220px)]:flex fixed inset-x-0 bottom-0 z-15 items-end justify-between px-5 pb-5 sm:px-8 sm:pb-6">
            {/* LEFT THUMB ZONE */}
            <div
              ref={stickZoneRef}
              onPointerDown={handleStickPointerDown}
              onPointerMove={handleStickPointerMove}
              onPointerUp={handleStickPointerUp}
              onPointerCancel={handleStickPointerUp}
              style={{
                touchAction: 'none',
                marginLeft: 'env(safe-area-inset-left)',
                marginBottom: 'env(safe-area-inset-bottom)',
              }}
              className="pointer-events-auto relative w-32 h-32 sm:w-36 sm:h-36 rounded-full border flex items-center justify-center bg-[#090c16]/65 border-white/15"
              aria-label={
                playerMode === 'character'
                  ? 'Analógico de movimento'
                  : 'Manche 3D (Direção, Subir e Descer)'
              }
            >
              <div className="absolute inset-x-4 h-px bg-white/10 pointer-events-none" />
              <div className="absolute inset-y-4 w-px bg-white/10 pointer-events-none" />
              <span className="absolute top-1.5 text-[9px] font-medium text-sky-300/90 pointer-events-none">
                {playerMode === 'character' ? '▲ Frente' : '▲ Subir'}
              </span>
              <span className="absolute bottom-1.5 text-[9px] font-medium text-slate-400 pointer-events-none">
                {playerMode === 'character' ? '▼ Trás' : '▼ Descer'}
              </span>
              <span className="absolute left-2.5 text-[11px] font-semibold text-slate-400 pointer-events-none">
                ‹
              </span>
              <span className="absolute right-2.5 text-[11px] font-semibold text-slate-400 pointer-events-none">
                ›
              </span>

              <div
                ref={puckRef}
                className="w-13 h-13 rounded-full border-2 pointer-events-none flex items-center justify-center bg-slate-800/90 border-white/30 text-slate-200"
                style={{
                  transform: 'translate3d(0px, 0px, 0)',
                  willChange: 'transform',
                }}
              >
                <div className="w-2.5 h-2.5 rounded-full bg-current opacity-80" />
              </div>
            </div>

            {/* RIGHT THUMB ZONE */}
            <div
              className="pointer-events-auto flex items-end gap-2.5 sm:gap-3"
              style={{
                touchAction: 'none',
                marginRight: 'env(safe-area-inset-right)',
                marginBottom: 'env(safe-area-inset-bottom)',
              }}
            >
              {playerMode === 'character' ? (
                <>
                  <div className="flex flex-col items-center gap-2">
                    {nearStationInteract && onInteractStation && (
                      <button
                        type="button"
                        onPointerDown={(e) => {
                          e.preventDefault();
                          e.stopPropagation();
                          onInteractStation();
                        }}
                        style={{ touchAction: 'none' }}
                        className="min-w-[88px] h-11 px-3 rounded-xl border-2 flex items-center justify-center gap-1.5 transition-transform active:scale-95 cursor-pointer bg-violet-500 text-white border-violet-200 font-bold"
                        aria-label={`Usar ${stationInteractLabel || 'terminal da estação'}`}
                      >
                        <Store className="w-3.5 h-3.5" />
                        <span className="text-[10px] font-bold tracking-wide leading-none">
                          {stationInteractKiosk === 'lounge'
                            ? 'CONVERSAR'
                            : stationInteractKiosk === 'workshop'
                              ? 'OFICINA'
                              : stationInteractKiosk === 'dispatch'
                                ? 'DESPACHO'
                                : stationInteractKiosk === 'service'
                                  ? 'SERVIÇOS'
                                  : 'USAR'}
                        </span>
                      </button>
                    )}

                    {collectAvailable && (
                      <button
                        type="button"
                        onPointerDown={(e) => {
                          e.preventDefault();
                          e.currentTarget.setPointerCapture(e.pointerId);
                          setPedal('collectPressed', true);
                        }}
                        onPointerUp={(e) => {
                          e.preventDefault();
                          setPedal('collectPressed', false);
                        }}
                        onPointerCancel={() => setPedal('collectPressed', false)}
                        style={{ touchAction: 'none' }}
                        className={`min-w-[82px] h-11 px-2.5 rounded-xl border-2 flex items-center justify-center gap-1 transition-transform active:scale-95 cursor-pointer ${
                          pedalsUi.collect
                            ? 'bg-cyan-400 text-slate-950 border-cyan-100 font-bold'
                            : 'bg-cyan-500/20 text-cyan-200 border-cyan-400/60 font-semibold'
                        }`}
                        aria-label={`Coletar ${collectLabel}`}
                      >
                        <Pickaxe className="w-3.5 h-3.5" />
                        <span className="text-[10px] font-bold tracking-wide leading-none">
                          COLETAR
                        </span>
                      </button>
                    )}

                    <button
                      type="button"
                      onPointerDown={(e) => {
                        e.preventDefault();
                        e.stopPropagation();
                        onToggleLanding();
                      }}
                      style={{ touchAction: 'none' }}
                      className="min-w-[74px] h-10 px-2.5 rounded-xl border-2 flex items-center justify-center gap-1 transition-transform active:scale-95 cursor-pointer bg-amber-500/90 text-slate-950 border-amber-200 font-bold"
                      aria-label="Entrar na nave e decolar"
                    >
                      <ArrowUpFromLine className="w-3.5 h-3.5" />
                      <span className="text-[10px] font-bold tracking-wide leading-none">
                        DECOLAR
                      </span>
                    </button>

                    <button
                      type="button"
                      onPointerDown={(e) => {
                        e.preventDefault();
                        e.stopPropagation();
                        onToggleCharacterCamera();
                      }}
                      style={{ touchAction: 'none' }}
                      className="min-w-[74px] h-10 px-2.5 rounded-xl border flex items-center justify-center gap-1 transition-transform active:scale-95 cursor-pointer bg-[#090c16]/85 text-slate-100 border-white/20"
                      aria-label="Alternar câmera 1ª ou 3ª pessoa"
                    >
                      <Eye className="w-3.5 h-3.5 text-sky-400" />
                      <span className="text-[10px] font-semibold leading-none">
                        {characterCamera === 'third' ? '3ª PES' : '1ª PES'}
                      </span>
                    </button>

                    <button
                      type="button"
                      onPointerDown={(e) => {
                        e.preventDefault();
                        e.stopPropagation();
                        onToggleDampeners();
                      }}
                      style={{ touchAction: 'none' }}
                      className={`min-w-[74px] h-10 px-2.5 rounded-xl border flex items-center justify-center gap-1 transition-transform active:scale-95 cursor-pointer ${
                        dampenersEnabled
                          ? 'bg-emerald-500/25 text-emerald-200 border-emerald-400/50'
                          : 'bg-[#090c16]/85 text-slate-400 border-white/15'
                      }`}
                      aria-label="Inercial"
                    >
                      <Wind className="w-3.5 h-3.5" />
                      <span className="text-[10px] font-semibold leading-none">
                        INERCIAL
                      </span>
                    </button>
                  </div>

                  <div className="flex flex-col items-end gap-2">
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onPointerDown={(e) => {
                          e.preventDefault();
                          e.stopPropagation();
                          onToggleJetpack();
                        }}
                        style={{ touchAction: 'none' }}
                        className={`w-16 h-12 rounded-2xl border flex flex-col items-center justify-center gap-0.5 transition-transform active:scale-95 cursor-pointer ${
                          jetpackEnabled
                            ? 'bg-sky-400 text-slate-950 border-sky-200 font-bold'
                            : 'bg-[#090c16]/85 text-slate-200 border-white/20'
                        }`}
                        aria-label="Jetpack"
                      >
                        <Flame className="w-4 h-4" />
                        <span className="text-[10px] font-semibold leading-none">
                          Jetpack
                        </span>
                      </button>

                      <button
                        type="button"
                        onPointerDown={(e) => {
                          e.preventDefault();
                          e.currentTarget.setPointerCapture(e.pointerId);
                          setPedal('boostPressed', true);
                        }}
                        onPointerUp={(e) => {
                          e.preventDefault();
                          setPedal('boostPressed', false);
                        }}
                        onPointerCancel={() => setPedal('boostPressed', false)}
                        style={{ touchAction: 'none' }}
                        className={`w-14 h-12 rounded-2xl border flex flex-col items-center justify-center gap-0.5 transition-transform active:scale-95 cursor-pointer ${
                          pedalsUi.boost
                            ? 'bg-amber-500 text-slate-950 border-amber-300'
                            : 'bg-[#090c16]/80 text-amber-300 border-amber-400/35'
                        }`}
                        aria-label="Correr / Impulso"
                      >
                        <Gauge className="w-4 h-4" />
                        <span className="text-[10px] font-semibold leading-none">
                          Correr
                        </span>
                      </button>
                    </div>

                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onPointerDown={(e) => {
                          e.preventDefault();
                          e.currentTarget.setPointerCapture(e.pointerId);
                          setPedal('charDownPressed', true);
                        }}
                        onPointerUp={(e) => {
                          e.preventDefault();
                          setPedal('charDownPressed', false);
                        }}
                        onPointerCancel={() => setPedal('charDownPressed', false)}
                        style={{ touchAction: 'none' }}
                        className={`w-16 h-14 rounded-2xl border flex flex-col items-center justify-center gap-0.5 transition-transform active:scale-95 cursor-pointer ${
                          pedalsUi.charDown
                            ? 'bg-slate-200 text-slate-950 border-white'
                            : 'bg-[#090c16]/80 text-slate-200 border-white/20'
                        }`}
                        aria-label="Descer / Agachar"
                      >
                        <ArrowDown className="w-4 h-4" />
                        <span className="text-[10px] font-semibold leading-none">
                          {jetpackEnabled ? 'Descer' : 'Agachar'}
                        </span>
                      </button>

                      <button
                        type="button"
                        onPointerDown={(e) => {
                          e.preventDefault();
                          e.currentTarget.setPointerCapture(e.pointerId);
                          setPedal('charUpPressed', true);
                        }}
                        onPointerUp={(e) => {
                          e.preventDefault();
                          setPedal('charUpPressed', false);
                        }}
                        onPointerCancel={() => setPedal('charUpPressed', false)}
                        style={{ touchAction: 'none' }}
                        className={`w-18 h-16 rounded-full border-2 flex flex-col items-center justify-center gap-0.5 transition-transform active:scale-95 cursor-pointer ${
                          pedalsUi.charUp
                            ? 'bg-sky-400 text-slate-950 border-sky-200'
                            : 'bg-[#090c16]/85 text-sky-300 border-sky-400/45'
                        }`}
                        aria-label="Pular / Subir"
                      >
                        <ArrowUp className="w-5 h-5" />
                        <span className="text-[11px] font-semibold leading-none">
                          {jetpackEnabled ? 'Subir' : 'Pular'}
                        </span>
                      </button>
                    </div>
                  </div>
                </>
              ) : (
                <>
                  <div className="flex flex-col items-center gap-2.5">
                    {(landingState === 'landed' ||
                      landingState === 'landing' ||
                      (landingState === 'flying' && canLand)) && (
                      <button
                        type="button"
                        onPointerDown={(e) => {
                          e.preventDefault();
                          e.stopPropagation();
                          onToggleLanding();
                        }}
                        style={{ touchAction: 'none' }}
                        className={`min-w-[74px] h-11 px-2.5 rounded-xl border-2 flex items-center justify-center gap-1 transition-transform active:scale-95 cursor-pointer ${
                          landingState === 'landing'
                            ? 'bg-rose-500/90 text-white border-rose-200 font-bold'
                            : landingState === 'landed'
                              ? 'bg-sky-500/90 text-slate-950 border-sky-200 font-bold'
                              : 'bg-emerald-500/90 text-slate-950 border-emerald-200 font-bold'
                        }`}
                        aria-label={
                          landingState === 'landing'
                            ? 'Cancelar pouso'
                            : landingState === 'landed'
                              ? 'Decolar'
                              : 'Pousar'
                        }
                      >
                        {landingState === 'landing' ? (
                          <X className="w-3.5 h-3.5" />
                        ) : landingState === 'landed' ? (
                          <ArrowUpFromLine className="w-3.5 h-3.5" />
                        ) : (
                          <ArrowDownToLine className="w-3.5 h-3.5" />
                        )}
                        <span className="text-[10px] font-bold tracking-wide leading-none">
                          {landingState === 'landing'
                            ? 'CANCELAR'
                            : landingState === 'landed'
                              ? 'DECOLAR'
                              : 'POUSAR'}
                        </span>
                      </button>
                    )}

                    <button
                      type="button"
                      onPointerDown={(e) => {
                        e.preventDefault();
                        e.stopPropagation();
                        onToggleTargetLock();
                      }}
                      style={{ touchAction: 'none' }}
                      className={`w-16 h-16 sm:w-18 sm:h-18 rounded-full border-2 flex flex-col items-center justify-center gap-0.5 transition-transform active:scale-95 cursor-pointer ${
                        targetLocked
                          ? 'bg-amber-500 text-slate-950 border-amber-200 font-bold'
                          : 'bg-[#090c16]/85 text-amber-300 border-amber-400/50'
                      }`}
                      aria-label="Travar Alvo"
                      aria-pressed={targetLocked}
                    >
                      <LocateFixed className="w-5 h-5" />
                      <span className="text-[10px] font-semibold leading-none text-center px-1">
                        {targetLocked ? 'Travado' : 'Travar'}
                      </span>
                    </button>

                    <button
                      type="button"
                      onPointerDown={(e) => {
                        e.preventDefault();
                        e.currentTarget.setPointerCapture(e.pointerId);
                        setPedal('brakePressed', true);
                      }}
                      onPointerUp={(e) => {
                        e.preventDefault();
                        setPedal('brakePressed', false);
                      }}
                      onPointerCancel={() => setPedal('brakePressed', false)}
                      style={{ touchAction: 'none' }}
                      className={`w-14 h-12 sm:w-16 sm:h-14 rounded-2xl border flex flex-col items-center justify-center gap-0.5 transition-transform active:scale-95 cursor-pointer ${
                        pedalsUi.brake
                          ? 'bg-rose-500 text-white border-rose-300'
                          : 'bg-[#090c16]/75 text-slate-200 border-white/15'
                      }`}
                      aria-label="Frear"
                    >
                      <span className="text-[11px] font-semibold leading-none">
                        Frear
                      </span>
                    </button>
                  </div>

                  <div className="flex flex-col items-end gap-2.5">
                    {showSettingsFallback && onOpenDock && (
                      <button
                        type="button"
                        onClick={onOpenDock}
                        className="w-10 h-10 rounded-xl bg-[#090c16]/80 border border-white/15 text-slate-200 hover:bg-slate-800/90 flex items-center justify-center transition-colors cursor-pointer"
                        aria-label="Abrir ajustes"
                        title="Ajustes (H)"
                      >
                        <Settings className="w-4 h-4" />
                      </button>
                    )}

                    <button
                      type="button"
                      onPointerDown={(e) => {
                        e.preventDefault();
                        e.currentTarget.setPointerCapture(e.pointerId);
                        setPedal('boostPressed', true);
                      }}
                      onPointerUp={(e) => {
                        e.preventDefault();
                        setPedal('boostPressed', false);
                      }}
                      onPointerCancel={() => setPedal('boostPressed', false)}
                      style={{ touchAction: 'none' }}
                      className={`w-16 h-14 sm:w-18 sm:h-15 rounded-2xl border flex flex-col items-center justify-center gap-0.5 transition-transform active:scale-95 cursor-pointer ${
                        pedalsUi.boost
                          ? 'bg-amber-500 text-slate-950 border-amber-300'
                          : 'bg-[#090c16]/80 text-amber-300 border-amber-400/35'
                      }`}
                      aria-label="Turbo"
                    >
                      <Flame className="w-4 h-4" />
                      <span className="text-[11px] font-semibold leading-none">
                        Turbo
                      </span>
                    </button>

                    <button
                      type="button"
                      onPointerDown={(e) => {
                        e.preventDefault();
                        e.currentTarget.setPointerCapture(e.pointerId);
                        setPedal('thrustPressed', true);
                      }}
                      onPointerUp={(e) => {
                        e.preventDefault();
                        setPedal('thrustPressed', false);
                      }}
                      onPointerCancel={() => setPedal('thrustPressed', false)}
                      style={{ touchAction: 'none' }}
                      className={`w-20 h-20 sm:w-22 sm:h-22 rounded-full border-2 flex flex-col items-center justify-center gap-1 transition-transform active:scale-95 cursor-pointer ${
                        pedalsUi.thrust
                          ? 'bg-sky-400 text-slate-950 border-sky-200'
                          : 'bg-[#090c16]/85 text-sky-300 border-sky-400/45'
                      }`}
                      aria-label="Acelerar"
                    >
                      <Gauge className="w-5 h-5" />
                      <span className="text-xs font-semibold leading-none">
                        Acelerar
                      </span>
                    </button>
                  </div>
                </>
              )}
            </div>
          </div>
        )}
      </>
    );
  },
);

MobileControls.displayName = 'MobileControls';
