import React from 'react';
import {
  StationColliderAuditReport,
  StationLightLeakReport,
} from '../types/simulation';

export interface StationReportsProps {
  stationAuditReport: StationColliderAuditReport | null;
  stationAuditCopied: boolean;
  stationLeakReport: StationLightLeakReport | null;
  stationLeakCopied: boolean;
  onCopyAuditReport: () => void;
  onCloseAuditReport: () => void;
  onCopyLeakReport: () => void;
  onCloseLeakReport: () => void;
}

export const StationReports: React.FC<StationReportsProps> = React.memo(
  ({
    stationAuditReport,
    stationAuditCopied,
    stationLeakReport,
    stationLeakCopied,
    onCopyAuditReport,
    onCloseAuditReport,
    onCopyLeakReport,
    onCloseLeakReport,
  }) => {
    return (
      <>
        {stationAuditReport && (
          <div
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4"
            role="dialog"
            aria-modal="true"
            aria-label="Auditoria de Colisores da Estação"
          >
            <div className="w-full max-w-3xl max-h-[86vh] flex flex-col rounded-xl bg-[#090c16] border border-white/15 shadow-2xl p-4 sm:p-5">
              <div className="flex items-center justify-between gap-3 pb-3 border-b border-white/10">
                <div>
                  <h2 className="font-display text-base sm:text-lg font-semibold text-slate-100">
                    Auditoria de Colisores da Estação
                  </h2>
                  <p className="text-xs text-slate-400">
                    {stationAuditReport.totalPieces} peças (
                    {stationAuditReport.collidablePieces} colidíveis) ·{' '}
                    {stationAuditReport.colliderCounts.total} colisores ·
                    cobertura média{' '}
                    <span className="text-emerald-300 font-semibold">
                      {stationAuditReport.averageCoveragePct.toFixed(1)}%
                    </span>
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={onCopyAuditReport}
                    className="px-3 py-1.5 text-xs font-semibold rounded-md border bg-sky-500/20 hover:bg-sky-500/30 text-sky-200 border-sky-400/45 transition-colors cursor-pointer"
                  >
                    {stationAuditCopied ? 'Copiado!' : 'Copiar resultado'}
                  </button>
                  <button
                    type="button"
                    onClick={onCloseAuditReport}
                    className="px-3 py-1.5 text-xs font-medium rounded-md border bg-slate-800 hover:bg-slate-700 text-slate-200 border-white/15 transition-colors cursor-pointer"
                  >
                    Fechar
                  </button>
                </div>
              </div>

              <div className="mt-3 grid grid-cols-2 sm:grid-cols-3 gap-2 text-xs">
                <div className="rounded-lg bg-slate-900/90 border border-white/10 px-3 py-2">
                  <div className="text-slate-400">OBB / Cil / Esf</div>
                  <div className="font-mono-tabular text-slate-100 font-semibold">
                    {stationAuditReport.colliderCounts.obb} /{' '}
                    {stationAuditReport.colliderCounts.cyl} /{' '}
                    {stationAuditReport.colliderCounts.sphere}
                  </div>
                </div>
                <div className="rounded-lg bg-slate-900/90 border border-white/10 px-3 py-2">
                  <div className="text-slate-400">Nave / Pers / Ambos</div>
                  <div className="font-mono-tabular text-slate-100 font-semibold">
                    {stationAuditReport.colliderCounts.ship} /{' '}
                    {stationAuditReport.colliderCounts.char} /{' '}
                    {stationAuditReport.colliderCounts.both}
                  </div>
                </div>
                <div className="rounded-lg bg-slate-900/90 border border-white/10 px-3 py-2">
                  <div className="text-slate-400">Barreiras invisíveis</div>
                  <div className="font-mono-tabular text-sky-300 font-semibold">
                    {stationAuditReport.colliderCounts.invisible}
                  </div>
                </div>
                <div className="rounded-lg bg-slate-900/90 border border-white/10 px-3 py-2">
                  <div className="text-slate-400">
                    Abaixo de 100% / Vãos &gt; 0,8 m
                  </div>
                  <div
                    className={`font-mono-tabular font-semibold ${
                      stationAuditReport.under100Pieces.length === 0 &&
                      stationAuditReport.detectedGaps.length === 0
                        ? 'text-emerald-300'
                        : 'text-amber-300'
                    }`}
                  >
                    {stationAuditReport.under100Pieces.length} /{' '}
                    {stationAuditReport.detectedGaps.length}
                  </div>
                </div>
                <div className="rounded-lg bg-slate-900/90 border border-white/10 px-3 py-2">
                  <div className="text-slate-400">
                    Estanqueidade exterior (400)
                  </div>
                  <div
                    className={`font-mono-tabular font-semibold ${
                      stationAuditReport.watertightness.exteriorLeaks.length ===
                      0
                        ? 'text-emerald-300'
                        : 'text-amber-300'
                    }`}
                  >
                    {stationAuditReport.watertightness.exteriorWatertightPct.toFixed(
                      1,
                    )}
                    %
                  </div>
                </div>
                <div className="rounded-lg bg-slate-900/90 border border-white/10 px-3 py-2">
                  <div className="text-slate-400">
                    Varredura horiz. personagem
                  </div>
                  <div
                    className={`font-mono-tabular font-semibold ${
                      stationAuditReport.watertightness.charHorizLeaks
                        .length === 0
                        ? 'text-emerald-300'
                        : 'text-amber-300'
                    }`}
                  >
                    {stationAuditReport.watertightness.charHorizWatertightPct.toFixed(
                      1,
                    )}
                    %
                  </div>
                </div>
              </div>

              {(stationAuditReport.under100Pieces.length > 0 ||
                stationAuditReport.detectedGaps.length > 0) && (
                <div className="mt-3 max-h-40 overflow-auto rounded-lg border border-white/10 bg-slate-900/70">
                  <table className="w-full text-left text-xs border-collapse">
                    <thead className="sticky top-0 bg-slate-900 text-slate-400 border-b border-white/10">
                      <tr>
                        <th className="py-1.5 px-2.5 font-medium">
                          Peça / Módulo
                        </th>
                        <th className="py-1.5 px-2.5 font-medium">
                          Posição local
                        </th>
                        <th className="py-1.5 px-2.5 font-medium text-right">
                          Tamanho do vão
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-white/5 font-mono-tabular text-slate-200">
                      {stationAuditReport.under100Pieces.map((item) => (
                        <tr key={`cov-${item.id}`}>
                          <td className="py-1 px-2.5">
                            {item.id}{' '}
                            <span className="text-slate-400">
                              ({item.module})
                            </span>
                          </td>
                          <td className="py-1 px-2.5 text-slate-300">
                            ({item.localPos.join(', ')})
                          </td>
                          <td className="py-1 px-2.5 text-right text-amber-300">
                            {item.coveragePct.toFixed(1)}% ·{' '}
                            {item.maxGapMeters.toFixed(2)} m
                          </td>
                        </tr>
                      ))}
                      {stationAuditReport.detectedGaps.map((g, idx) => (
                        <tr key={`gap-${idx}-${g.pieceA}-${g.pieceB}`}>
                          <td className="py-1 px-2.5">
                            {g.pieceA} ↔ {g.pieceB}{' '}
                            <span className="text-slate-400">({g.module})</span>
                          </td>
                          <td className="py-1 px-2.5 text-slate-300">
                            ({g.localPos.join(', ')})
                          </td>
                          <td className="py-1 px-2.5 text-right text-amber-300">
                            {g.gapMeters.toFixed(2)} m
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}

              <pre className="mt-3 flex-1 overflow-auto rounded-lg bg-slate-950/90 border border-white/10 p-3 text-xs font-mono text-slate-200 whitespace-pre-wrap select-text">
                {stationAuditReport.formattedText}
              </pre>
            </div>
          </div>
        )}

        {stationLeakReport && (
          <div
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4"
            role="dialog"
            aria-modal="true"
            aria-label="Vazamentos de Luz da Estação"
          >
            <div className="w-full max-w-3xl max-h-[86vh] flex flex-col rounded-xl bg-[#090c16] border border-white/15 shadow-2xl p-4 sm:p-5">
              <div className="flex items-center justify-between gap-3 pb-3 border-b border-white/10">
                <div>
                  <h2 className="font-display text-base sm:text-lg font-semibold text-slate-100">
                    Vazamentos de Luz da Estação
                  </h2>
                  <p className="text-xs text-slate-400">
                    {stationLeakReport.totalRays} raios (
                    {stationLeakReport.effectiveRays} efetivos ·{' '}
                    {stationLeakReport.excludedIntentionalRays} aberturas
                    intencionais) · {stationLeakReport.drawCallsNear} draw calls
                    · {stationLeakReport.trianglesNear} triângulos (perto)
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={onCopyLeakReport}
                    className="px-3 py-1.5 text-xs font-semibold rounded-md border bg-sky-500/20 hover:bg-sky-500/30 text-sky-200 border-sky-400/45 transition-colors cursor-pointer"
                  >
                    {stationLeakCopied ? 'Copiado!' : 'Copiar'}
                  </button>
                  <button
                    type="button"
                    onClick={onCloseLeakReport}
                    className="px-3 py-1.5 text-xs font-medium rounded-md border bg-slate-800 hover:bg-slate-700 text-slate-200 border-white/15 transition-colors cursor-pointer"
                  >
                    Fechar
                  </button>
                </div>
              </div>

              <div className="mt-3 grid grid-cols-2 sm:grid-cols-3 gap-2 text-xs">
                <div className="rounded-lg bg-slate-900/90 border border-white/10 px-3 py-2">
                  <div className="text-slate-400">Vazamento nos interiores</div>
                  <div
                    className={`font-mono-tabular font-semibold ${
                      stationLeakReport.interiorLeakPct < 1
                        ? 'text-emerald-300'
                        : 'text-rose-300'
                    }`}
                  >
                    {stationLeakReport.interiorLeakPct.toFixed(2)}% (
                    {stationLeakReport.interiorLeakedRays})
                  </div>
                </div>
                <div className="rounded-lg bg-slate-900/90 border border-white/10 px-3 py-2">
                  <div className="text-slate-400">Vazamento total</div>
                  <div
                    className={`font-mono-tabular font-semibold ${
                      stationLeakReport.leakPct < 1
                        ? 'text-emerald-300'
                        : 'text-amber-300'
                    }`}
                  >
                    {stationLeakReport.leakPct.toFixed(2)}% (
                    {stationLeakReport.leakedRays}/
                    {stationLeakReport.effectiveRays})
                  </div>
                </div>
                <div className="rounded-lg bg-slate-900/90 border border-white/10 px-3 py-2">
                  <div className="text-slate-400">Aberturas excluídas</div>
                  <div className="font-mono-tabular text-sky-300 font-semibold truncate">
                    {stationLeakReport.excludedIntentionalRays} (
                    {stationLeakReport.excludedIds.length} IDs)
                  </div>
                </div>
              </div>

              {stationLeakReport.topLeaks.length > 0 && (
                <div className="mt-3 max-h-48 overflow-auto rounded-lg border border-white/10 bg-slate-900/70">
                  <table className="w-full text-left text-xs border-collapse">
                    <thead className="sticky top-0 bg-slate-900 text-slate-400 border-b border-white/10">
                      <tr>
                        <th className="py-1.5 px-2.5 font-medium">Módulo</th>
                        <th className="py-1.5 px-2.5 font-medium">
                          Posição local
                        </th>
                        <th className="py-1.5 px-2.5 font-medium">Motivo</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-white/5 font-mono-tabular text-slate-200">
                      {stationLeakReport.topLeaks.map((pt, idx) => (
                        <tr key={`leak-${idx}-${pt.module}`}>
                          <td className="py-1 px-2.5 text-rose-300">
                            {pt.module}
                          </td>
                          <td className="py-1 px-2.5 text-slate-300">
                            ({pt.localPos.join(', ')})
                          </td>
                          <td className="py-1 px-2.5 text-slate-400 font-sans">
                            {pt.reason}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}

              <pre className="mt-3 flex-1 overflow-auto rounded-lg bg-slate-950/90 border border-white/10 p-3 text-xs font-mono text-slate-200 whitespace-pre-wrap select-text">
                {stationLeakReport.formattedText}
              </pre>
            </div>
          </div>
        )}
      </>
    );
  },
);

StationReports.displayName = 'StationReports';

export default StationReports;
