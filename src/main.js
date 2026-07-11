import { CubeRenderer, COLOR_CHAR_MAP } from './renderer.js';
import { CubeScanner } from './scanner.js';
import { initializeSolver, solveCube, getMoveDescription } from './solver-service.js';

// Application State
let renderer = null;
let scanner = null;
let cubeStateString = 'UUUUUUUUURRRRRRRRRFFFFFFFFFDDDDDDDDDLLLLLLLLLBBBBBBBBB'; // Solved cube initial state
let solutionMoves = [];
let currentStepIndex = -1; // -1 means start (scrambled state)
let isPlaying = false;
let playTimeout = null;
let selectedPaletteColor = 'U'; // Default is White

// DOM Elements
const btnCamera = document.getElementById('btn-camera');
const btnCapture = document.getElementById('btn-capture');
const btnManualOverride = document.getElementById('btn-manual-override');
const btnResetScan = document.getElementById('btn-reset-scan');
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
const colorPalette = document.getElementById('color-palette');
const cubeNet = document.getElementById('cube-net');
const instructionOverlay = document.getElementById('cube-instructions-overlay');
const instructionTitle = document.getElementById('instruction-title');
const instructionDesc = document.getElementById('instruction-desc');

// Initialize App
window.addEventListener('DOMContentLoaded', () => {
  // 1. Initialize 3D Renderer
  renderer = new CubeRenderer('renderer-container');
  renderer.updateState(cubeStateString);
  renderer.onAnimationComplete = handleAnimationComplete;

  // 2. Initialize Solver in background
  initializeSolver();

  // 3. Initialize Webcam Scanner
  scanner = new CubeScanner('webcam-video', 'scanner-canvas');

  // 4. Setup Event Handlers
  setupEvents();
});

// Setup DOM Event Listeners
function setupEvents() {
  // Webcam controls
  btnCamera.addEventListener('click', toggleCamera);
  btnCapture.addEventListener('click', captureFace);
  btnResetScan.addEventListener('click', restartScan);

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

// Camera control implementation
async function toggleCamera() {
  if (scanner.isActive) {
    scanner.stop();
    btnCamera.innerHTML = `
      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2z"></path></svg>
      Start Camera
    `;
    btnCapture.style.display = 'none';
    btnCapture.disabled = true;
    btnResetScan.style.display = 'none';
  } else {
    // Reset scanner state
    btnCamera.innerHTML = `
      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="3" width="18" height="18" rx="2" ry="2"></rect><line x1="9" y1="9" x2="15" y2="15"></line><line x1="15" y1="9" x2="9" y2="15"></line></svg>
      Stop Camera
    `;
    btnCapture.style.display = 'flex';
    btnCapture.disabled = false;
    btnResetScan.style.display = 'flex';

    // Start scanner
    const success = await scanner.start();
    if (!success) {
      alert('Could not access camera. Please check permissions or select "Manual Grid Editor".');
      toggleCamera();
    } else {
      updateScanProgressUI();
    }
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
  manualModal.classList.add('active');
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
    const colorChar = stateString[faceletIndex];

    tile.className = 'net-tile';
    tile.classList.add(classMap[colorChar]);
    tile.dataset.color = colorChar;
  });
}

function closeManualModal() {
  manualModal.classList.remove('active');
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
    
    alert(`Invalid Cube State!\nEach of the 6 colors must have exactly 9 stickers.\n\nIssues: ${issues}`);
    return;
  }

  // Update 3D Cube view to match the verified edits
  cubeStateString = editedStateString;
  renderer.updateState(cubeStateString);

  // Call solver service
  solverStatusDot.className = 'solver-status-dot solving';
  solverStatusText.textContent = 'Calculating solution...';

  // Run solver (runs on main thread but is very fast for cubejs, under 100ms once initialized)
  setTimeout(() => {
    const moves = solveCube(cubeStateString);

    if (moves === null) {
      solverStatusDot.className = 'solver-status-dot';
      solverStatusText.textContent = 'Invalid cube arrangement!';
      alert('Impossible Cube Configuration!\nThe color count is correct, but this cube arrangement cannot be physically solved (e.g. twisted corner, flipped edge, or wrong center alignment).\n\nPlease verify that your 2D grid centers match the physical cube faces and check your stickers again.');
    } else if (moves.length === 0) {
      solverStatusDot.className = 'solver-status-dot ready';
      solverStatusText.textContent = 'Cube is already solved!';
      solutionMoves = [];
      updatePlaybackUI();
      closeManualModal();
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
      closeManualModal();
    }
  }, 100);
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
      activeCard.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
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
