import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { Maximize2, Minimize2, RotateCcw } from 'lucide-react';

const _dummy = new THREE.Object3D();
const _targetCamPos = new THREE.Vector3(0, 0.4, 5.2);
const _curColor = new THREE.Color(0x0a0a0a);
const _targetColor = new THREE.Color(0x0a0a0a);
const _curAccent = new THREE.Color(0x525252);
const _targetAccent = new THREE.Color(0x525252);

const STATE_PALETTES = {
  idle: { primary: 0x0a0a0a, accent: 0x525252, spin: 0.42, label: 'STANDBY // NOMINAL' },
  listening: { primary: 0x000000, accent: 0x262626, spin: 1.25, label: 'ACOUSTIC UPLINK // LISTENING' },
  thinking: { primary: 0x000000, accent: 0x171717, spin: 2.35, label: 'NEURAL MATRIX // REASONING' },
  processing: { primary: 0x000000, accent: 0x171717, spin: 2.35, label: 'NEURAL MATRIX // REASONING' },
  acting: { primary: 0x000000, accent: 0x333333, spin: 1.85, label: 'EXECUTION BUS // ACTING' },
  speaking: { primary: 0x111111, accent: 0x404040, spin: 1.05, label: 'VOCAL SYNTH // SPEAKING' },
  offline: { primary: 0x8a8a8a, accent: 0xc4c4c4, spin: 0.14, label: 'LOCAL CORTEX // OFFLINE' },
};

function detectSoftwareWebGL() {
  try {
    const canvas = document.createElement('canvas');
    const gl = canvas.getContext('webgl2') || canvas.getContext('webgl');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param) || '');
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return true;
  }
}

function createHaloTexture() {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  const grad = ctx.createRadialGradient(size / 2, size / 2, 6, size / 2, size / 2, size / 2);
  grad.addColorStop(0, 'rgba(0, 0, 0, 0.22)');
  grad.addColorStop(0.32, 'rgba(0, 0, 0, 0.09)');
  grad.addColorStop(0.65, 'rgba(0, 0, 0, 0.025)');
  grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function AiCoreVisualizer({
  state = 'idle',
  audioLevel = 0,
  internetOnline = true,
  liveTraceText = '',
  cpuLoad = 0,
  memLoad = 0,
}) {
  const mountRef = useRef(null);
  const stateRef = useRef({ state, audioLevel, internetOnline });
  const resetCamRef = useRef(null);
  const [expanded, setExpanded] = useState(false);
  const [webglFailed, setWebglFailed] = useState(false);

  const effectiveState = !internetOnline && state === 'idle' ? 'offline' : state;
  const paletteInfo = STATE_PALETTES[effectiveState] || STATE_PALETTES.idle;

  useEffect(() => {
    stateRef.current = { state: effectiveState, audioLevel, internetOnline };
  }, [effectiveState, audioLevel, internetOnline]);

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return undefined;

    const prefersReduced =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

    let renderer;
    let scene;
    let camera;
    let controls;
    let frameId = 0;
    let disposed = false;

    const isSoftwareGl = detectSoftwareWebGL();

    try {
      renderer = new THREE.WebGLRenderer({
        antialias: !isSoftwareGl,
        powerPreference: 'high-performance',
        alpha: false,
      });
    } catch {
      setWebglFailed(true);
      return undefined;
    }

    const width = Math.max(container.clientWidth || 520, 280);
    const height = Math.max(container.clientHeight || 320, 260);

    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.1;
    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(width, height);
    renderer.setClearColor(0xffffff, 1);

    container.innerHTML = '';
    container.appendChild(renderer.domElement);
    renderer.domElement.style.display = 'block';
    renderer.domElement.style.width = '100%';
    renderer.domElement.style.height = '100%';
    renderer.domElement.style.outline = 'none';

    scene = new THREE.Scene();
    scene.background = new THREE.Color(0xffffff);
    scene.fog = new THREE.FogExp2(0xffffff, 0.045);

    camera = new THREE.PerspectiveCamera(40, width / height, 0.1, 60);
    camera.position.copy(_targetCamPos);

    // Crisp monochrome studio lighting for obsidian core highlights
    const ambient = new THREE.AmbientLight(0xffffff, 1.4);
    scene.add(ambient);

    const keyLight = new THREE.DirectionalLight(0xffffff, 2.4);
    keyLight.position.set(4, 5, 5);
    scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight(0xe5e5e5, 1.4);
    rimLight.position.set(-4, -3, -2);
    scene.add(rimLight);

    controls = new OrbitControls(camera, renderer.domElement);
    controls.enablePan = false;
    controls.enableDamping = !isSoftwareGl;
    controls.dampingFactor = 0.06;
    controls.minDistance = 3.2;
    controls.maxDistance = 8.4;
    controls.minPolarAngle = Math.PI * 0.16;
    controls.maxPolarAngle = Math.PI * 0.84;

    let resettingCamera = false;
    controls.addEventListener('start', () => {
      resettingCamera = false;
    });
    resetCamRef.current = () => {
      resettingCamera = true;
    };

    const coreAssembly = new THREE.Group();
    scene.add(coreAssembly);

    // 1. Matte-Metallic Obsidian Heart
    const heartGeo = new THREE.IcosahedronGeometry(0.46, 3);
    const heartMat = new THREE.MeshStandardMaterial({
      color: 0x0a0a0a,
      emissive: 0x000000,
      emissiveIntensity: 0.1,
      metalness: 0.55,
      roughness: 0.25,
    });
    const heartMesh = new THREE.Mesh(heartGeo, heartMat);
    coreAssembly.add(heartMesh);

    // 2. Subtle Monochrome Ambient Aura Sprite
    const haloTex = createHaloTexture();
    const haloMat = new THREE.SpriteMaterial({
      map: haloTex,
      color: 0x000000,
      transparent: true,
      opacity: 0.55,
      depthWrite: false,
    });
    const haloSprite = new THREE.Sprite(haloMat);
    haloSprite.scale.set(2.5, 2.5, 1);
    coreAssembly.add(haloSprite);

    // 3. Inner Geodesic Synaptic Cage
    const innerCageGeo = new THREE.EdgesGeometry(new THREE.IcosahedronGeometry(0.74, 2));
    const innerCageMat = new THREE.LineBasicMaterial({
      color: 0x000000,
      transparent: true,
      opacity: 0.72,
    });
    const innerCage = new THREE.LineSegments(innerCageGeo, innerCageMat);
    coreAssembly.add(innerCage);

    // 4. Outer Octahedral Neural Lattice
    const outerCageGeo = new THREE.EdgesGeometry(new THREE.IcosahedronGeometry(1.02, 1));
    const outerCageMat = new THREE.LineBasicMaterial({
      color: 0x525252,
      transparent: true,
      opacity: 0.32,
    });
    const outerCage = new THREE.LineSegments(outerCageGeo, outerCageMat);
    coreAssembly.add(outerCage);

    // 5. Segmented Precision Rings (3 tilted counter-rotating HUD rings)
    const ringGroup1 = new THREE.Group();
    const arcAngles1 = [
      [0, Math.PI * 0.52],
      [Math.PI * 0.68, Math.PI * 0.56],
      [Math.PI * 1.4, Math.PI * 0.45],
    ];
    const ringMat1 = new THREE.MeshBasicMaterial({
      color: 0x000000,
      transparent: true,
      opacity: 0.88,
      side: THREE.DoubleSide,
    });
    for (const [start, len] of arcAngles1) {
      const geo = new THREE.RingGeometry(1.16, 1.23, 36, 1, start, len);
      ringGroup1.add(new THREE.Mesh(geo, ringMat1));
    }
    ringGroup1.rotation.x = Math.PI * 0.28;
    coreAssembly.add(ringGroup1);

    // 6. Precision Gyroscopic Torus Ring
    const ring2Geo = new THREE.TorusGeometry(1.42, 0.018, 16, 112);
    const ring2Mat = new THREE.MeshBasicMaterial({
      color: 0x262626,
      transparent: true,
      opacity: 0.65,
    });
    const ring2 = new THREE.Mesh(ring2Geo, ring2Mat);
    ring2.rotation.y = Math.PI * 0.34;
    ring2.rotation.x = Math.PI * 0.14;
    coreAssembly.add(ring2);

    // 7. Outer Segmented Calibration Ring
    const ringGroup3 = new THREE.Group();
    const ringMat3 = new THREE.MeshBasicMaterial({
      color: 0x000000,
      transparent: true,
      opacity: 0.42,
      side: THREE.DoubleSide,
    });
    for (let s = 0; s < 6; s++) {
      const start = (s / 6) * Math.PI * 2;
      const geo = new THREE.RingGeometry(1.62, 1.66, 20, 1, start, Math.PI * 0.22);
      ringGroup3.add(new THREE.Mesh(geo, ringMat3));
    }
    ringGroup3.rotation.x = -Math.PI * 0.22;
    coreAssembly.add(ringGroup3);

    // 8. 64 Radial Acoustic & Cognitive Equalizer Bars (InstancedMesh)
    const pipCount = 64;
    const pipGeo = new THREE.BoxGeometry(0.022, 0.16, 0.022);
    const pipMat = new THREE.MeshBasicMaterial({
      color: 0x000000,
      transparent: true,
      opacity: 0.85,
    });
    const pipsMesh = new THREE.InstancedMesh(pipGeo, pipMat, pipCount);
    pipsMesh.frustumCulled = false;
    coreAssembly.add(pipsMesh);

    const updatePips = (elapsed, level, mode) => {
      const radius = 1.82;
      for (let i = 0; i < pipCount; i++) {
        const angle = (i / pipCount) * Math.PI * 2;
        const wave =
          mode === 'listening' || mode === 'speaking'
            ? Math.max(0.18, Math.abs(Math.sin(angle * 6 + elapsed * 8.5)) * (0.55 + level * 2.8))
            : mode === 'thinking' || mode === 'processing' || mode === 'acting'
              ? 0.4 + 0.95 * Math.abs(Math.sin(angle * 4 - elapsed * 6.5))
              : mode === 'offline'
                ? 0.18
                : 0.28 + 0.24 * Math.abs(Math.sin(angle * 3 + elapsed * 2.2));

        _dummy.position.set(Math.cos(angle) * radius, 0, Math.sin(angle) * radius);
        _dummy.rotation.set(0, -angle, 0);
        _dummy.scale.set(1, wave, 1);
        _dummy.updateMatrix();
        pipsMesh.setMatrixAt(i, _dummy.matrix);
      }
      pipsMesh.instanceMatrix.needsUpdate = true;
    };
    updatePips(0, 0, 'idle');
    pipsMesh.computeBoundingSphere();

    // 9. Orbiting Neural Synapse Particles
    const particleCount = isSoftwareGl ? 100 : 260;
    const posArr = new Float32Array(particleCount * 3);
    for (let i = 0; i < particleCount; i++) {
      const r = 1.25 + Math.random() * 1.4;
      const theta = Math.random() * Math.PI * 2;
      const phi = Math.acos(2 * Math.random() - 1);
      posArr[i * 3] = r * Math.sin(phi) * Math.cos(theta);
      posArr[i * 3 + 1] = r * Math.cos(phi) * 0.72;
      posArr[i * 3 + 2] = r * Math.sin(phi) * Math.sin(theta);
    }
    const pGeo = new THREE.BufferGeometry();
    pGeo.setAttribute('position', new THREE.BufferAttribute(posArr, 3));
    const pMat = new THREE.PointsMaterial({
      color: 0x262626,
      size: 0.036,
      transparent: true,
      opacity: 0.65,
      depthWrite: false,
    });
    const particles = new THREE.Points(pGeo, pMat);
    coreAssembly.add(particles);

    // 10. Subtle Floor Calibration Grid Ring
    const floorRingGeo = new THREE.RingGeometry(1.85, 1.88, 96);
    const floorRingMat = new THREE.MeshBasicMaterial({
      color: 0x000000,
      transparent: true,
      opacity: 0.14,
      side: THREE.DoubleSide,
    });
    const floorRing = new THREE.Mesh(floorRingGeo, floorRingMat);
    floorRing.rotation.x = -Math.PI / 2;
    floorRing.position.y = -1.78;
    scene.add(floorRing);

    const onContextLost = (e) => {
      e.preventDefault();
      setWebglFailed(true);
    };
    const onContextRestored = () => setWebglFailed(false);
    renderer.domElement.addEventListener('webglcontextlost', onContextLost);
    renderer.domElement.addEventListener('webglcontextrestored', onContextRestored);

    const resizeObserver = new ResizeObserver(() => {
      if (!container || disposed) return;
      const w = Math.max(container.clientWidth, 240);
      const h = Math.max(container.clientHeight, 220);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    });
    resizeObserver.observe(container);

    const clock = new THREE.Clock();
    let dampedLevel = 0;
    let dampedSpin = 0.42;
    let dampedScale = 1;

    function afterDraw(cb) {
      const gl = renderer.getContext();
      if (!gl || typeof gl.fenceSync !== 'function') {
        frameId = window.setTimeout(cb, 75);
        return;
      }
      const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      gl.flush();
      const poll = () => {
        if (disposed) {
          gl.deleteSync(sync);
          return;
        }
        const status = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
        if (status === gl.UNSIGNALED) {
          frameId = window.setTimeout(poll, 5);
        } else {
          gl.deleteSync(sync);
          frameId = window.setTimeout(cb, 75);
        }
      };
      frameId = window.setTimeout(poll, 5);
    }

    function tick() {
      if (disposed) return;
      const delta = Math.min(clock.getDelta(), 0.1);
      const elapsed = clock.getElapsedTime();
      const { state: mode, audioLevel: rawLevel } = stateRef.current;
      const pal = STATE_PALETTES[mode] || STATE_PALETTES.idle;

      _targetColor.setHex(pal.primary);
      _targetAccent.setHex(pal.accent);
      const lerpAlpha = Math.min(1, delta * 5.5);
      _curColor.lerp(_targetColor, lerpAlpha);
      _curAccent.lerp(_targetAccent, lerpAlpha);

      // Apply live monochrome color morphing across all core strata
      heartMat.color.copy(_curColor);
      haloMat.color.copy(_curColor);
      innerCageMat.color.copy(_curColor);
      outerCageMat.color.copy(_curAccent);
      ringMat1.color.copy(_curColor);
      ring2Mat.color.copy(_curAccent);
      ringMat3.color.copy(_curColor);
      pipMat.color.copy(_curColor);
      pMat.color.copy(_curAccent);
      floorRingMat.color.copy(_curColor);

      const targetScale =
        mode === 'listening' || mode === 'speaking'
          ? 1 + Math.min(0.28, rawLevel * 0.34)
          : mode === 'thinking' || mode === 'processing'
            ? 1 + Math.sin(elapsed * 5.2) * 0.07
            : mode === 'acting'
              ? 1 + Math.sin(elapsed * 6.5) * 0.06
              : 1 + Math.sin(elapsed * 1.8) * 0.03;

      dampedLevel = THREE.MathUtils.damp(dampedLevel, rawLevel, 10, delta);
      dampedSpin = THREE.MathUtils.damp(dampedSpin, pal.spin, 5, delta);
      dampedScale = THREE.MathUtils.damp(dampedScale, targetScale, 9, delta);

      if (!prefersReduced) {
        coreAssembly.position.y = Math.sin(elapsed * 1.5) * 0.055;
        heartMesh.scale.setScalar(dampedScale);
        heartMesh.rotation.y += delta * dampedSpin * 0.85;
        heartMesh.rotation.x += delta * dampedSpin * 0.32;

        const haloPulse = 2.35 + (dampedScale - 1) * 3.2;
        haloSprite.scale.set(haloPulse, haloPulse, 1);

        innerCage.rotation.y -= delta * dampedSpin * 0.65;
        innerCage.rotation.z += delta * dampedSpin * 0.28;

        outerCage.rotation.y += delta * dampedSpin * 0.35;
        outerCage.rotation.x -= delta * dampedSpin * 0.22;

        ringGroup1.rotation.z += delta * dampedSpin * 0.85;
        ringGroup1.rotation.y += delta * dampedSpin * 0.25;

        ring2.rotation.x -= delta * dampedSpin * 0.55;
        ring2.rotation.y += delta * dampedSpin * 0.45;

        ringGroup3.rotation.z -= delta * dampedSpin * 0.48;
        ringGroup3.rotation.y -= delta * dampedSpin * 0.18;

        particles.rotation.y += delta * dampedSpin * 0.22;
        particles.rotation.x = Math.sin(elapsed * 0.3) * 0.12;

        pipsMesh.rotation.y += delta * dampedSpin * 0.28;
        updatePips(elapsed, dampedLevel, mode);
      }

      if (resettingCamera) {
        camera.position.x = THREE.MathUtils.damp(camera.position.x, _targetCamPos.x, 6, delta);
        camera.position.y = THREE.MathUtils.damp(camera.position.y, _targetCamPos.y, 6, delta);
        camera.position.z = THREE.MathUtils.damp(camera.position.z, _targetCamPos.z, 6, delta);
        if (camera.position.distanceTo(_targetCamPos) < 0.02) {
          camera.position.copy(_targetCamPos);
          resettingCamera = false;
        }
      }

      controls.update();
      renderer.render(scene, camera);

      if (isSoftwareGl) {
        afterDraw(tick);
      } else {
        frameId = requestAnimationFrame(tick);
      }
    }

    tick();

    return () => {
      disposed = true;
      cancelAnimationFrame(frameId);
      clearTimeout(frameId);
      resizeObserver.disconnect();
      renderer.domElement.removeEventListener('webglcontextlost', onContextLost);
      renderer.domElement.removeEventListener('webglcontextrestored', onContextRestored);
      controls.dispose();
      haloTex.dispose();
      scene.traverse((obj) => {
        if (obj.geometry) obj.geometry.dispose();
        if (obj.material) {
          if (Array.isArray(obj.material)) obj.material.forEach((m) => m.dispose());
          else obj.material.dispose();
        }
      });
      renderer.dispose();
    };
  }, []);

  const isElevated =
    effectiveState === 'thinking' ||
    effectiveState === 'processing' ||
    effectiveState === 'acting' ||
    effectiveState === 'listening';

  return (
    <div className="relative flex flex-col">
      <div
        className={`relative w-full bg-white rounded-lg border overflow-hidden transition-all duration-300 ${
          isElevated
            ? 'border-black shadow-[0_12px_30px_-14px_rgba(0,0,0,0.22)]'
            : 'border-black/15 shadow-[0_8px_24px_-16px_rgba(0,0,0,0.14)]'
        } ${expanded ? 'h-[450px]' : 'h-[290px]'}`}
      >
        {webglFailed ? (
          <div className="w-full h-full flex flex-col items-center justify-center bg-white text-center p-6">
            <div className="w-28 h-28 rounded-full border-2 border-black flex items-center justify-center">
              <div className="w-12 h-12 rounded-full bg-black/10 border-2 border-black" />
            </div>
            <p className="mt-3 text-xs font-mono text-[#525252]">
              ARCHITECTURAL 2D FALLBACK ACTIVE
            </p>
          </div>
        ) : (
          <div ref={mountRef} className="w-full h-full cursor-grab active:cursor-grabbing" />
        )}

        {/* Top-Left HUD Designation Overlay */}
        <div className="pointer-events-none absolute top-3 left-3.5 flex flex-col gap-0.5">
          <div className="flex items-center gap-2">
            <span
              className={`w-2 h-2 rounded-full hud-pulse-dot ${
                effectiveState === 'offline' ? 'bg-[#A3A3A3]' : 'bg-black'
              }`}
            />
            <span className="font-hud text-[10px] tracking-[0.22em] text-black font-semibold">
              J.A.R.V.I.S. // MK-VII CORE
            </span>
          </div>
          <span className="font-mono text-[10px] tracking-wider text-[#525252]">
            {paletteInfo.label}
          </span>
        </div>

        {/* Top-Right Telemetry Micro-Readout */}
        <div className="pointer-events-none absolute top-3 right-3.5 text-right font-mono text-[10px] text-[#525252] space-y-0.5">
          <div className="tabular-nums">CPU {cpuLoad || 0}% · MEM {memLoad || 0}%</div>
          <div className="tabular-nums text-black font-semibold">
            SYNAPSE {Math.round((0.32 + audioLevel * 0.68) * 100)}%
          </div>
        </div>

        {/* Live Cognitive Thought Ticker when Thinking / Acting */}
        {liveTraceText && (
          <div className="pointer-events-none absolute bottom-12 left-1/2 -translate-x-1/2 max-w-[90%] px-3 py-1 rounded bg-black text-white text-[11px] font-mono truncate shadow-md">
            ▸ {liveTraceText}
          </div>
        )}

        {/* Bottom Control Dock */}
        <div className="absolute bottom-2.5 left-1/2 -translate-x-1/2 flex items-center gap-3 px-3.5 py-1.5 rounded-full bg-white/95 border border-black/20 text-[10px] font-mono text-[#0A0A0A] shadow-sm">
          <span className="whitespace-nowrap uppercase tracking-wider font-semibold text-black">
            {effectiveState}
          </span>
          <span className="text-black/20" aria-hidden="true">|</span>
          <button
            type="button"
            onClick={() => resetCamRef.current?.()}
            className="flex items-center gap-1 text-[#525252] hover:text-black whitespace-nowrap transition-colors"
            title="Reset core camera"
          >
            <RotateCcw className="w-3 h-3" />
            <span>Reset</span>
          </button>
          <button
            type="button"
            onClick={() => setExpanded((prev) => !prev)}
            className="flex items-center gap-1 text-[#525252] hover:text-black whitespace-nowrap transition-colors"
            title={expanded ? 'Compact core view' : 'Expand core view'}
          >
            {expanded ? <Minimize2 className="w-3 h-3" /> : <Maximize2 className="w-3 h-3" />}
            <span>{expanded ? 'Compact' : 'Expand'}</span>
          </button>
        </div>
      </div>
    </div>
  );
}
