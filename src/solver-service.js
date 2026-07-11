import Cube from 'cubejs';

let solverInitialized = false;
let isInitializing = false;

// Initialize the solver in the background
export async function initializeSolver() {
  if (solverInitialized || isInitializing) return;
  isInitializing = true;
  console.log('[Solver] Initializing Kociemba solver tables...');
  try {
    // Cube.initSolver() generates pruning tables. It can take 1-3 seconds.
    // We run it in a setTimeout to avoid freezing the initial page render.
    await new Promise((resolve) => {
      setTimeout(() => {
        Cube.initSolver();
        resolve();
      }, 100);
    });
    solverInitialized = true;
    isInitializing = false;
    console.log('[Solver] Kociemba solver tables initialized successfully!');
  } catch (error) {
    console.error('[Solver] Failed to initialize solver:', error);
    isInitializing = false;
  }
}

/**
 * Solves a Rubik's cube state represented as a 54-character string of faces:
 * URRR... (U, R, F, D, L, B)
 * @param {string} faceletsString 54-char string
 * @returns {string[] | null} List of moves (e.g. ['R', 'U2', "F'"]) or null if invalid/failed
 */
export function solveCube(faceletsString) {
  if (!solverInitialized) {
    console.warn('[Solver] Solver not initialized yet. Initializing now...');
    Cube.initSolver();
    solverInitialized = true;
  }

  try {
    console.log('[Solver] Solving state:', faceletsString);
    const cube = Cube.fromString(faceletsString);
    const solution = cube.solve();
    
    if (!solution) return [];
    
    // Split the solution string into individual moves
    // e.g. "D2 B' R' B L' B" -> ['D2', "B'", "R'", 'B', "L'", 'B']
    const moves = solution.trim().split(/\s+/).filter(Boolean);
    console.log('[Solver] Solution found in', moves.length, 'moves:', moves);
    return moves;
  } catch (error) {
    console.error('[Solver] Error solving cube state:', error);
    return null;
  }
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
