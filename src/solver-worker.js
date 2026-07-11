import cubeCoreSource from 'cubejs/lib/cube.js?raw';
import cubeSolveSource from 'cubejs/lib/solve.js?raw';

let Cube = null;
let solverInitialized = false;
let initPromise = null;

function getCubeLibrary() {
  if (Cube) return Cube;

  const cubeModule = { exports: {} };
  new Function('module', 'exports', cubeCoreSource)(cubeModule, cubeModule.exports);
  Cube = cubeModule.exports;

  const requireCube = (path) => {
    if (path === './cube') return Cube;
    throw new Error(`Unsupported cubejs dependency: ${path}`);
  };
  const solveModule = { exports: {} };
  new Function('module', 'exports', 'require', cubeSolveSource)(solveModule, solveModule.exports, requireCube);

  return Cube;
}

async function initializeSolver() {
  if (solverInitialized) return;
  if (initPromise) return initPromise;

  initPromise = new Promise((resolve) => {
    const CubeLib = getCubeLibrary();
    CubeLib.initSolver();
    solverInitialized = true;
    resolve();
  });

  return initPromise;
}

async function solveCube(faceletsString) {
  const CubeLib = getCubeLibrary();
  const cube = CubeLib.fromString(faceletsString);
  const validation = validateCube(cube);
  if (!validation.valid) {
    return { status: 'invalid', reason: validation.reason };
  }

  if (cube.isSolved()) return [];

  await initializeSolver();

  const solution = cube.solve();

  if (!solution) return [];
  return solution.trim().split(/\s+/).filter(Boolean);
}

function validateCube(cube) {
  const cornerCounts = new Array(8).fill(0);
  const edgeCounts = new Array(12).fill(0);

  for (const corner of cube.cp) {
    if (!Number.isInteger(corner) || corner < 0 || corner > 7) {
      return { valid: false, reason: 'Unknown or duplicated corner piece.' };
    }
    cornerCounts[corner]++;
  }

  for (const edge of cube.ep) {
    if (!Number.isInteger(edge) || edge < 0 || edge > 11) {
      return { valid: false, reason: 'Unknown or duplicated edge piece.' };
    }
    edgeCounts[edge]++;
  }

  if (cornerCounts.some(count => count !== 1)) {
    return { valid: false, reason: 'A corner piece is duplicated or missing.' };
  }

  if (edgeCounts.some(count => count !== 1)) {
    return { valid: false, reason: 'An edge piece is duplicated or missing.' };
  }

  const cornerTwist = cube.co.reduce((sum, orientation) => sum + orientation, 0);
  if (cornerTwist % 3 !== 0) {
    return { valid: false, reason: 'A corner appears twisted.' };
  }

  const edgeFlip = cube.eo.reduce((sum, orientation) => sum + orientation, 0);
  if (edgeFlip % 2 !== 0) {
    return { valid: false, reason: 'An edge appears flipped.' };
  }

  if (getPermutationParity(cube.cp) !== getPermutationParity(cube.ep)) {
    return { valid: false, reason: 'Two pieces appear swapped.' };
  }

  return { valid: true };
}

function getPermutationParity(permutation) {
  let inversions = 0;
  for (let i = 0; i < permutation.length; i++) {
    for (let j = i + 1; j < permutation.length; j++) {
      if (permutation[i] > permutation[j]) {
        inversions++;
      }
    }
  }
  return inversions % 2;
}

self.addEventListener('message', async (event) => {
  const { id, type, payload } = event.data;

  try {
    let result;

    if (type === 'init') {
      await initializeSolver();
      result = true;
    } else if (type === 'solve') {
      result = await solveCube(payload.faceletsString);
    } else if (type === 'randomState') {
      result = getCubeLibrary().random().asString();
    } else {
      throw new Error(`Unknown solver task: ${type}`);
    }

    self.postMessage({ id, ok: true, result });
  } catch (error) {
    self.postMessage({
      id,
      ok: false,
      error: error instanceof Error ? error.message : String(error)
    });
  }
});
