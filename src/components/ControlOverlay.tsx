import React, { useImperativeHandle, useRef } from 'react';
import { CameraMode, ScannerMode, TelemetrySnapshot } from '../types/simulation';
import { ActionButtons } from './hud/ActionButtons';
import { CompassBar, CompassBarHandle } from './hud/CompassBar';
import { CreditsChip, CreditsChipHandle } from './hud/CreditsChip';
import { SonarButton, SonarButtonHandle } from './hud/SonarButton';
import { TopStatus, TopStatusHandle } from './hud/TopStatus';
import { PauseMenu, PauseMenuProps } from './menu/PauseMenu';

interface TelemetryHeaderProps {
  telemetry: TelemetrySnapshot;
  cameraMode?: CameraMode;
  cockpitMinimalHud?: boolean;
  showFps: boolean;
  debugEnabled?: boolean;
  onToggleDebugMode?: () => void;
  dockOpen: boolean;
  backpackOpen: boolean;
  isFullscreen: boolean;
  isTouchDevice: boolean;
  targetLocked: boolean;
  scannerMode?: ScannerMode;
  isMuted: boolean;
  dimmed: boolean;
  hideFuelHullBars?: boolean;
  onToggleDock: () => void;
  onToggleBackpack: () => void;
  onToggleFullscreen: () => void;
  onToggleTargetLock: () => void;
  onToggleScannerMode?: () => void;
  onToggleMute: () => void;
  onToggleCharacterCamera: () => void;
  onToggleJetpack: () => void;
  onToggleDampeners: () => void;
  onToggleLanding: () => void;
  onExitShip?: () => void;
  onTriggerSonar: () => void;
}

export interface TelemetryHeaderHandle {
  updateFuelHull: (
    fuel: number,
    maxFuel: number,
    hull: number,
    maxHull: number,
    reserveMode: boolean,
  ) => void;
  updateSonarCooldown: (cooldownProgress: number, cooldownSec: number) => void;
  updateFastTelemetry: (
    speed: number,
    altitude: number,
    inSpace: boolean,
    atmospherePct: number,
    isBoosting: boolean,
    turboCharge: number,
    turboExhausted: boolean,
    fps: number,
    playerMode: TelemetrySnapshot['playerMode'],
    altitudeActive?: boolean,
  ) => void;
  updateCompass: (
    headingDeg: number,
    stationAngle: number,
    stationActive: boolean,
    shipAngle: number,
    shipActive: boolean,
    beaconAngle: number,
    beaconActive: boolean,
    missionAngle: number,
    missionActive: boolean,
  ) => void;
}

export const TelemetryHeader = React.memo(
  React.forwardRef<TelemetryHeaderHandle, TelemetryHeaderProps>(
    (
      {
        telemetry,
        cameraMode = 'chase',
        cockpitMinimalHud = false,
        showFps,
        debugEnabled = false,
        onToggleDebugMode,
        dockOpen,
        backpackOpen,
        isTouchDevice,
        targetLocked,
        scannerMode = 'scan',
        dimmed,
        hideFuelHullBars = false,
        onToggleDock,
        onToggleBackpack,
        onToggleTargetLock,
        onToggleScannerMode,
        onToggleCharacterCamera,
        onToggleJetpack,
        onToggleDampeners,
        onToggleLanding,
        onExitShip,
        onTriggerSonar,
      },
      ref,
    ) => {
      const topStatusRef = useRef<TopStatusHandle | null>(null);
      const compassRef = useRef<CompassBarHandle | null>(null);
      const creditsChipRef = useRef<CreditsChipHandle | null>(null);
      const sonarRef = useRef<SonarButtonHandle | null>(null);

      useImperativeHandle(ref, () => ({
        updateFuelHull: (fuel, maxFuel, hull, maxHull, reserveMode) => {
          topStatusRef.current?.updateFuelHull(
            fuel,
            maxFuel,
            hull,
            maxHull,
            reserveMode,
          );
        },
        updateSonarCooldown: (cooldownProgress, cooldownSec) => {
          sonarRef.current?.updateCooldown(cooldownProgress, cooldownSec);
        },
        updateFastTelemetry: (
          speed,
          altitude,
          inSpace,
          atmospherePct,
          isBoosting,
          turboCharge,
          turboExhausted,
          fps,
          playerMode,
          altitudeActive,
        ) => {
          topStatusRef.current?.updateFastTelemetry(
            speed,
            altitude,
            inSpace,
            atmospherePct,
            isBoosting,
            turboCharge,
            turboExhausted,
            playerMode,
            altitudeActive,
          );
          creditsChipRef.current?.updateFps(fps);
        },
        updateCompass: (
          headingDeg,
          stationAngle,
          stationActive,
          shipAngle,
          shipActive,
          beaconAngle,
          beaconActive,
          missionAngle,
          missionActive,
        ) => {
          compassRef.current?.updateCompass(
            headingDeg,
            stationAngle,
            stationActive,
            shipAngle,
            shipActive,
            beaconAngle,
            beaconActive,
            missionAngle,
            missionActive,
          );
        },
      }));

      return (
        <>
          {/* Top-Left & Top-Right minimal HUD bar */}
          <header
            className={`pointer-events-none fixed top-2.5 sm:top-3 left-0 right-0 z-30 flex items-start justify-between gap-2 transition-opacity duration-150 ${
              dimmed ? 'opacity-20' : 'opacity-100'
            }`}
            style={{
              paddingLeft: 'max(0.75rem, env(safe-area-inset-left))',
              paddingRight: 'max(0.75rem, env(safe-area-inset-right))',
              paddingTop: 'env(safe-area-inset-top)',
            }}
          >
            {cockpitMinimalHud ? (
              <div aria-hidden="true" />
            ) : (
              <>
                <TopStatus
                  ref={topStatusRef}
                  telemetry={telemetry}
                  hideFuelHullBars={hideFuelHullBars}
                />

                <CompassBar ref={compassRef} />
              </>
            )}

            <CreditsChip
              ref={creditsChipRef}
              credits={telemetry.player.credits}
              inventoryCount={telemetry.player.inventoryCount}
              inventoryCapacity={telemetry.player.inventoryCapacity}
              backpackOpen={backpackOpen}
              menuOpen={dockOpen}
              showFps={showFps}
              debugEnabled={debugEnabled}
              initialFps={telemetry.fps}
              onToggleBackpack={onToggleBackpack}
              onToggleMenu={onToggleDock}
              onToggleDebugMode={onToggleDebugMode}
            />
          </header>

          {/* Right-side Sonar (circular, no text) + Desktop quick action buttons */}
          <div
            className={`pointer-events-none fixed right-3 sm:right-5 z-20 flex flex-col items-end gap-2.5 transition-opacity duration-150 ${
              dimmed ? 'opacity-20' : 'opacity-100'
            } ${
              isTouchDevice
                ? 'top-1/2 -translate-y-1/2'
                : 'bottom-5 sm:bottom-6'
            }`}
            style={{
              paddingRight: 'env(safe-area-inset-right)',
              paddingBottom: isTouchDevice ? undefined : 'env(safe-area-inset-bottom)',
            }}
          >
            <SonarButton ref={sonarRef} onTriggerSonar={onTriggerSonar} />

            {!isTouchDevice && (
              <ActionButtons
                playerMode={telemetry.playerMode}
                cameraMode={cameraMode}
                characterCamera={telemetry.characterCamera}
                landingState={telemetry.landingState}
                canBoardShip={telemetry.canBoardShip}
                scannerMode={scannerMode}
                jetpackEnabled={telemetry.jetpackEnabled}
                dampenersEnabled={telemetry.dampenersEnabled}
                targetLocked={targetLocked}
                onToggleCharacterCamera={onToggleCharacterCamera}
                onToggleScannerMode={onToggleScannerMode}
                onToggleJetpack={onToggleJetpack}
                onToggleDampeners={onToggleDampeners}
                onToggleLanding={onToggleLanding}
                onExitShip={onExitShip}
                onToggleTargetLock={onToggleTargetLock}
              />
            )}
          </div>
        </>
      );
    },
  ),
);

TelemetryHeader.displayName = 'TelemetryHeader';

export const ControlDock: React.FC<PauseMenuProps> = PauseMenu;
ControlDock.displayName = 'ControlDock';
