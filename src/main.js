import { CubeRenderer, COLOR_CHAR_MAP } from './renderer.js';
import { CubeScanner } from './scanner.js';
import { initializeSolver, solveCube, getMoveDescription, createRandomCubeState } from './solver-service.js';

// Application State
let renderer = null;
let scanner = null;
let cubeStateString = 'UUUUUUUUURRRRRRRRRFFFFFFFFFDDDDDDDDDLLLLLLLLLBBBBBBBBB'; // Solved cube initial state
let solutionMoves = [];
let currentStepIndex = -1; // -1 means start (scrambled state)
let isPlaying = false;
let playTimeout = null;
let selectedPaletteColor = 'U'; // Default is White

const CORNER_FACELETS = [
  [8, 9, 20], [6, 18, 38], [0, 36, 47], [2, 45, 11],
  [29, 26, 15], [27, 44, 24], [33, 53, 42], [35, 17, 51]
];
const CORNER_COLORS = [
  ['U', 'R', 'F'], ['U', 'F', 'L'], ['U', 'L', 'B'], ['U', 'B', 'R'],
  ['D', 'F', 'R'], ['D', 'L', 'F'], ['D', 'B', 'L'], ['D', 'R', 'B']
];
const EDGE_FACELETS = [
  [5, 10], [7, 19], [3, 37], [1, 46],
  [32, 16], [28, 25], [30, 43], [34, 52],
  [23, 12], [21, 41], [50, 39], [48, 14]
];
const EDGE_COLORS = [
  ['U', 'R'], ['U', 'F'], ['U', 'L'], ['U', 'B'],
  ['D', 'R'], ['D', 'F'], ['D', 'L'], ['D', 'B'],
  ['F', 'R'], ['F', 'L'], ['B', 'L'], ['B', 'R']
];

// DOM Elements
const btnCamera = document.getElementById('btn-camera');
const btnCapture = document.getElementById('btn-capture');
const btnManualOverride = document.getElementById('btn-manual-override');
const btnFallbackManual = document.getElementById('btn-fallback-manual');
const btnScrambleVirtual = document.getElementById('btn-scramble-virtual');
const btnResetScan = document.getElementById('btn-reset-scan');
const btnThemeToggle = document.getElementById('btn-theme-toggle');
const themeLabel = document.getElementById('theme-label');
const cameraFallback = document.getElementById('camera-fallback');
const appModeBadge = document.getElementById('app-mode-badge');
const scanProgressBar = document.getElementById('scan-progress-bar');
const solverStatusDot = document.getElementById('solver-status-dot');
const solverStatusText = document.getElementById('solver-status-text');
const solverEmptyState = document.getElementById('solver-empty-state');
const stepsList = document.getElementById('steps-list');
const playbackControls = document.getElementById('playback-controls');
const speedControl = document.getElementById('speed-control');
const speedSlider = document.getElementById('playback-speed');
const speedValue = document.getElementById('speed-value');

const btnPrev = document.getElementById('btn-prev');
const btnPlay = document.getElementById('btn-play');
const btnNext = document.getElementById('btn-next');
const playIcon = document.getElementById('play-icon');

// Modal Elements
const manualModal = document.getElementById('manual-modal');
const btnCloseModal = document.getElementById('btn-close-modal');
const btnModalCancel = document.getElementById('btn-modal-cancel');
const btnModalSolve = document.getElementById('btn-modal-solve');
const manualModalStatus = document.getElementById('manual-modal-status');
const colorPalette = document.getElementById('color-palette');
const cubeNet = document.getElementById('cube-net');
const instructionOverlay = document.getElementById('cube-instructions-overlay');
const instructionTitle = document.getElementById('instruction-title');
const instructionDesc = document.getElementById('instruction-desc');

// Initialize App
window.addEventListener('DOMContentLoaded', () => {
  initializeTheme();

  // Wire controls first so manual entry still works if camera or WebGL setup fails.
  setupEvents();

  try {
    renderer = new CubeRenderer('renderer-container');
    renderer.updateState(cubeStateString);
    renderer.onAnimationComplete = handleAnimationComplete;
  } catch (error) {
    console.error('[App] Failed to initialize 3D renderer:', error);
    solverStatusText.textContent = '3D view unavailable. Manual entry still works.';
  }

  initializeSolver();

  try {
    scanner = new CubeScanner('webcam-video', 'scanner-canvas');
    scanner.onAutoCapture = handleAutoCapture;
    checkCameraAvailability();
  } catch (error) {
    console.error('[App] Failed to initialize scanner:', error);
    showNoCameraFallback('Camera scanner is unavailable. Use manual entry to add the cube colors.');
  }
});

// Setup DOM Event Listeners
function setupEvents() {
  if (btnThemeToggle) {
    btnThemeToggle.addEventListener('click', toggleTheme);
  }

  // Webcam controls
  btnCamera.addEventListener('click', toggleCamera);
  btnCapture.addEventListener('click', captureFace);
  btnResetScan.addEventListener('click', restartScan);
  if (btnScrambleVirtual) {
    btnScrambleVirtual.addEventListener('click', scrambleVirtualCube);
  }
  if (btnFallbackManual) {
    btnFallbackManual.addEventListener('click', () => openManualModal(cubeStateString));
  }

  // Manual editor modal controls
  btnManualOverride.addEventListener('click', () => openManualModal(cubeStateString));
  btnCloseModal.addEventListener('click', closeManualModal);
  btnModalCancel.addEventListener('click', closeManualModal);
  btnModalSolve.addEventListener('click', solveManualState);

  // Color palette selection
  colorPalette.addEventListener('click', (e) => {
    const btn = e.target.closest('.palette-btn');
    if (!btn) return;
    
    // Deactivate previous active button
    colorPalette.querySelectorAll('.palette-btn').forEach(b => b.classList.remove('active'));
    
    // Activate new button
    btn.classList.add('active');
    selectedPaletteColor = btn.dataset.color;
  });

  // Clicking tiles in the 2D net grid
  cubeNet.addEventListener('click', (e) => {
    const tile = e.target.closest('.net-tile');
    if (!tile) return;

    // Remove color classes
    tile.className = 'net-tile';

    // Apply new color class based on selection
    const colorClassMap = {
      'U': 'tile-u',
      'D': 'tile-d',
      'F': 'tile-f',
      'B': 'tile-b',
      'L': 'tile-l',
      'R': 'tile-r'
    };
    tile.classList.add(colorClassMap[selectedPaletteColor]);
    tile.dataset.color = selectedPaletteColor;
  });

  // Playback navigation
  btnNext.addEventListener('click', triggerNextMove);
  btnPrev.addEventListener('click', triggerPrevMove);
  btnPlay.addEventListener('click', togglePlay);

  // Playback speed slider
  speedSlider.addEventListener('input', (e) => {
    const val = e.target.value;
    speedValue.textContent = `${(val / 1000).toFixed(1)}s`;
    // Update renderer's animation speed
    if (renderer) {
      renderer.animationSpeed = parseInt(val) - 100; // Keep slightly faster than loop timeout
    }
  });
}

function initializeTheme() {
  const savedTheme = localStorage.getItem('rubik-theme');
  const prefersLight = window.matchMedia && window.matchMedia('(prefers-color-scheme: light)').matches;
  const theme = savedTheme || (prefersLight ? 'light' : 'dark');
  applyTheme(theme);
}

function toggleTheme() {
  const nextTheme = document.documentElement.dataset.theme === 'light' ? 'dark' : 'light';
  applyTheme(nextTheme);
  localStorage.setItem('rubik-theme', nextTheme);
}

function applyTheme(theme) {
  document.documentElement.dataset.theme = theme;
  const isLight = theme === 'light';

  if (btnThemeToggle) {
    btnThemeToggle.setAttribute('aria-label', `Switch to ${isLight ? 'dark' : 'light'} mode`);
  }

  const themeIcon = btnThemeToggle ? btnThemeToggle.querySelector('.theme-icon') : null;
  if (themeIcon) {
    themeIcon.textContent = isLight ? '☾' : '☀';
  }

  if (themeLabel) {
    themeLabel.textContent = isLight ? 'Dark' : 'Light';
  }

  if (renderer) {
    renderer.setTheme(theme);
  }
}

// Camera control implementation
async function toggleCamera() {
  if (!scanner) {
    showNoCameraFallback('Camera scanner is unavailable. Use manual entry to add the cube colors.');
    openManualModal(cubeStateString);
    return;
  }

  if (scanner.isActive) {
    scanner.stop();
    btnCamera.innerHTML = `
      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2z"></path></svg>
      Start Camera
    `;
    btnCapture.style.display = 'none';
    btnCapture.disabled = true;
    btnResetScan.style.display = 'none';
    showCameraFallback();
  } else {
    if (!scanner.isCameraSupported()) {
      showNoCameraFallback();
      openManualModal(cubeStateString);
      return;
    }

    // Reset scanner state
    btnCamera.innerHTML = `
      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="3" width="18" height="18" rx="2" ry="2"></rect><line x1="9" y1="9" x2="15" y2="15"></line><line x1="15" y1="9" x2="9" y2="15"></line></svg>
      Stop Camera
    `;
    btnCapture.style.display = 'flex';
    btnCapture.disabled = false;
    btnResetScan.style.display = 'flex';
    hideCameraFallback();

    // Start scanner
    const success = await scanner.start();
    if (!success) {
      resetCameraControls();
      showNoCameraFallback();
      openManualModal(cubeStateString);
    } else {
      updateScanProgressUI();
    }
  }
}

function resetCameraControls() {
  btnCamera.innerHTML = `
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2z"></path></svg>
    Start Camera
  `;
  btnCapture.style.display = 'none';
  btnCapture.disabled = true;
  btnResetScan.style.display = 'none';
  showCameraFallback();
}

async function checkCameraAvailability() {
  if (!scanner || !scanner.isCameraSupported()) {
    showNoCameraFallback('Manual entry is available on devices without a webcam.');
    return;
  }

  const hasCamera = await scanner.hasVideoInput();
  if (!hasCamera) {
    showNoCameraFallback('No camera device was found. Use manual entry to add the cube colors.');
  }
}

function showNoCameraFallback(message = 'Camera access is unavailable. Use manual entry to add the cube colors.') {
  btnCamera.disabled = true;
  btnCamera.innerHTML = `
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2z"></path><line x1="1" y1="1" x2="23" y2="23"></line></svg>
    Camera Unavailable
  `;
  btnCapture.style.display = 'none';
  btnCapture.disabled = true;
  btnResetScan.style.display = 'none';
  showCameraFallback();

  const fallbackCopy = cameraFallback ? cameraFallback.querySelector('.fallback-copy') : null;
  if (fallbackCopy) {
    fallbackCopy.textContent = message;
  }
}

function showCameraFallback() {
  if (cameraFallback) {
    cameraFallback.style.display = 'flex';
  }
}

function hideCameraFallback() {
  if (cameraFallback) {
    cameraFallback.style.display = 'none';
  }
}

// Capture current face colors
function captureFace() {
  const isFinished = scanner.captureFace();
  updateScanProgressUI();

  if (isFinished) {
    // Hide camera
    toggleCamera();
    
    // Compile and classify scanned data
    const finalScannedString = scanner.processScannedData();
    cubeStateString = finalScannedString;

    // Pop open manual modal so user can verify colors before solving
    openManualModal(cubeStateString);
  }
}

function handleAutoCapture() {
  if (!scanner || !scanner.isActive) return;
  captureFace();
}

// Restart scanning sequence
function restartScan() {
  if (scanner) {
    scanner.currentScanIndex = 0;
    scanner.scannedData = {};
    updateScanProgressUI();
  }
}

function updateScanProgressUI() {
  const currentIndex = scanner ? scanner.currentScanIndex : 0;
  const dots = scanProgressBar.querySelectorAll('.scan-step-dot');
  
  dots.forEach((dot, index) => {
    dot.className = 'scan-step-dot';
    if (index === currentIndex) {
      dot.classList.add('active');
    } else if (index < currentIndex) {
      dot.classList.add('completed');
    }
  });
}

// 2D Manual Editor Modal
function openManualModal(stateString) {
  if (!manualModal) return;

  manualModal.classList.add('active');
  setManualModalStatus('');
  setManualSolveBusy(false);
  pausePlayback();

  // Load colors into 2D net from the facelets string
  const tiles = cubeNet.querySelectorAll('.net-tile');
  const classMap = {
    'U': 'tile-u',
    'D': 'tile-d',
    'F': 'tile-f',
    'B': 'tile-b',
    'L': 'tile-l',
    'R': 'tile-r'
  };

  tiles.forEach(tile => {
    const face = tile.closest('.net-face').dataset.face;
    const idxOnFace = parseInt(tile.dataset.idx);

    // Map face and index to facelet string index
    const faceletIndex = getFaceletIndex(face, idxOnFace);
    const colorChar = stateString[faceletIndex] || face;

    tile.className = 'net-tile';
    tile.classList.add(classMap[colorChar]);
    tile.dataset.color = colorChar;
  });
}

function closeManualModal() {
  if (manualModal) {
    manualModal.classList.remove('active');
  }
  setManualSolveBusy(false);
}

function setManualModalStatus(message, type = '') {
  if (!manualModalStatus) return;
  manualModalStatus.textContent = message;
  manualModalStatus.className = type ? `modal-status ${type}` : 'modal-status';
}

function setManualSolveBusy(isBusy) {
  if (!btnModalSolve) return;
  btnModalSolve.disabled = isBusy;
  btnModalSolve.textContent = isBusy ? 'Solving...' : 'Save & Solve';
}

// Translate face + facelet index to global 54-char string index
function getFaceletIndex(face, idxOnFace) {
  const faceOffsets = {
    'U': 0,
    'R': 9,
    'F': 18,
    'D': 27,
    'L': 36,
    'B': 45
  };
  return faceOffsets[face] + idxOnFace;
}

// Read colors from 2D Net and try to solve
function solveManualState() {
  setManualModalStatus('Checking cube colors...');
  setManualSolveBusy(true);

  const tiles = cubeNet.querySelectorAll('.net-tile');
  const stateChars = new Array(54);

  tiles.forEach(tile => {
    const face = tile.closest('.net-face').dataset.face;
    const idxOnFace = parseInt(tile.dataset.idx);
    const faceletIndex = getFaceletIndex(face, idxOnFace);
    stateChars[faceletIndex] = tile.dataset.color;
  });

  const editedStateString = stateChars.join('');
  
  // Validate basic color counts (9 of each color)
  const counts = { 'U': 0, 'D': 0, 'F': 0, 'B': 0, 'L': 0, 'R': 0 };
  for (let i = 0; i < 54; i++) {
    counts[editedStateString[i]]++;
  }

  console.log('[Validator] Scanned color counts:', counts);
  const invalidColors = Object.entries(counts).filter(([_, count]) => count !== 9);

  if (invalidColors.length > 0) {
    const issues = invalidColors.map(([colorName, count]) => {
      const names = { 'U': 'White', 'D': 'Yellow', 'F': 'Green', 'B': 'Blue', 'L': 'Orange', 'R': 'Red' };
      return `${names[colorName]} has ${count} (expected 9)`;
    }).join(', ');
    
    setManualSolveBusy(false);
    setManualModalStatus(`Invalid color counts: ${issues}`, 'error');
    alert(`Invalid Cube State!\nEach of the 6 colors must have exactly 9 stickers.\n\nIssues: ${issues}`);
    return;
  }

  const physicalValidation = validatePhysicalCubeState(editedStateString);
  if (!physicalValidation.valid) {
    setManualSolveBusy(false);
    setManualModalStatus(`${physicalValidation.reason} Check sticker positions and centers.`, 'error');
    solverStatusDot.className = 'solver-status-dot';
    solverStatusText.textContent = 'Invalid cube arrangement!';
    return;
  }

  // Update 3D Cube view to match the verified edits
  cubeStateString = editedStateString;
  if (renderer) {
    renderer.updateState(cubeStateString);
  }

  solveCurrentCubeState({ closeModalAfterSolve: true, showManualStatus: true });
}

function validatePhysicalCubeState(stateString) {
  const cp = [];
  const co = [];
  const ep = [];
  const eo = [];

  for (let i = 0; i < CORNER_FACELETS.length; i++) {
    const colors = CORNER_FACELETS[i].map(index => stateString[index]);
    const orientation = colors.findIndex(color => color === 'U' || color === 'D');
    if (orientation === -1) {
      return { valid: false, reason: 'A corner piece has no white or yellow sticker.' };
    }

    const color1 = colors[(orientation + 1) % 3];
    const color2 = colors[(orientation + 2) % 3];
    const pieceIndex = CORNER_COLORS.findIndex(piece => piece[1] === color1 && piece[2] === color2);
    if (pieceIndex === -1) {
      return { valid: false, reason: 'A corner piece has an impossible color combination.' };
    }

    cp[i] = pieceIndex;
    co[i] = orientation % 3;
  }

  for (let i = 0; i < EDGE_FACELETS.length; i++) {
    const color1 = stateString[EDGE_FACELETS[i][0]];
    const color2 = stateString[EDGE_FACELETS[i][1]];
    const pieceIndex = EDGE_COLORS.findIndex(piece => (
      (piece[0] === color1 && piece[1] === color2) ||
      (piece[0] === color2 && piece[1] === color1)
    ));

    if (pieceIndex === -1) {
      return { valid: false, reason: 'An edge piece has an impossible color combination.' };
    }

    ep[i] = pieceIndex;
    eo[i] = EDGE_COLORS[pieceIndex][0] === color1 ? 0 : 1;
  }

  if (hasDuplicates(cp)) {
    return { valid: false, reason: 'A corner piece is duplicated or missing.' };
  }

  if (hasDuplicates(ep)) {
    return { valid: false, reason: 'An edge piece is duplicated or missing.' };
  }

  if (co.reduce((sum, orientation) => sum + orientation, 0) % 3 !== 0) {
    return { valid: false, reason: 'A corner appears twisted.' };
  }

  if (eo.reduce((sum, orientation) => sum + orientation, 0) % 2 !== 0) {
    return { valid: false, reason: 'An edge appears flipped.' };
  }

  if (getPermutationParity(cp) !== getPermutationParity(ep)) {
    return { valid: false, reason: 'Two pieces appear swapped.' };
  }

  return { valid: true };
}

function hasDuplicates(values) {
  return new Set(values).size !== values.length;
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

async function scrambleVirtualCube() {
  pausePlayback();
  closeManualModal();

  if (scanner && scanner.isActive) {
    scanner.stop();
    resetCameraControls();
  }

  btnScrambleVirtual.disabled = true;
  solverStatusDot.className = 'solver-status-dot solving';
  solverStatusText.textContent = 'Creating scramble...';

  try {
    cubeStateString = await createRandomCubeState();
    if (renderer) {
      renderer.updateState(cubeStateString);
    }
    currentStepIndex = -1;
    solutionMoves = [];
    updatePlaybackUI();

    appModeBadge.textContent = 'Scramble Mode';
    appModeBadge.style.background = 'rgba(0, 229, 255, 0.1)';
    appModeBadge.style.borderColor = 'rgba(0, 229, 255, 0.3)';
    appModeBadge.style.color = 'var(--accent-cyan)';

    solveCurrentCubeState();
  } catch (error) {
    console.error('[Solver] Failed to create scramble:', error);
    solverStatusDot.className = 'solver-status-dot';
    solverStatusText.textContent = 'Could not create scramble.';
  } finally {
    btnScrambleVirtual.disabled = false;
  }
}

async function solveCurrentCubeState({ closeModalAfterSolve = false, showManualStatus = false } = {}) {
  solverStatusDot.className = 'solver-status-dot solving';
  solverStatusText.textContent = 'Calculating solution...';
  if (showManualStatus) {
    setManualModalStatus('Calculating solution...');
    setManualSolveBusy(true);
  }

  try {
    const moves = await solveCube(cubeStateString);

    if (moves && moves.status === 'invalid') {
      solverStatusDot.className = 'solver-status-dot';
      solverStatusText.textContent = 'Invalid cube arrangement!';
      if (showManualStatus) {
        setManualSolveBusy(false);
        setManualModalStatus(`${moves.reason} Check sticker positions and centers.`, 'error');
      }
    } else if (moves === null) {
      solverStatusDot.className = 'solver-status-dot';
      solverStatusText.textContent = 'Invalid cube arrangement!';
      if (showManualStatus) {
        setManualSolveBusy(false);
        setManualModalStatus('Could not solve this arrangement. Check sticker positions and centers.', 'error');
      }
    } else if (moves.length === 0) {
      solverStatusDot.className = 'solver-status-dot ready';
      solverStatusText.textContent = 'Cube is already solved!';
      solutionMoves = [];
      currentStepIndex = -1;
      clearStepsListUI();
      updatePlaybackUI();
      if (showManualStatus) {
        setManualModalStatus('Cube is already solved.', 'success');
      }
      if (closeModalAfterSolve) {
        closeManualModal();
      }
    } else {
      // Solver succeeded!
      solverStatusDot.className = 'solver-status-dot ready';
      solverStatusText.textContent = `Solved in ${moves.length} moves!`;
      solutionMoves = moves;
      currentStepIndex = -1;

      // Update instructions UI
      appModeBadge.textContent = 'Solve Mode';
      appModeBadge.style.background = 'rgba(124, 77, 255, 0.1)';
      appModeBadge.style.borderColor = 'rgba(124, 77, 255, 0.3)';
      appModeBadge.style.color = 'var(--accent-purple)';

      buildStepsListUI();
      updatePlaybackUI();
      if (showManualStatus) {
        setManualModalStatus(`Solved in ${moves.length} moves.`, 'success');
      }
      if (closeModalAfterSolve) {
        closeManualModal();
      }
    }
  } catch (error) {
    console.error('[Solver] Unexpected solve failure:', error);
    solverStatusDot.className = 'solver-status-dot';
    solverStatusText.textContent = 'Solver failed.';
    if (showManualStatus) {
      setManualSolveBusy(false);
      setManualModalStatus('Solver failed. Please try again.', 'error');
    }
  }
}

// Build the step cards scroll list in the right panel
function buildStepsListUI() {
  stepsList.innerHTML = '';
  solverEmptyState.style.display = 'none';

  solutionMoves.forEach((move, index) => {
    const descInfo = getMoveDescription(move);
    
    const card = document.createElement('div');
    card.className = 'step-card';
    card.id = `step-card-${index}`;
    card.dataset.index = index;

    card.innerHTML = `
      <div class="step-badge" style="background-color: ${descInfo.color}; color: ${descInfo.face === 'U' ? '#000' : '#fff'}">
        ${move}
      </div>
      <div class="step-info">
        <div class="step-title">${move} Move</div>
        <div class="step-desc">${descInfo.desc}</div>
      </div>
      <div class="step-number">#${index + 1}</div>
    `;

    card.addEventListener('click', () => {
      jumpToStep(index);
    });

    stepsList.appendChild(card);
  });
}

function clearStepsListUI(message = 'Cube is already solved. No moves are needed.') {
  stepsList.innerHTML = '';
  solverEmptyState.style.display = 'flex';
  const text = solverEmptyState.querySelector('p');
  if (text) {
    text.textContent = message;
  }
  stepsList.appendChild(solverEmptyState);
}

function updatePlaybackUI() {
  if (solutionMoves.length > 0) {
    playbackControls.style.display = 'grid';
    speedControl.style.display = 'block';
    
    btnPrev.disabled = currentStepIndex === -1;
    btnNext.disabled = currentStepIndex === solutionMoves.length - 1;
  } else {
    playbackControls.style.display = 'none';
    speedControl.style.display = 'none';
    instructionOverlay.style.opacity = 0;
  }
}

// Playback Logic
function triggerNextMove() {
  if (renderer.isAnimating || currentStepIndex >= solutionMoves.length - 1) return;
  
  pausePlayback(); // Pause auto-play if manually clicking next
  executeNextMoveStep();
}

function executeNextMoveStep() {
  currentStepIndex++;
  const move = solutionMoves[currentStepIndex];

  // Perform rotation in 3D scene
  renderer.performMove(move);

  // Update visual selection in right panel
  highlightActiveStep(currentStepIndex);
  show3DOverlayInstruction(move, currentStepIndex + 1);
  updatePlaybackUI();
}

function triggerPrevMove() {
  if (renderer.isAnimating || currentStepIndex === -1) return;

  pausePlayback(); // Pause auto-play if manually clicking prev
  
  const move = solutionMoves[currentStepIndex];
  const inverseMove = getInverseMove(move);

  // Perform inverse rotation to go back
  renderer.performMove(inverseMove);

  currentStepIndex--;
  
  highlightActiveStep(currentStepIndex);
  if (currentStepIndex >= 0) {
    show3DOverlayInstruction(solutionMoves[currentStepIndex], currentStepIndex + 1);
  } else {
    instructionOverlay.style.opacity = 0;
  }
  updatePlaybackUI();
}

function getInverseMove(move) {
  if (move.endsWith("'")) return move.substring(0, move.length - 1);
  if (move.endsWith('2')) return move; // Double turns are self-inverse
  return move + "'";
}

// Highlight the active card step and scroll it into view
function highlightActiveStep(index) {
  const cards = stepsList.querySelectorAll('.step-card');
  cards.forEach(card => card.classList.remove('active'));

  if (index >= 0) {
    const activeCard = document.getElementById(`step-card-${index}`);
    if (activeCard) {
      activeCard.classList.add('active');
    }
  }
}

// Show the instruction card overlay inside the 3D scene
function show3DOverlayInstruction(move, stepNum) {
  const descInfo = getMoveDescription(move);
  
  instructionTitle.innerHTML = `Step ${stepNum} of ${solutionMoves.length}: <span style="color: ${descInfo.color}">${move}</span>`;
  instructionDesc.textContent = descInfo.desc;
  instructionOverlay.style.opacity = 1;
}

// Jump to a specific step in the solve sequence
function jumpToStep(targetIndex) {
  if (renderer.isAnimating || targetIndex === currentStepIndex) return;

  pausePlayback();

  // Determine path to targetIndex
  if (targetIndex > currentStepIndex) {
    // Move forward step-by-step
    const count = targetIndex - currentStepIndex;
    for (let i = 0; i < count; i++) {
      // Schedule moves sequentially by pushing to animation queue
      const step = currentStepIndex + 1 + i;
      const move = solutionMoves[step];
      renderer.performMove(move);
    }
    currentStepIndex = targetIndex;
  } else {
    // Move backward step-by-step using inverse moves
    const count = currentStepIndex - targetIndex;
    for (let i = 0; i < count; i++) {
      const step = currentStepIndex - i;
      const move = solutionMoves[step];
      const inverse = getInverseMove(move);
      renderer.performMove(inverse);
    }
    currentStepIndex = targetIndex;
  }

  // Update UI immediately (renderer handles animation queue in background)
  highlightActiveStep(currentStepIndex);
  show3DOverlayInstruction(solutionMoves[currentStepIndex], currentStepIndex + 1);
  updatePlaybackUI();
}

// Auto play solver loops
function togglePlay() {
  if (isPlaying) {
    pausePlayback();
  } else {
    startPlayback();
  }
}

function startPlayback() {
  if (currentStepIndex >= solutionMoves.length - 1) {
    // If completed, jump back to start first
    jumpToStep(-1);
    // Give a brief delay before starting play
    setTimeout(() => {
      isPlaying = true;
      playIcon.innerHTML = `<rect x="6" y="4" width="4" height="16"></rect><rect x="14" y="4" width="4" height="16"></rect>`;
      autoPlayNext();
    }, 500);
    return;
  }

  isPlaying = true;
  playIcon.innerHTML = `<rect x="6" y="4" width="4" height="16"></rect><rect x="14" y="4" width="4" height="16"></rect>`;
  autoPlayNext();
}

function pausePlayback() {
  isPlaying = false;
  playIcon.innerHTML = `<polygon points="5 3 19 12 5 21 5 3"></polygon>`;
  if (playTimeout) {
    clearTimeout(playTimeout);
    playTimeout = null;
  }
}

function autoPlayNext() {
  if (!isPlaying) return;

  if (currentStepIndex < solutionMoves.length - 1) {
    executeNextMoveStep();
  } else {
    pausePlayback();
  }
}

// Callback from renderer when a turn animation completes
function handleAnimationComplete() {
  if (isPlaying) {
    // Wait for the configured playback delay before triggering next move
    const delay = parseInt(speedSlider.value);
    playTimeout = setTimeout(() => {
      autoPlayNext();
    }, delay);
  }
}
