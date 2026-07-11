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
  await initializeSolver();

  const CubeLib = getCubeLibrary();
  const cube = CubeLib.fromString(faceletsString);
  if (cube.isSolved()) return [];

  const solution = cube.solve();

  if (!solution) return [];
  return solution.trim().split(/\s+/).filter(Boolean);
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
