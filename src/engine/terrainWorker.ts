import { getPlanetSeed, setPlanetSeed } from './terrainMath';
import {
  fillTerrainPatchBuffers,
  PATCH_SURFACE_VC,
  PATCH_VC,
  TerrainBuildParams,
} from './terrainPatchBuilder';

interface BuildPatchRequest {
  type: 'buildPatch';
  generation: number;
  nodeId: number;
  faceIdx: number;
  uStart: number;
  vStart: number;
  patchSpan: number;
  skirtDepth: number;
  params: TerrainBuildParams;
  seed: number;
}

const scratchRGrid = new Float32Array(PATCH_SURFACE_VC);
const scratchNGrid = new Float32Array(PATCH_SURFACE_VC * 3);

self.onmessage = (event: MessageEvent<BuildPatchRequest>) => {
  const msg = event.data;
  if (!msg || msg.type !== 'buildPatch') return;

  if (msg.seed !== getPlanetSeed()) {
    setPlanetSeed(msg.seed);
  }

  const positions = new Float32Array(PATCH_VC * 3);
  const normals = new Float32Array(PATCH_VC * 3);
  const colors = new Float32Array(PATCH_VC * 3);
  const terrainData = new Float32Array(PATCH_VC * 4);
  const morphs = new Float32Array(PATCH_VC * 4);

  fillTerrainPatchBuffers(
    msg.faceIdx,
    msg.uStart,
    msg.vStart,
    msg.patchSpan,
    msg.skirtDepth,
    msg.params,
    positions,
    normals,
    colors,
    terrainData,
    morphs,
    scratchRGrid,
    scratchNGrid,
  );

  (self as unknown as Worker).postMessage(
    {
      type: 'patchBuilt',
      generation: msg.generation,
      nodeId: msg.nodeId,
      positions,
      normals,
      colors,
      terrainData,
      morphs,
    },
    [
      positions.buffer,
      normals.buffer,
      colors.buffer,
      terrainData.buffer,
      morphs.buffer,
    ],
  );
};
