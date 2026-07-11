// Rubik's Cube Scanner using Canvas and Webcam
export class CubeScanner {
  constructor(videoElementId, canvasElementId, onColorUpdate) {
    this.video = document.getElementById(videoElementId);
    this.canvas = document.getElementById(canvasElementId);
    this.ctx = this.canvas.getContext('2d', { willReadFrequently: true });
    this.onColorUpdate = onColorUpdate; // Callback for real-time detected colors

    this.stream = null;
    this.isActive = false;
    this.gridSize = 0;
    this.gridX = 0;
    this.gridY = 0;
    this.cellSize = 0;
    this.autoCaptureEnabled = true;
    this.onAutoCapture = null;
    this.lastAutoSignature = '';
    this.stableFrameCount = 0;
    this.autoCaptureLocked = false;
    this.autoCaptureFrameTarget = 18;
    this.maxColorDistanceForAutoCapture = 1400;
    this.autoCaptureHint = '';

    // Ordered sequence of faces to scan
    this.scanSequence = [
      { face: 'F', name: 'Front (Green Center)', centerColor: 'green' },
      { face: 'R', name: 'Right (Red Center)', centerColor: 'red' },
      { face: 'B', name: 'Back (Blue Center)', centerColor: 'blue' },
      { face: 'L', name: 'Left (Orange Center)', centerColor: 'orange' },
      { face: 'U', name: 'Up (White Center)', centerColor: 'white' },
      { face: 'D', name: 'Down (Yellow Center)', centerColor: 'yellow' }
    ];
    this.currentScanIndex = 0;
    this.scannedData = {}; // Stores the 9 raw RGB values for each face

    // Calibrated color references (RGB)
    this.colorReferences = {
      'U': [255, 255, 255], // White
      'D': [255, 215, 0],   // Yellow
      'F': [0, 200, 80],     // Green
      'B': [40, 100, 250],   // Blue
      'L': [255, 110, 0],    // Orange
      'R': [220, 0, 0]       // Red
    };
  }

  async start() {
    try {
      this.stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'user', width: { ideal: 640 }, height: { ideal: 480 } }
      });
      this.video.srcObject = this.stream;
      this.video.setAttribute('playsinline', true);
      this.video.play();
      this.isActive = true;
      this.currentScanIndex = 0;
      this.scannedData = {};

      // Start processing loop
      requestAnimationFrame(() => this.tick());
      return true;
    } catch (error) {
      console.error('[Scanner] Camera access failed:', error);
      return false;
    }
  }

  isCameraSupported() {
    return !!(navigator.mediaDevices && navigator.mediaDevices.getUserMedia);
  }

  async hasVideoInput() {
    if (!navigator.mediaDevices || !navigator.mediaDevices.enumerateDevices) {
      return this.isCameraSupported();
    }

    try {
      const devices = await navigator.mediaDevices.enumerateDevices();
      return devices.some(device => device.kind === 'videoinput');
    } catch (error) {
      console.warn('[Scanner] Could not enumerate media devices:', error);
      return this.isCameraSupported();
    }
  }

  stop() {
    this.isActive = false;
    if (this.stream) {
      this.stream.getTracks().forEach(track => track.stop());
      this.stream = null;
    }
    this.video.srcObject = null;
    // Clear canvas
    this.ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
  }

  getCurrentFaceInfo() {
    return this.scanSequence[this.currentScanIndex];
  }

  tick() {
    if (!this.isActive) return;

    if (this.video.readyState === this.video.HAVE_ENOUGH_DATA) {
      // Sync canvas dimensions with video
      if (this.canvas.width !== this.video.videoWidth) {
        this.canvas.width = this.video.videoWidth;
        this.canvas.height = this.video.videoHeight;
        this.calculateGridDimensions();
      }

      // Draw mirrored video stream
      this.ctx.save();
      this.ctx.translate(this.canvas.width, 0);
      this.ctx.scale(-1, 1);
      this.ctx.drawImage(this.video, 0, 0, this.canvas.width, this.canvas.height);
      this.ctx.restore();

      // Read color values under the 9 grid centers
      const currentColors = this.sampleGridColors();

      this.updateAutoCapture(currentColors);

      // Draw the overlay UI (Grid, labels, previews)
      this.drawScannerOverlay(currentColors);
    }

    requestAnimationFrame(() => this.tick());
  }

  calculateGridDimensions() {
    const W = this.canvas.width;
    const H = this.canvas.height;
    
    // Grid box is 60% of the minimum dimension
    this.gridSize = Math.min(W, H) * 0.6;
    this.gridX = (W - this.gridSize) / 2;
    this.gridY = (H - this.gridSize) / 2;
    this.cellSize = this.gridSize / 3;
  }

  sampleGridColors() {
    const colors = [];
    const sampleRadius = 4; // Sample a 9x9 pixel area

    for (let r = 0; r < 3; r++) {
      for (let c = 0; c < 3; c++) {
        // Calculate center coordinate of this cell (in canvas space)
        // Since the camera is mirrored, we sample mirrored X coordinate
        const cx = this.gridX + (c + 0.5) * this.cellSize;
        const cy = this.gridY + (r + 0.5) * this.cellSize;

        // Sample patch around center
        const imgData = this.ctx.getImageData(cx - sampleRadius, cy - sampleRadius, sampleRadius * 2 + 1, sampleRadius * 2 + 1);
        const data = imgData.data;

        let rSum = 0, gSum = 0, bSum = 0, count = 0;
        for (let i = 0; i < data.length; i += 4) {
          rSum += data[i];
          gSum += data[i+1];
          bSum += data[i+2];
          count++;
        }

        const avgR = Math.round(rSum / count);
        const avgG = Math.round(gSum / count);
        const avgB = Math.round(bSum / count);
        
        colors.push([avgR, avgG, avgB]);
      }
    }
    return colors; // Array of 9 RGB arrays
  }

  // Draw HUD overlay
  drawScannerOverlay(currentColors) {
    const x = this.gridX;
    const y = this.gridY;
    const s = this.gridSize;

    // 1. Draw blurred backdrop outside grid (Vignette)
    this.ctx.fillStyle = 'rgba(11, 11, 20, 0.4)';
    // Top
    this.ctx.fillRect(0, 0, this.canvas.width, y);
    // Bottom
    this.ctx.fillRect(0, y + s, this.canvas.width, this.canvas.height - (y + s));
    // Left
    this.ctx.fillRect(0, y, x, s);
    // Right
    this.ctx.fillRect(x + s, y, this.canvas.width - (x + s), s);

    // 2. Draw modern HUD border
    this.ctx.strokeStyle = 'rgba(255, 255, 255, 0.3)';
    this.ctx.lineWidth = 2;
    this.ctx.strokeRect(x, y, s, s);

    // Draw active corners
    this.ctx.strokeStyle = '#00e5ff'; // Cyan neon
    this.ctx.lineWidth = 5;
    const cornerLen = 25;
    
    // Top-Left
    this.ctx.beginPath();
    this.ctx.moveTo(x - 2, y + cornerLen);
    this.ctx.lineTo(x - 2, y - 2);
    this.ctx.lineTo(x + cornerLen, y - 2);
    this.ctx.stroke();

    // Top-Right
    this.ctx.beginPath();
    this.ctx.moveTo(x + s + 2, y + cornerLen);
    this.ctx.lineTo(x + s + 2, y - 2);
    this.ctx.lineTo(x + s - cornerLen, y - 2);
    this.ctx.stroke();

    // Bottom-Left
    this.ctx.beginPath();
    this.ctx.moveTo(x - 2, y + s - cornerLen);
    this.ctx.lineTo(x - 2, y + s + 2);
    this.ctx.lineTo(x + cornerLen, y + s + 2);
    this.ctx.stroke();

    // Bottom-Right
    this.ctx.beginPath();
    this.ctx.moveTo(x + s + 2, y + s - cornerLen);
    this.ctx.lineTo(x + s + 2, y + s + 2);
    this.ctx.lineTo(x + s - cornerLen, y + s + 2);
    this.ctx.stroke();

    // 3. Draw grid lines
    this.ctx.strokeStyle = 'rgba(255, 255, 255, 0.15)';
    this.ctx.lineWidth = 1;
    for (let i = 1; i < 3; i++) {
      // Vertical
      this.ctx.beginPath();
      this.ctx.moveTo(x + i * this.cellSize, y);
      this.ctx.lineTo(x + i * this.cellSize, y + s);
      this.ctx.stroke();

      // Horizontal
      this.ctx.beginPath();
      this.ctx.moveTo(x, y + i * this.cellSize);
      this.ctx.lineTo(x + s, y + i * this.cellSize);
      this.ctx.stroke();
    }

    // 4. Draw color dots preview & sample spots
    const currentFace = this.getCurrentFaceInfo();
    
    currentColors.forEach((rgb, idx) => {
      const r = Math.floor(idx / 3);
      const c = idx % 3;
      const cx = x + (c + 0.5) * this.cellSize;
      const cy = y + (r + 0.5) * this.cellSize;

      // Sample box outline
      this.ctx.strokeStyle = 'rgba(255, 255, 255, 0.5)';
      this.ctx.lineWidth = 1.5;
      this.ctx.strokeRect(cx - 6, cy - 6, 12, 12);

      // Temporary color prediction just for preview
      const colorName = this.classifySingleColor(rgb);
      const displayColors = {
        'U': '#ffffff', 'D': '#ffeb3b', 'F': '#4caf50', 
        'B': '#2196f3', 'L': '#ff9800', 'R': '#f44336'
      };

      // Draw mini preview badge inside the cell
      this.ctx.fillStyle = displayColors[colorName] || '#9e9e9e';
      this.ctx.beginPath();
      this.ctx.arc(cx, cy + 22, 6, 0, Math.PI * 2);
      this.ctx.fill();
      this.ctx.strokeStyle = '#ffffff';
      this.ctx.lineWidth = 1;
      this.ctx.stroke();
      
      // Highlight the center piece to show the target face color
      if (idx === 4) {
        this.ctx.fillStyle = 'rgba(0, 229, 255, 0.2)';
        this.ctx.fillRect(cx - this.cellSize/2 + 2, cy - this.cellSize/2 + 2, this.cellSize - 4, this.cellSize - 4);
        
        this.ctx.strokeStyle = '#00e5ff';
        this.ctx.lineWidth = 1.5;
        this.ctx.strokeRect(cx - 15, cy - 15, 30, 30);
      }
    });

    // Draw scan instruction overlay text
    this.ctx.fillStyle = 'rgba(11, 11, 20, 0.85)';
    this.ctx.fillRect(x, y + s - 40, s, 40);

    this.ctx.font = 'bold 13px sans-serif';
    this.ctx.fillStyle = '#ffffff';
    this.ctx.textAlign = 'center';
    this.ctx.fillText(
      `Scanning: ${currentFace.name.toUpperCase()}`,
      x + s / 2,
      y + s - 24
    );
    
    this.ctx.font = '11px sans-serif';
    this.ctx.fillStyle = '#00e5ff';
    this.ctx.fillText(
      this.autoCaptureHint || `Hold steady for auto capture`,
      x + s / 2,
      y + s - 8
    );
  }

  // Pre-classification using temporary references before full calibration
  classifySingleColor(rgb) {
    return this.getColorMatch(rgb).face;
  }

  getColorMatch(rgb) {
    let minDist = Infinity;
    let match = 'U';
    
    const lab = this.rgbToLab(rgb[0], rgb[1], rgb[2]);

    for (const [face, refRGB] of Object.entries(this.colorReferences)) {
      const refLab = this.rgbToLab(refRGB[0], refRGB[1], refRGB[2]);
      const dist = Math.pow(lab[0] - refLab[0], 2) + 
                   Math.pow(lab[1] - refLab[1], 2) + 
                   Math.pow(lab[2] - refLab[2], 2);

      if (dist < minDist) {
        minDist = dist;
        match = face;
      }
    }
    return { face: match, distance: minDist };
  }

  updateAutoCapture(currentColors) {
    if (!this.autoCaptureEnabled || this.autoCaptureLocked || !this.onAutoCapture) return;
    if (currentColors.length !== 9) return;

    const matches = currentColors.map(rgb => this.getColorMatch(rgb));
    const currentFace = this.getCurrentFaceInfo();
    const centerMatch = matches[4];
    const allCellsConfident = matches.every(match => match.distance <= this.maxColorDistanceForAutoCapture);

    if (centerMatch.face !== currentFace.face) {
      this.autoCaptureHint = `Show ${currentFace.centerColor} center face`;
      this.resetAutoCaptureStability();
      return;
    }

    if (!allCellsConfident) {
      this.autoCaptureHint = `Improve lighting / align all stickers`;
      this.resetAutoCaptureStability();
      return;
    }

    this.autoCaptureHint = `Hold steady for auto capture`;

    const signature = matches.map(match => match.face).join('');
    if (signature === this.lastAutoSignature) {
      this.stableFrameCount++;
    } else {
      this.lastAutoSignature = signature;
      this.stableFrameCount = 1;
    }

    if (this.stableFrameCount >= this.autoCaptureFrameTarget) {
      this.autoCaptureLocked = true;
      this.onAutoCapture({
        face: currentFace.face,
        signature
      });
    }
  }

  resetAutoCaptureStability() {
    this.lastAutoSignature = '';
    this.stableFrameCount = 0;
  }

  // Capture current face colors into storage
  captureFace() {
    if (!this.isActive) return false;
    
    const currentColors = this.sampleGridColors();
    const faceInfo = this.getCurrentFaceInfo();
    this.scannedData[faceInfo.face] = currentColors;

    console.log(`[Scanner] Captured face ${faceInfo.face}:`, currentColors);

    // Proceed to next face
    this.currentScanIndex++;
    this.resetAutoCaptureStability();
    this.autoCaptureHint = '';
    this.autoCaptureLocked = false;
    if (this.currentScanIndex >= this.scanSequence.length) {
      this.isActive = false;
      this.stop();
      return true; // Scan completed
    }
    return false; // Still scanning
  }

  // Calibrate references based on scanned centers and return classified 54-char string
  processScannedData() {
    // 1. Establish the calibrated references from the centers (index 4 of each scanned face)
    // F-center (index 4) -> 'F', R-center (index 4) -> 'R', etc.
    const faces = ['F', 'R', 'B', 'L', 'U', 'D'];
    faces.forEach(f => {
      if (this.scannedData[f]) {
        // The 5th item (index 4) is the center sticker
        this.colorReferences[f] = this.scannedData[f][4];
      }
    });

    console.log('[Scanner] Calibrated Reference Colors (RGB):', this.colorReferences);

    // 2. Classify all 54 stickers
    // The final string must be in order: U, R, F, D, L, B
    let result = [];
    const orderedFaces = ['U', 'R', 'F', 'D', 'L', 'B'];

    orderedFaces.forEach(f => {
      const rawFaceRGBs = this.scannedData[f];
      if (!rawFaceRGBs) {
        // Fallback to solved face if not scanned
        for (let i = 0; i < 9; i++) result.push(f);
        return;
      }

      rawFaceRGBs.forEach((rgb) => {
        const classifiedFace = this.classifyColorWithCalibratedRefs(rgb);
        result.push(classifiedFace);
      });
    });

    const finalString = result.join('');
    console.log('[Scanner] Final classified state string:', finalString);
    return finalString;
  }

  classifyColorWithCalibratedRefs(rgb) {
    let minDist = Infinity;
    let match = 'U';

    const lab = this.rgbToLab(rgb[0], rgb[1], rgb[2]);

    for (const [face, refRGB] of Object.entries(this.colorReferences)) {
      const refLab = this.rgbToLab(refRGB[0], refRGB[1], refRGB[2]);
      
      // Calculate Euclidean distance in Lab color space (perceptually uniform)
      const dist = Math.pow(lab[0] - refLab[0], 2) + 
                   Math.pow(lab[1] - refLab[1], 2) + 
                   Math.pow(lab[2] - refLab[2], 2);

      if (dist < minDist) {
        minDist = dist;
        match = face;
      }
    }
    return match;
  }

  // Convert RGB to CIELAB space for perceptually accurate color matching
  rgbToLab(r, g, b) {
    // Normalize RGB
    let rN = r / 255;
    let gN = g / 255;
    let bN = b / 255;

    rN = rN > 0.04045 ? Math.pow((rN + 0.055) / 1.055, 2.4) : rN / 12.92;
    gN = gN > 0.04045 ? Math.pow((gN + 0.055) / 1.055, 2.4) : gN / 12.92;
    bN = bN > 0.04045 ? Math.pow((bN + 0.055) / 1.055, 2.4) : bN / 12.92;

    // Convert to XYZ space (D65 white point reference)
    const x = (rN * 0.4124 + gN * 0.3576 + bN * 0.1805) * 100;
    const y = (rN * 0.2126 + gN * 0.7152 + bN * 0.0722) * 100;
    const z = (rN * 0.0193 + gN * 0.1192 + bN * 0.9505) * 100;

    // XYZ to Lab
    const xN = x / 95.047;
    const yN = y / 100.000;
    const zN = z / 108.883;

    const fx = xN > 0.008856 ? Math.pow(xN, 1/3) : (7.787 * xN) + (16/116);
    const fy = yN > 0.008856 ? Math.pow(yN, 1/3) : (7.787 * yN) + (16/116);
    const fz = zN > 0.008856 ? Math.pow(zN, 1/3) : (7.787 * zN) + (16/116);

    const L = (116 * fy) - 16;
    const a = 500 * (fx - fy);
    const bColor = 200 * (fy - fz);

    return [L, a, bColor];
  }
}
