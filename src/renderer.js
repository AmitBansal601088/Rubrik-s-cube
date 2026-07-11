import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';

// Color map for rendering
export const COLOR_MAP = {
  'U': 0xffffff, // White
  'D': 0xffd600, // Yellow
  'F': 0x00c853, // Green
  'B': 0x2962ff, // Blue
  'L': 0xff6d00, // Orange
  'R': 0xd50000, // Red
  'core': 0x1c1c1c // Matte Dark Grey
};

// Map character code to display color hex
export const COLOR_CHAR_MAP = {
  'W': 'U',
  'Y': 'D',
  'G': 'F',
  'B': 'B',
  'O': 'L',
  'R': 'R'
};

// 54-facelet mapping to cubie position (x, y, z) and sticker type
export const FACELET_MAP = [];

// Helper to generate mapping
function initFaceletMap() {
  // U face (0 to 8) - y = 1
  for (let z = -1; z <= 1; z++) {
    for (let x = -1; x <= 1; x++) {
      FACELET_MAP.push({ face: 'U', x, y: 1, z });
    }
  }
  // R face (9 to 17) - x = 1
  for (let y = 1; y >= -1; y--) {
    for (let z = 1; z >= -1; z--) {
      FACELET_MAP.push({ face: 'R', x: 1, y, z });
    }
  }
  // F face (18 to 26) - z = 1
  for (let y = 1; y >= -1; y--) {
    for (let x = -1; x <= 1; x++) {
      FACELET_MAP.push({ face: 'F', x, y, z: 1 });
    }
  }
  // D face (27 to 35) - y = -1
  for (let z = 1; z >= -1; z--) {
    for (let x = -1; x <= 1; x++) {
      FACELET_MAP.push({ face: 'D', x, y: -1, z });
    }
  }
  // L face (36 to 44) - x = -1
  for (let y = 1; y >= -1; y--) {
    for (let z = -1; z <= 1; z++) {
      FACELET_MAP.push({ face: 'L', x: -1, y, z });
    }
  }
  // B face (45 to 53) - z = -1
  for (let y = 1; y >= -1; y--) {
    for (let x = 1; x >= -1; x--) {
      FACELET_MAP.push({ face: 'B', x, y, z: -1 });
    }
  }
}
initFaceletMap();

export class CubeRenderer {
  constructor(containerId) {
    this.container = document.getElementById(containerId);
    this.cubies = [];
    this.pivot = new THREE.Group();
    this.isAnimating = false;
    this.animationQueue = [];
    this.animationSpeed = 400; // ms per turn
    this.onAnimationComplete = null;
    this.theme = document.documentElement.dataset.theme || 'dark';

    this.initScene();
    this.createCube();
    this.setTheme(this.theme);
    this.animate();

    window.addEventListener('resize', () => this.onWindowResize());
  }

  initScene() {
    // Scene setup
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x0b0b14); // Dark space blue

    // Camera setup
    const aspect = this.container.clientWidth / this.container.clientHeight;
    this.camera = new THREE.PerspectiveCamera(40, aspect, 0.1, 100);
    this.camera.position.set(4.5, 4.5, 6.5);

    // Renderer setup
    this.renderer = new THREE.WebGLRenderer({ antialias: true });
    this.renderer.setSize(this.container.clientWidth, this.container.clientHeight);
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.shadowMap.enabled = true;
    this.container.innerHTML = ''; // Clear container
    this.container.appendChild(this.renderer.domElement);

    // Controls setup
    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.05;
    this.controls.minDistance = 3;
    this.controls.maxDistance = 15;
    this.controls.enablePan = false;

    // Lighting
    this.ambientLight = new THREE.AmbientLight(0xffffff, 0.6);
    this.scene.add(this.ambientLight);

    this.dirLight1 = new THREE.DirectionalLight(0xffffff, 0.8);
    this.dirLight1.position.set(10, 15, 10);
    this.scene.add(this.dirLight1);

    this.dirLight2 = new THREE.DirectionalLight(0xffffff, 0.3);
    this.dirLight2.position.set(-10, -5, -10);
    this.scene.add(this.dirLight2);

    this.scene.add(this.pivot);
  }

  createCube() {
    this.cubeGroup = new THREE.Group();
    this.scene.add(this.cubeGroup);

    const cubieGeometry = new THREE.BoxGeometry(0.96, 0.96, 0.96);
    this.coreMaterial = new THREE.MeshStandardMaterial({
      color: COLOR_MAP.core,
      roughness: 0.8,
      metalness: 0.1
    });

    // Create 27 cubies
    for (let x = -1; x <= 1; x++) {
      for (let y = -1; y <= 1; y++) {
        for (let z = -1; z <= 1; z++) {
          const cubie = new THREE.Mesh(cubieGeometry, this.coreMaterial);
          cubie.position.set(x, y, z);
          // Keep reference to initial logical positions for sticker mapping
          cubie.userData = { 
            x, y, z,
            stickers: {} // References to sticker meshes
          };

          this.addStickers(cubie);
          this.cubeGroup.add(cubie);
          this.cubies.push(cubie);
        }
      }
    }
  }

  setTheme(theme = 'dark') {
    this.theme = theme;
    const isLight = theme === 'light';

    this.scene.background = new THREE.Color(isLight ? 0xe4ecdc : 0x0b0b14);

    if (this.coreMaterial) {
      this.coreMaterial.color.setHex(isLight ? 0x26342f : COLOR_MAP.core);
      this.coreMaterial.roughness = isLight ? 0.68 : 0.8;
      this.coreMaterial.metalness = isLight ? 0.08 : 0.1;
      this.coreMaterial.needsUpdate = true;
    }

    if (this.ambientLight) {
      this.ambientLight.intensity = isLight ? 0.82 : 0.6;
    }

    if (this.dirLight1) {
      this.dirLight1.intensity = isLight ? 0.95 : 0.8;
      this.dirLight1.position.set(8, 13, 9);
    }

    if (this.dirLight2) {
      this.dirLight2.intensity = isLight ? 0.42 : 0.3;
      this.dirLight2.position.set(-8, -5, -8);
    }
  }

  addStickers(cubie) {
    const { x, y, z } = cubie.userData;
    const stickerOffset = 0.485;
    const stickerThickness = 0.02;
    const stickerSize = 0.82;

    const createStickerMat = (face) => {
      return new THREE.MeshStandardMaterial({
        color: COLOR_MAP[face],
        roughness: 0.2,
        metalness: 0.0,
        bumpScale: 0.05
      });
    };

    // Up sticker (+Y)
    if (y === 1) {
      const geo = new THREE.BoxGeometry(stickerSize, stickerThickness, stickerSize);
      const sticker = new THREE.Mesh(geo, createStickerMat('U'));
      sticker.position.set(0, stickerOffset, 0);
      cubie.add(sticker);
      cubie.userData.stickers['U'] = sticker;
    }
    // Down sticker (-Y)
    if (y === -1) {
      const geo = new THREE.BoxGeometry(stickerSize, stickerThickness, stickerSize);
      const sticker = new THREE.Mesh(geo, createStickerMat('D'));
      sticker.position.set(0, -stickerOffset, 0);
      cubie.add(sticker);
      cubie.userData.stickers['D'] = sticker;
    }
    // Right sticker (+X)
    if (x === 1) {
      const geo = new THREE.BoxGeometry(stickerThickness, stickerSize, stickerSize);
      const sticker = new THREE.Mesh(geo, createStickerMat('R'));
      sticker.position.set(stickerOffset, 0, 0);
      cubie.add(sticker);
      cubie.userData.stickers['R'] = sticker;
    }
    // Left sticker (-X)
    if (x === -1) {
      const geo = new THREE.BoxGeometry(stickerThickness, stickerSize, stickerSize);
      const sticker = new THREE.Mesh(geo, createStickerMat('L'));
      sticker.position.set(-stickerOffset, 0, 0);
      cubie.add(sticker);
      cubie.userData.stickers['L'] = sticker;
    }
    // Front sticker (+Z)
    if (z === 1) {
      const geo = new THREE.BoxGeometry(stickerSize, stickerSize, stickerThickness);
      const sticker = new THREE.Mesh(geo, createStickerMat('F'));
      sticker.position.set(0, 0, stickerOffset);
      cubie.add(sticker);
      cubie.userData.stickers['F'] = sticker;
    }
    // Back sticker (-Z)
    if (z === -1) {
      const geo = new THREE.BoxGeometry(stickerSize, stickerSize, stickerThickness);
      const sticker = new THREE.Mesh(geo, createStickerMat('B'));
      sticker.position.set(0, 0, -stickerOffset);
      cubie.add(sticker);
      cubie.userData.stickers['B'] = sticker;
    }
  }

  // Update visual cube colors from a 54-character state string
  updateState(faceletsString) {
    if (faceletsString.length !== 54) return;

    // Reset all stickers to gray first (or default colors)
    this.cubies.forEach(cubie => {
      Object.values(cubie.userData.stickers).forEach(sticker => {
        sticker.material.color.setHex(0x333333);
      });
    });

    // Apply colors based on facelet mapping
    for (let i = 0; i < 54; i++) {
      const char = faceletsString[i];
      const targetFace = char; // 'U', 'R', 'F', 'D', 'L', 'B'
      const map = FACELET_MAP[i]; // { face, x, y, z }

      // Find the cubie at the map coordinates (x, y, z) in current world positions
      const cubie = this.getCubieAt(map.x, map.y, map.z);
      if (cubie) {
        // Find sticker corresponding to the visual face
        const sticker = cubie.userData.stickers[map.face];
        if (sticker) {
          sticker.material.color.setHex(COLOR_MAP[targetFace]);
        }
      }
    }
  }

  // Find cubie by current absolute world position (rounded)
  getCubieAt(x, y, z) {
    const threshold = 0.1;
    return this.cubies.find(cubie => {
      const wp = new THREE.Vector3();
      cubie.getWorldPosition(wp);
      return (
        Math.abs(wp.x - x) < threshold &&
        Math.abs(wp.y - y) < threshold &&
        Math.abs(wp.z - z) < threshold
      );
    });
  }

  /**
   * Animates a single move rotation.
   * @param {string} move The move to perform (e.g. "R", "U'", "F2")
   */
  performMove(move) {
    if (this.isAnimating) {
      this.animationQueue.push(move);
      return;
    }

    const face = move[0];
    const modifier = move.substring(1);
    
    let angle = -Math.PI / 2; // Default clockwise
    if (modifier === "'") {
      angle = Math.PI / 2;
    } else if (modifier === '2') {
      angle = -Math.PI;
    }

    // Determine target axis and filter cubies
    let axis = new THREE.Vector3();
    let filterFn = null;

    // We select cubies based on their current world positions
    switch (face) {
      case 'R':
        axis.set(1, 0, 0);
        filterFn = (wp) => wp.x > 0.5;
        // R clockwise is negative rotation around X
        break;
      case 'L':
        axis.set(1, 0, 0);
        filterFn = (wp) => wp.x < -0.5;
        // L clockwise is positive rotation around X
        angle = -angle; // invert angle for L
        break;
      case 'U':
        axis.set(0, 1, 0);
        filterFn = (wp) => wp.y > 0.5;
        // U clockwise is negative rotation around Y
        break;
      case 'D':
        axis.set(0, 1, 0);
        filterFn = (wp) => wp.y < -0.5;
        // D clockwise is positive rotation around Y
        angle = -angle; // invert angle for D
        break;
      case 'F':
        axis.set(0, 0, 1);
        filterFn = (wp) => wp.z > 0.5;
        // F clockwise is negative rotation around Z
        break;
      case 'B':
        axis.set(0, 0, 1);
        filterFn = (wp) => wp.z < -0.5;
        // B clockwise is positive rotation around Z
        angle = -angle; // invert angle for B
        break;
      default:
        return;
    }

    this.isAnimating = true;

    // Reset pivot
    this.pivot.rotation.set(0, 0, 0);
    this.pivot.updateMatrixWorld();

    // Attach cubies to pivot
    const activeCubies = [];
    this.cubies.forEach(cubie => {
      const wp = new THREE.Vector3();
      cubie.getWorldPosition(wp);
      if (filterFn(wp)) {
        activeCubies.push(cubie);
      }
    });

    // Attach to pivot group
    activeCubies.forEach(cubie => {
      this.pivot.attach(cubie);
    });

    // Play synthesis click sound on rotation
    this.playClickSound();

    // Rotate pivot group over time
    const startRotation = 0;
    const endRotation = angle;
    const startTime = performance.now();

    const animateRotate = (time) => {
      const elapsed = time - startTime;
      const progress = Math.min(elapsed / this.animationSpeed, 1);
      
      // Easing: easeInOutQuad
      const easedProgress = progress < 0.5 
        ? 2 * progress * progress 
        : -1 + (4 - 2 * progress) * progress;

      const currentAngle = startRotation + (endRotation - startRotation) * easedProgress;

      if (face === 'R' || face === 'L') {
        this.pivot.rotation.x = currentAngle;
      } else if (face === 'U' || face === 'D') {
        this.pivot.rotation.y = currentAngle;
      } else if (face === 'F' || face === 'B') {
        this.pivot.rotation.z = currentAngle;
      }

      if (progress < 1) {
        requestAnimationFrame(animateRotate);
      } else {
        // Complete animation
        this.pivot.updateMatrixWorld();
        
        // Detach from pivot back to main scene Group
        activeCubies.forEach(cubie => {
          this.cubeGroup.attach(cubie);
          
          // Clean rounding errors on positions
          cubie.position.x = Math.round(cubie.position.x);
          cubie.position.y = Math.round(cubie.position.y);
          cubie.position.z = Math.round(cubie.position.z);
          
          // Clean rounding errors on rotations
          cubie.rotation.x = Math.round(cubie.rotation.x / (Math.PI / 2)) * (Math.PI / 2);
          cubie.rotation.y = Math.round(cubie.rotation.y / (Math.PI / 2)) * (Math.PI / 2);
          cubie.rotation.z = Math.round(cubie.rotation.z / (Math.PI / 2)) * (Math.PI / 2);
        });

        this.isAnimating = false;

        // Callback
        if (this.onAnimationComplete) {
          this.onAnimationComplete();
        }

        // Process next item in queue
        if (this.animationQueue.length > 0) {
          const nextMove = this.animationQueue.shift();
          this.performMove(nextMove);
        }
      }
    };

    requestAnimationFrame(animateRotate);
  }

  // Synthesize a nice mechanical turn sound using Web Audio API
  playClickSound() {
    try {
      const ctx = new (window.AudioContext || window.webkitAudioContext)();
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();

      osc.type = 'triangle';
      osc.frequency.setValueAtTime(150, ctx.currentTime);
      osc.frequency.exponentialRampToValueAtTime(40, ctx.currentTime + 0.1);

      gain.gain.setValueAtTime(0.3, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.01, ctx.currentTime + 0.12);

      osc.connect(gain);
      gain.connect(ctx.destination);

      osc.start();
      osc.stop(ctx.currentTime + 0.12);
    } catch (e) {
      // Audio context block by browser security or not supported
    }
  }

  animate() {
    requestAnimationFrame(() => this.animate());
    this.controls.update();
    this.renderer.render(this.scene, this.camera);
  }

  onWindowResize() {
    const aspect = this.container.clientWidth / this.container.clientHeight;
    this.camera.aspect = aspect;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(this.container.clientWidth, this.container.clientHeight);
  }
}
