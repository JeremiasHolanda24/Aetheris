import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowDownToLine,
  ArrowUp,
  ArrowUpFromLine,
  Eye,
  Flame,
  Footprints,
  Gauge,
  LocateFixed,
  LogIn,
  LogOut,
  Pickaxe,
  RotateCw,
  ScanLine,
  Settings,
  Smartphone,
  Store,
  Wind,
  X,
} from 'lucide-react';
import { VirtualInputs } from '../engine/FlightEngine';
import {
  CameraMode,
  CharacterCameraMode,
  LandingState,
  PlayerMode,
  ScannerMode,
  StationKioskId,
} from '../types/simulation';

interface MobileControlsProps {
  visible: boolean;
  playerMode: PlayerMode;
  cameraMode?: CameraMode;
  characterCamera: CharacterCameraMode;
  scannerMode?: ScannerMode;
  jetpackEnabled: boolean;
  dampenersEnabled: boolean;
  targetLocked: boolean;
  landingState: LandingState;
  canLand: boolean;
  canBoardShip?: boolean;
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
  onToggleScannerMode?: () => void;
  onToggleLanding: () => void;
  onExitShip?: () => void;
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
    cameraMode = 'chase',
    characterCamera,
    scannerMode = 'scan',
    jetpackEnabled,
    dampenersEnabled,
    targetLocked,
    landingState,
    canLand,
    canBoardShip = false,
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
    onToggleScannerMode,
    onToggleLanding,
    onExitShip,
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
    const stickSprintHintRef = useRef<HTMLDivElement | null>(null);
    const stickActiveRef = useRef(false);
    const stickSprintingRef = useRef(false);
    const autoSprintRef = useRef(false);
    const sprintLockedRef = useRef(false);
    const dragLockHoverRef = useRef(false);
    const [sprintLockedUi, setSprintLockedUi] = useState(false);
    const [dragLockHoverUi, setDragLockHoverUi] = useState(false);
    const stickMetricsRef = useRef({
      cx: 0,
      cy: 0,
      maxRadius: 48,
      valid: false,
    });
    const lastEmittedStickRef = useRef({ turn: 0, pitch: 0, boost: false });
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
      (dx: number, dy: number, active: boolean, sprinting = false) => {
        const puck = puckRef.current;
        if (puck) {
          puck.style.transform = `translate3d(${dx.toFixed(1)}px, ${dy.toFixed(1)}px, 0)`;
        }
        if (
          stickActiveRef.current === active &&
          stickSprintingRef.current === sprinting
        ) {
          return;
        }
        stickActiveRef.current = active;
        stickSprintingRef.current = sprinting;

        const zone = stickZoneRef.current;
        if (zone) {
          zone.classList.toggle('border-[var(--hud-amber)]', active || sprinting);
          zone.classList.toggle('bg-[#0b1020]/70', active || sprinting);
          zone.classList.toggle('border-[var(--hud-border)]', !active && !sprinting);
          zone.classList.toggle('bg-[#0b1020]/45', !active && !sprinting);
        }
        if (puck) {
          puck.classList.toggle('bg-[var(--hud-amber)]', sprinting);
          puck.classList.toggle('border-[var(--hud-amber-bright)]', sprinting);
          puck.classList.toggle('text-[#050812]', sprinting);
          puck.classList.toggle('bg-[#0b1020]/90', !sprinting);
          puck.classList.toggle('border-[var(--hud-cyan)]', !sprinting);
          puck.classList.toggle('text-[var(--hud-cyan-bright)]', !sprinting);
        }
        const sprintHint = stickSprintHintRef.current;
        if (sprintHint) {
          sprintHint.style.opacity = sprinting ? '1' : '0.45';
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
        const isChar = playerMode === 'character';
        const stickHeld = activeStickPointerRef.current !== null;
        const lockedSprint = isChar && sprintLockedRef.current;
        const turn = stickStateRef.current.turn;
        const pitch =
          lockedSprint && !stickHeld ? 1 : stickStateRef.current.pitch;

        const {
          thrustPressed,
          boostPressed,
          brakePressed,
          charUpPressed,
          charDownPressed,
          collectPressed,
        } = pedalStateRef.current;

        const effectiveBoost = isChar
          ? boostPressed || autoSprintRef.current || lockedSprint
          : boostPressed;

        if (!force) {
          const prev = lastEmittedStickRef.current;
          const snappedToEdge =
            (turn === 0 && prev.turn !== 0) ||
            (pitch === 0 && prev.pitch !== 0) ||
            (Math.abs(turn) === 1 && Math.abs(prev.turn) !== 1) ||
            (Math.abs(pitch) === 1 && Math.abs(prev.pitch) !== 1);
          if (
            !snappedToEdge &&
            prev.boost === effectiveBoost &&
            Math.abs(turn - prev.turn) < 0.005 &&
            Math.abs(pitch - prev.pitch) < 0.005
          ) {
            return;
          }
        }
        lastEmittedStickRef.current.turn = turn;
        lastEmittedStickRef.current.pitch = pitch;
        lastEmittedStickRef.current.boost = effectiveBoost;

        let pedalThrust = 0;
        if (brakePressed) {
          pedalThrust = -1;
        } else if (thrustPressed || (!isChar && boostPressed)) {
          pedalThrust = 1;
        }

        const out = virtualInputRef.current;
        out.turn = turn;
        out.pitch = pitch;
        out.thrust = Math.max(-0.5, Math.min(1, pedalThrust));
        out.boost = effectiveBoost;
        out.firing = false;
        out.charUp = charUpPressed;
        out.charDown = charDownPressed;
        out.collect = collectPressed;
        onVirtualInputChange(out);
      },
      [onVirtualInputChange, playerMode],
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
      if (!visible || playerMode !== 'character') {
        autoSprintRef.current = false;
        sprintLockedRef.current = false;
        dragLockHoverRef.current = false;
        setSprintLockedUi(false);
        setDragLockHoverUi(false);
      }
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
        applyStickVisual(0, 0, false, false);
        setPedalsUi({
          thrust: false,
          boost: false,
          brake: false,
          charUp: false,
          charDown: false,
          collect: false,
        });
        emitCombinedInputs(true);
      } else {
        emitCombinedInputs(true);
      }
    }, [visible, playerMode, applyStickVisual, emitCombinedInputs]);

    const setSprintLocked = useCallback(
      (locked: boolean) => {
        if (sprintLockedRef.current === locked) return;
        sprintLockedRef.current = locked;
        setSprintLockedUi(locked);
        if (activeStickPointerRef.current === null) {
          const puckY = locked ? -(stickMetricsRef.current.maxRadius * 0.72) : 0;
          applyStickVisual(0, puckY, locked, locked);
        }
        emitCombinedInputs(true);
      },
      [applyStickVisual, emitCombinedInputs],
    );

    const updateStickFromPointer = (clientX: number, clientY: number) => {
      const metrics = stickMetricsRef.current;
      if (!metrics.valid && !measureStickMetrics()) return;
      const { cx, cy, maxRadius } = metrics;

      const rawDx = clientX - cx;
      const rawDy = clientY - cy;
      let dx = rawDx;
      let dy = rawDy;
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

      if (playerMode === 'character') {
        // Cancel sprint lock when pulling the stick back
        if (sprintLockedRef.current && rawPitch < -0.35) {
          sprintLockedRef.current = false;
          setSprintLockedUi(false);
        }

        // Classic FPS auto-sprint on pushing stick nearly all the way forward (with hysteresis)
        const forwardZone = autoSprintRef.current
          ? rawPitch >= 0.72 && Math.abs(rawTurn) <= 0.65
          : rawPitch >= 0.84 && Math.abs(rawTurn) <= 0.55;
        autoSprintRef.current = forwardZone;

        // Drag-up-to-lock zone directly above the joystick
        const inLockZone =
          rawDy <= -(maxRadius * 1.25) && Math.abs(rawDx) <= maxRadius * 0.85;
        if (inLockZone !== dragLockHoverRef.current) {
          dragLockHoverRef.current = inLockZone;
          setDragLockHoverUi(inLockZone);
        }
      } else {
        autoSprintRef.current = false;
        if (dragLockHoverRef.current) {
          dragLockHoverRef.current = false;
          setDragLockHoverUi(false);
        }
      }

      stickStateRef.current.turn = turn;
      stickStateRef.current.pitch = pitch;
      const sprintingNow =
        playerMode === 'character' &&
        (autoSprintRef.current || sprintLockedRef.current);
      applyStickVisual(dx, dy, true, sprintingNow);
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
      const lockOnRelease =
        playerMode === 'character' && dragLockHoverRef.current;
      dragLockHoverRef.current = false;
      setDragLockHoverUi(false);
      activeStickPointerRef.current = null;
      autoSprintRef.current = false;
      stickStateRef.current.turn = 0;
      stickStateRef.current.pitch = 0;

      if (lockOnRelease) {
        sprintLockedRef.current = true;
        setSprintLockedUi(true);
      }

      const stillLocked =
        playerMode === 'character' && sprintLockedRef.current;
      if (stillLocked) {
        const lockPuckY = -(stickMetricsRef.current.maxRadius * 0.72);
        applyStickVisual(0, lockPuckY, true, true);
      } else {
        applyStickVisual(0, 0, false, false);
      }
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

        {/* Top-Right Camera View Toggle (1st / 3rd person) for both Character & Ship */}
        {visible && (
          <button
            type="button"
            onPointerDown={(e) => {
              e.preventDefault();
              e.stopPropagation();
              onToggleCharacterCamera();
            }}
            style={{
              touchAction: 'none',
              top: 'calc(env(safe-area-inset-top) + 92px)',
              right: 'calc(env(safe-area-inset-right) + 12px)',
            }}
            className="pointer-events-auto hidden [@media(min-height:220px)]:flex fixed z-15 hud-btn min-w-[64px] h-[44px] px-2.5 items-center justify-center gap-1.5 cursor-pointer text-slate-200"
            aria-label={
              playerMode === 'ship'
                ? 'Alternar câmera cabine ou 3ª pessoa'
                : 'Alternar câmera 1ª ou 3ª pessoa'
            }
          >
            <Eye className="w-4 h-4 text-[var(--hud-cyan)]" aria-hidden="true" />
            <span className="hud-label text-[11px] font-semibold leading-none">
              {playerMode === 'ship'
                ? cameraMode === 'cockpit'
                  ? '1ª'
                  : '3ª'
                : characterCamera === 'third'
                  ? '3ª'
                  : '1ª'}
            </span>
          </button>
        )}

        {/* Dual-Thumb Landscape Touch Controls */}
        {visible && (
          <div className="pointer-events-none hidden [@media(min-height:220px)]:flex fixed inset-x-0 bottom-0 z-15 items-end justify-between px-5 pb-5 sm:px-8 sm:pb-6">
            {/* LEFT THUMB ZONE */}
            <div
              className="pointer-events-none flex flex-col items-center gap-2.5"
              style={{
                marginLeft: 'env(safe-area-inset-left)',
                marginBottom: 'env(safe-area-inset-bottom)',
              }}
            >
              {playerMode === 'character' && (
                <button
                  type="button"
                  onPointerDown={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    setSprintLocked(!sprintLockedRef.current);
                  }}
                  style={{ touchAction: 'none' }}
                  className={`pointer-events-auto w-11 h-11 rounded-full border flex items-center justify-center cursor-pointer transition-colors hud-focus ${
                    sprintLockedUi || dragLockHoverUi
                      ? 'hud-btn-active-amber scale-105'
                      : 'bg-[#0b1020]/75 border-[var(--hud-border-amber)] text-[var(--hud-amber-bright)]'
                  }`}
                  aria-label="Travar corrida automática"
                  aria-pressed={sprintLockedUi}
                >
                  <Footprints className="w-4 h-4" aria-hidden="true" />
                </button>
              )}

              <div
                ref={stickZoneRef}
                onPointerDown={handleStickPointerDown}
                onPointerMove={handleStickPointerMove}
                onPointerUp={handleStickPointerUp}
                onPointerCancel={handleStickPointerUp}
                style={{ touchAction: 'none' }}
                className="pointer-events-auto relative w-32 h-32 sm:w-36 sm:h-36 rounded-full border flex items-center justify-center bg-[#0b1020]/45 border-[var(--hud-border)] transition-colors"
                aria-label={
                  playerMode === 'character'
                    ? 'Analógico de movimento (empurre para frente para correr)'
                    : 'Manche 3D (Direção, Subir e Descer)'
                }
              >
                <div className="absolute inset-x-5 h-px bg-white/10 pointer-events-none" />
                <div className="absolute inset-y-5 w-px bg-white/10 pointer-events-none" />
                <span className="absolute top-1.5 text-[9px] font-medium text-[var(--hud-cyan-bright)]/80 pointer-events-none">
                  ▲
                </span>
                {playerMode === 'character' && (
                  <div
                    ref={stickSprintHintRef}
                    style={{ opacity: 0.45 }}
                    className="absolute top-4 text-[8px] font-bold hud-label text-[var(--hud-amber-bright)] pointer-events-none"
                  >
                    CORRER
                  </div>
                )}
                <span className="absolute bottom-1.5 text-[9px] font-medium text-[var(--hud-muted)] pointer-events-none">
                  ▼
                </span>
                <span className="absolute left-2 text-[10px] font-medium text-[var(--hud-muted)] pointer-events-none">
                  ‹
                </span>
                <span className="absolute right-2 text-[10px] font-medium text-[var(--hud-muted)] pointer-events-none">
                  ›
                </span>

                <div
                  ref={puckRef}
                  className="w-12 h-12 rounded-full border pointer-events-none flex items-center justify-center bg-[#0b1020]/90 border-[var(--hud-cyan)] text-[var(--hud-cyan-bright)]"
                  style={{
                    transform: 'translate3d(0px, 0px, 0)',
                    willChange: 'transform',
                  }}
                >
                  <div className="w-2 h-2 rounded-full bg-current opacity-85" />
                </div>
              </div>
            </div>

            {/* RIGHT THUMB ZONE */}
            <div
              className="pointer-events-none flex items-end gap-2.5 sm:gap-3"
              style={{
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
                        className="pointer-events-auto hud-btn min-w-[84px] h-[44px] px-3 flex items-center justify-center gap-1.5 cursor-pointer bg-[var(--hud-cyan)] text-[#050812] border-[var(--hud-cyan-bright)] font-bold"
                        aria-label={`Usar ${stationInteractLabel || 'terminal da estação'}`}
                      >
                        <Store className="w-3.5 h-3.5" aria-hidden="true" />
                        <span className="hud-label text-[10px] leading-none">
                          {stationInteractKiosk === 'lounge'
                            ? 'FALAR'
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
                        className={`pointer-events-auto hud-btn min-w-[80px] h-[44px] px-2.5 flex items-center justify-center gap-1 cursor-pointer ${
                          pedalsUi.collect
                            ? 'hud-btn-active-cyan'
                            : 'border-[var(--hud-border)] text-[var(--hud-cyan-bright)]'
                        }`}
                        aria-label={`Coletar ${collectLabel}`}
                      >
                        <Pickaxe className="w-3.5 h-3.5" aria-hidden="true" />
                        <span className="hud-label text-[10px] font-semibold leading-none">
                          COLETAR
                        </span>
                      </button>
                    )}

                    {!nearStationInteract && characterCamera === 'first' && (
                      <div className="flex items-stretch gap-1">
                        {onToggleScannerMode && (
                          <button
                            type="button"
                            onPointerDown={(e) => {
                              e.preventDefault();
                              e.stopPropagation();
                              onToggleScannerMode();
                            }}
                            style={{ touchAction: 'none' }}
                            className={`pointer-events-auto hud-btn w-[44px] h-[44px] flex items-center justify-center cursor-pointer ${
                              scannerMode === 'scan'
                                ? 'border-amber-400/55 text-amber-300'
                                : 'border-sky-400/55 text-sky-300'
                            }`}
                            aria-label={
                              scannerMode === 'scan'
                                ? 'Mudar para modo coleta'
                                : 'Mudar para modo scanner'
                            }
                            aria-pressed={scannerMode === 'mine'}
                          >
                            {scannerMode === 'scan' ? (
                              <Pickaxe className="w-4 h-4" aria-hidden="true" />
                            ) : (
                              <ScanLine className="w-4 h-4" aria-hidden="true" />
                            )}
                          </button>
                        )}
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
                          className={`pointer-events-auto hud-btn min-w-[82px] h-[44px] px-2.5 flex items-center justify-center gap-1.5 cursor-pointer ${
                            pedalsUi.collect
                              ? scannerMode === 'scan'
                                ? 'hud-btn-active-cyan'
                                : 'hud-btn-active-amber'
                              : scannerMode === 'scan'
                                ? 'border-sky-400/55 text-sky-200'
                                : 'border-amber-400/60 text-amber-200'
                          }`}
                          aria-label={
                            scannerMode === 'scan'
                              ? 'Segurar para escanear'
                              : 'Segurar para coletar'
                          }
                        >
                          {scannerMode === 'scan' ? (
                            <ScanLine className="w-3.5 h-3.5" aria-hidden="true" />
                          ) : (
                            <Pickaxe className="w-3.5 h-3.5" aria-hidden="true" />
                          )}
                          <span className="hud-label text-[10px] font-semibold leading-none">
                            {scannerMode === 'scan' ? 'SCAN' : 'COLETAR'}
                          </span>
                        </button>
                      </div>
                    )}

                    {canBoardShip && (
                      <button
                        type="button"
                        onPointerDown={(e) => {
                          e.preventDefault();
                          e.stopPropagation();
                          onToggleLanding();
                        }}
                        style={{ touchAction: 'none' }}
                        className="pointer-events-auto hud-btn min-w-[78px] h-[44px] px-2.5 flex items-center justify-center gap-1 cursor-pointer border-[var(--hud-border-amber)] text-[var(--hud-amber-bright)] font-semibold"
                        aria-label="Entrar na nave"
                      >
                        <LogIn className="w-3.5 h-3.5" aria-hidden="true" />
                        <span className="hud-label text-[10px] leading-none">
                          ENTRAR
                        </span>
                      </button>
                    )}

                    <button
                      type="button"
                      onPointerDown={(e) => {
                        e.preventDefault();
                        e.stopPropagation();
                        onToggleDampeners();
                      }}
                      style={{ touchAction: 'none' }}
                      className={`pointer-events-auto hud-btn min-w-[78px] h-[44px] px-2.5 flex items-center justify-center gap-1 cursor-pointer ${
                        dampenersEnabled
                          ? 'hud-btn-active-green'
                          : 'text-[var(--hud-muted)]'
                      }`}
                      aria-label="Inercial"
                      aria-pressed={dampenersEnabled}
                    >
                      <Wind className="w-3.5 h-3.5" aria-hidden="true" />
                      <span className="hud-label text-[10px] leading-none">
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
                        className={`pointer-events-auto hud-btn w-16 h-12 flex flex-col items-center justify-center gap-0.5 cursor-pointer ${
                          jetpackEnabled
                            ? 'hud-btn-active-cyan'
                            : 'text-slate-200'
                        }`}
                        aria-label="Jetpack"
                        aria-pressed={jetpackEnabled}
                      >
                        <Flame className="w-4 h-4" aria-hidden="true" />
                        <span className="hud-label text-[9px] leading-none">
                          Jetpack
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
                        className={`pointer-events-auto hud-btn w-16 h-14 flex flex-col items-center justify-center gap-0.5 cursor-pointer ${
                          pedalsUi.charDown
                            ? 'bg-slate-200 text-[#050812] border-white font-bold'
                            : 'text-slate-200'
                        }`}
                        aria-label="Descer / Agachar"
                      >
                        <ArrowDown className="w-4 h-4" aria-hidden="true" />
                        <span className="hud-label text-[9px] leading-none">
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
                        className={`pointer-events-auto w-[72px] h-[72px] rounded-full border flex flex-col items-center justify-center gap-0.5 cursor-pointer transition-colors hud-focus ${
                          pedalsUi.charUp
                            ? 'hud-btn-active-cyan'
                            : 'bg-[#0b1020]/88 text-[var(--hud-cyan-bright)] border-[var(--hud-cyan)]'
                        }`}
                        aria-label="Pular / Subir"
                      >
                        <ArrowUp className="w-5 h-5" aria-hidden="true" />
                        <span className="hud-label text-[10px] leading-none">
                          {jetpackEnabled ? 'Subir' : 'Pular'}
                        </span>
                      </button>
                    </div>
                  </div>
                </>
              ) : (
                <>
                  <div className="flex flex-col items-center gap-2">
                    {(landingState === 'landed' ||
                      landingState === 'landing' ||
                      (landingState === 'flying' && canLand)) && (
                      <div className="flex items-center gap-1.5">
                        {landingState === 'landed' && onExitShip && (
                          <button
                            type="button"
                            onPointerDown={(e) => {
                              e.preventDefault();
                              e.stopPropagation();
                              onExitShip();
                            }}
                            style={{ touchAction: 'none' }}
                            className="pointer-events-auto hud-btn min-w-[70px] h-[44px] px-2.5 flex items-center justify-center gap-1 cursor-pointer border-[var(--hud-border-amber)] text-[var(--hud-amber-bright)] font-bold"
                            aria-label="Sair da nave"
                          >
                            <LogOut className="w-3.5 h-3.5" aria-hidden="true" />
                            <span className="hud-label text-[10px] leading-none">
                              SAIR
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
                          className={`pointer-events-auto hud-btn min-w-[78px] h-[44px] px-2.5 flex items-center justify-center gap-1 cursor-pointer font-bold ${
                            landingState === 'landing'
                              ? 'hud-btn-danger'
                              : landingState === 'landed'
                                ? 'hud-btn-active-cyan'
                                : 'hud-btn-active-green'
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
                            <X className="w-3.5 h-3.5" aria-hidden="true" />
                          ) : landingState === 'landed' ? (
                            <ArrowUpFromLine className="w-3.5 h-3.5" aria-hidden="true" />
                          ) : (
                            <ArrowDownToLine className="w-3.5 h-3.5" aria-hidden="true" />
                          )}
                          <span className="hud-label text-[10px] leading-none">
                            {landingState === 'landing'
                              ? 'CANCELAR'
                              : landingState === 'landed'
                                ? 'DECOLAR'
                                : 'POUSAR'}
                          </span>
                        </button>
                      </div>
                    )}

                    <button
                      type="button"
                      onPointerDown={(e) => {
                        e.preventDefault();
                        e.stopPropagation();
                        onToggleTargetLock();
                      }}
                      style={{ touchAction: 'none' }}
                      className={`pointer-events-auto w-16 h-16 sm:w-[68px] sm:h-[68px] rounded-full border flex flex-col items-center justify-center gap-0.5 cursor-pointer transition-colors hud-focus ${
                        targetLocked
                          ? 'hud-btn-active-amber'
                          : 'bg-[#0b1020]/88 text-[var(--hud-amber-bright)] border-[var(--hud-border-amber)]'
                      }`}
                      aria-label="Travar Alvo"
                      aria-pressed={targetLocked}
                    >
                      <LocateFixed className="w-5 h-5" aria-hidden="true" />
                      <span className="hud-label text-[9px] leading-none">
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
                      className={`pointer-events-auto hud-btn w-15 h-12 flex flex-col items-center justify-center cursor-pointer ${
                        pedalsUi.brake
                          ? 'bg-[var(--hud-red)] text-white border-[var(--hud-red-bright)] font-bold'
                          : 'text-slate-200'
                      }`}
                      aria-label="Frear"
                    >
                      <span className="hud-label text-[10px] leading-none">
                        Frear
                      </span>
                    </button>
                  </div>

                  <div className="flex flex-col items-end gap-2">
                    {showSettingsFallback && onOpenDock && (
                      <button
                        type="button"
                        onClick={onOpenDock}
                        className="pointer-events-auto hud-btn w-[44px] h-[44px] flex items-center justify-center cursor-pointer"
                        aria-label="Abrir menu de pausa"
                        title="Menu (Esc / H)"
                      >
                        <Settings className="w-4 h-4" aria-hidden="true" />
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
                      className={`pointer-events-auto hud-btn w-16 h-13 flex flex-col items-center justify-center gap-0.5 cursor-pointer ${
                        pedalsUi.boost
                          ? 'hud-btn-active-amber'
                          : 'text-[var(--hud-amber-bright)] border-[var(--hud-border-amber)]'
                      }`}
                      aria-label="Turbo"
                    >
                      <Flame className="w-4 h-4" aria-hidden="true" />
                      <span className="hud-label text-[10px] leading-none">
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
                      className={`pointer-events-auto w-[78px] h-[78px] sm:w-[84px] sm:h-[84px] rounded-full border flex flex-col items-center justify-center gap-0.5 cursor-pointer transition-colors hud-focus ${
                        pedalsUi.thrust
                          ? 'hud-btn-active-cyan'
                          : 'bg-[#0b1020]/88 text-[var(--hud-cyan-bright)] border-[var(--hud-cyan)]'
                      }`}
                      aria-label="Acelerar"
                    >
                      <Gauge className="w-5 h-5" aria-hidden="true" />
                      <span className="hud-label text-[10px] leading-none">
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
