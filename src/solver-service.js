let solverWorker = null;
let nextRequestId = 1;
const pendingRequests = new Map();

function getSolverWorker() {
  if (solverWorker) return solverWorker;

  solverWorker = new Worker(new URL('./solver-worker.js', import.meta.url), { type: 'module' });

  solverWorker.addEventListener('message', (event) => {
    const { id, ok, result, error } = event.data;
    const pending = pendingRequests.get(id);
    if (!pending) return;

    pendingRequests.delete(id);
    if (ok) {
      pending.resolve(result);
    } else {
      pending.reject(new Error(error || 'Solver worker failed'));
    }
  });

  solverWorker.addEventListener('error', (event) => {
    const error = new Error(event.message || 'Solver worker crashed');
    pendingRequests.forEach(({ reject }) => reject(error));
    pendingRequests.clear();
    solverWorker = null;
  });

  return solverWorker;
}

function postSolverTask(type, payload = {}) {
  const worker = getSolverWorker();
  const id = nextRequestId++;

  return new Promise((resolve, reject) => {
    pendingRequests.set(id, { resolve, reject });
    worker.postMessage({ id, type, payload });
  });
}

// Initialize the solver in a worker so the browser UI stays responsive.
export async function initializeSolver() {
  try {
    await postSolverTask('init');
    console.log('[Solver] Worker solver initialized successfully!');
  } catch (error) {
    console.error('[Solver] Failed to initialize worker solver:', error);
  }
}

/**
 * Solves a Rubik's cube state represented as a 54-character string of faces:
 * URRR... (U, R, F, D, L, B)
 * @param {string} faceletsString 54-char string
 * @returns {Promise<string[] | null>} List of moves (e.g. ['R', 'U2', "F'"]) or null if invalid/failed
 */
export async function solveCube(faceletsString) {
  try {
    return await postSolverTask('solve', { faceletsString });
  } catch (error) {
    console.error('[Solver] Error solving cube state:', error);
    return null;
  }
}

export async function createRandomCubeState() {
  return postSolverTask('randomState');
}

/**
 * Helper to convert a list of move notation strings to user-friendly descriptions.
 * @param {string} move Move notation (e.g. "R", "U2", "F'")
 * @returns {{face: string, dir: string, turns: number, desc: string}} Friendly description
 */
export function getMoveDescription(move) {
  const faceMap = {
    'U': { name: 'Up (White)', color: '#ffffff' },
    'D': { name: 'Down (Yellow)', color: '#ffeb3b' },
    'F': { name: 'Front (Green)', color: '#4caf50' },
    'B': { name: 'Back (Blue)', color: '#2196f3' },
    'L': { name: 'Left (Orange)', color: '#ff9800' },
    'R': { name: 'Right (Red)', color: '#f44336' }
  };

  const faceChar = move[0];
  const modifier = move.substring(1);
  
  const faceInfo = faceMap[faceChar] || { name: faceChar, color: '#9e9e9e' };
  
  let dir = 'clockwise';
  let turns = 1;
  let desc = `Rotate the ${faceInfo.name} face `;

  if (modifier === "'") {
    dir = 'counter-clockwise';
    desc += 'counter-clockwise';
  } else if (modifier === '2') {
    turns = 2;
    desc += '180 degrees (double turn)';
  } else {
    desc += 'clockwise';
  }

  return {
    move,
    face: faceChar,
    dir,
    turns,
    desc,
    color: faceInfo.color
  };
}
