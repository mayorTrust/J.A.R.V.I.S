import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { Maximize2, Minimize2, RotateCcw } from 'lucide-react';

// Reusable math helpers outside render loop (zero GC)
const _dummy = new THREE.Object3D();
const _targetCamPos = new THREE.Vector3(0, 0.35, 4.9);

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

function createContactShadowTexture() {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  const grad = ctx.createRadialGradient(size / 2, size / 2, 8, size / 2, size / 2, size / 2);
  grad.addColorStop(0, 'rgba(0, 0, 0, 0.24)');
  grad.addColorStop(0.45, 'rgba(0, 0, 0, 0.09)');
  grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function AiCoreVisualizer({ state = 'idle', audioLevel = 0, internetOnline = true }) {
  const mountRef = useRef(null);
  const stateRef = useRef({ state, audioLevel, internetOnline });
  const resetCamRef = useRef(null);
  const [expanded, setExpanded] = useState(false);
  const [webglFailed, setWebglFailed] = useState(false);

  const effectiveState = !internetOnline && state === 'idle' ? 'offline' : state;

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
    const height = Math.max(container.clientHeight || 300, 240);

    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.08;
    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(width, height);
    renderer.shadowMap.enabled = !isSoftwareGl;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.setClearColor(0xffffff, 1);

    container.innerHTML = '';
    container.appendChild(renderer.domElement);
    renderer.domElement.style.display = 'block';
    renderer.domElement.style.width = '100%';
    renderer.domElement.style.height = '100%';
    renderer.domElement.style.outline = 'none';

    scene = new THREE.Scene();
    scene.background = new THREE.Color(0xffffff);
    scene.fog = new THREE.Fog(0xffffff, 9, 22);

    camera = new THREE.PerspectiveCamera(38, width / height, 0.1, 50);
    camera.position.copy(_targetCamPos);

    // Studio Environment reflections (RoomEnvironment)
    const pmremGenerator = new THREE.PMREMGenerator(renderer);
    const envTex = pmremGenerator.fromScene(new RoomEnvironment(), 0.04).texture;
    scene.environment = envTex;
    pmremGenerator.dispose();

    // 3-point gallery lighting rig
    const hemiLight = new THREE.HemisphereLight(0xffffff, 0xd4d4d4, 0.9);
    scene.add(hemiLight);

    const keyLight = new THREE.DirectionalLight(0xfffaf2, 2.2);
    keyLight.position.set(4.5, 6, 5);
    if (!isSoftwareGl) {
      keyLight.castShadow = true;
      keyLight.shadow.mapSize.set(1024, 1024);
      keyLight.shadow.camera.near = 1;
      keyLight.shadow.camera.far = 20;
      keyLight.shadow.camera.left = -3.5;
      keyLight.shadow.camera.right = 3.5;
      keyLight.shadow.camera.top = 3.5;
      keyLight.shadow.camera.bottom = -3.5;
      keyLight.shadow.bias = -0.0005;
      keyLight.shadow.normalBias = 0.02;
    }
    scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight(0xe5e5e5, 1.15);
    rimLight.position.set(-5, 3, -4);
    scene.add(rimLight);

    // Orbit Controls
    controls = new OrbitControls(camera, renderer.domElement);
    controls.enablePan = false;
    controls.enableDamping = !isSoftwareGl;
    controls.dampingFactor = 0.06;
    controls.minDistance = 3.2;
    controls.maxDistance = 8.2;
    controls.minPolarAngle = Math.PI * 0.18;
    controls.maxPolarAngle = Math.PI * 0.82;

    let resettingCamera = false;
    controls.addEventListener('start', () => {
      resettingCamera = false;
    });

    resetCamRef.current = () => {
      resettingCamera = true;
    };

    // Composite 3D J.A.R.V.I.S. Core Assembly (THREE.Group)
    const coreAssembly = new THREE.Group();
    scene.add(coreAssembly);

    // 1. Inner Obsidian Resonator Sphere
    const innerGeo = new THREE.IcosahedronGeometry(0.54, 2);
    const innerMat = new THREE.MeshPhysicalMaterial({
      color: 0x0a0a0a,
      metalness: 0.92,
      roughness: 0.14,
      clearcoat: 1.0,
      clearcoatRoughness: 0.08,
    });
    const innerCore = new THREE.Mesh(innerGeo, innerMat);
    innerCore.castShadow = !isSoftwareGl;
    coreAssembly.add(innerCore);

    // 2. Geodesic Wireframe Cage
    const cageGeo = new THREE.EdgesGeometry(new THREE.IcosahedronGeometry(0.66, 1));
    const cageMat = new THREE.LineBasicMaterial({
      color: 0x000000,
      transparent: true,
      opacity: 0.34,
    });
    const cageLines = new THREE.LineSegments(cageGeo, cageMat);
    coreAssembly.add(cageLines);

    // 3. Machined Equatorial Gimbal Collar (LatheGeometry)
    const lathePts = [
      new THREE.Vector2(0.72, -0.09),
      new THREE.Vector2(0.84, -0.06),
      new THREE.Vector2(0.84, 0.06),
      new THREE.Vector2(0.72, 0.09),
    ];
    const collarGeo = new THREE.LatheGeometry(lathePts, 48);
    const collarMat = new THREE.MeshStandardMaterial({
      color: 0x171717,
      metalness: 0.78,
      roughness: 0.44,
    });
    const collarMesh = new THREE.Mesh(collarGeo, collarMat);
    collarMesh.castShadow = !isSoftwareGl;
    coreAssembly.add(collarMesh);

    // 4. Inner Satin Titanium Armillary Ring
    const ring1Geo = new THREE.TorusGeometry(0.98, 0.032, 24, 96);
    const ring1Mat = new THREE.MeshStandardMaterial({
      color: 0xd4d4d4,
      metalness: 0.86,
      roughness: 0.22,
    });
    const ring1 = new THREE.Mesh(ring1Geo, ring1Mat);
    ring1.rotation.x = Math.PI * 0.25;
    ring1.castShadow = !isSoftwareGl;
    coreAssembly.add(ring1);

    // 5. Middle Matte Carbon Ring
    const ring2Geo = new THREE.TorusGeometry(1.24, 0.042, 24, 112);
    const ring2Mat = new THREE.MeshStandardMaterial({
      color: 0x121212,
      metalness: 0.18,
      roughness: 0.74,
    });
    const ring2 = new THREE.Mesh(ring2Geo, ring2Mat);
    ring2.rotation.y = Math.PI * 0.35;
    ring2.castShadow = !isSoftwareGl;
    coreAssembly.add(ring2);

    // 6. Outer Mirror Obsidian Armillary Ring
    const ring3Geo = new THREE.TorusGeometry(1.52, 0.026, 24, 128);
    const ring3Mat = new THREE.MeshPhysicalMaterial({
      color: 0x050505,
      metalness: 0.95,
      roughness: 0.1,
      clearcoat: 0.9,
    });
    const ring3 = new THREE.Mesh(ring3Geo, ring3Mat);
    ring3.rotation.x = -Math.PI * 0.18;
    ring3.castShadow = !isSoftwareGl;
    coreAssembly.add(ring3);

    // 7. Helical Signal Conduit (TubeGeometry)
    const curvePoints = [];
    for (let i = 0; i <= 48; i++) {
      const t = (i / 48) * Math.PI * 2;
      const r = 1.08 + Math.sin(t * 3) * 0.16;
      curvePoints.push(
        new THREE.Vector3(Math.cos(t) * r, Math.sin(t * 2) * 0.28, Math.sin(t) * r)
      );
    }
    const conduitCurve = new THREE.CatmullRomCurve3(curvePoints, true);
    const conduitGeo = new THREE.TubeGeometry(conduitCurve, 96, 0.014, 10, true);
    const conduitMat = new THREE.MeshStandardMaterial({
      color: 0x0a0a0a,
      metalness: 0.85,
      roughness: 0.24,
    });
    const conduitMesh = new THREE.Mesh(conduitGeo, conduitMat);
    coreAssembly.add(conduitMesh);

    // 8. Radial Acoustic Telemetry Bars (InstancedMesh)
    const pipCount = 40;
    const pipGeo = new THREE.BoxGeometry(0.028, 0.14, 0.028);
    const pipMat = new THREE.MeshStandardMaterial({
      color: 0x0a0a0a,
      metalness: 0.4,
      roughness: 0.35,
    });
    const pipsMesh = new THREE.InstancedMesh(pipGeo, pipMat, pipCount);
    pipsMesh.frustumCulled = false;
    coreAssembly.add(pipsMesh);

    const updatePips = (elapsed, level, mode) => {
      const radius = 1.66;
      for (let i = 0; i < pipCount; i++) {
        const angle = (i / pipCount) * Math.PI * 2;
        const wave =
          mode === 'listening' || mode === 'speaking'
            ? Math.max(0.15, Math.abs(Math.sin(angle * 4 + elapsed * 7)) * (0.45 + level * 2.4))
            : mode === 'processing'
              ? 0.45 + 0.55 * Math.abs(Math.sin(angle * 2 - elapsed * 5))
              : mode === 'offline'
                ? 0.2
                : 0.35 + 0.18 * Math.sin(angle * 3 + elapsed * 2);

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

    // 9. Optical Glass Containment Shell
    const glassGeo = new THREE.SphereGeometry(0.88, 32, 32);
    const glassMat = new THREE.MeshPhysicalMaterial({
      color: 0xffffff,
      metalness: 0,
      roughness: 0.05,
      transmission: isSoftwareGl ? 0 : 0.88,
      transparent: true,
      opacity: isSoftwareGl ? 0.14 : 1,
      ior: 1.48,
      thickness: 0.4,
      depthWrite: false,
    });
    const glassShell = new THREE.Mesh(glassGeo, glassMat);
    glassShell.renderOrder = 2;
    coreAssembly.add(glassShell);

    // 10. Grounding Radial Contact Shadow on White Studio Floor
    const shadowTex = createContactShadowTexture();
    const shadowGeo = new THREE.PlaneGeometry(4.4, 4.4);
    const shadowMat = new THREE.MeshBasicMaterial({
      map: shadowTex,
      transparent: true,
      depthWrite: false,
      opacity: 0.85,
    });
    const shadowPlane = new THREE.Mesh(shadowGeo, shadowMat);
    shadowPlane.rotation.x = -Math.PI / 2;
    shadowPlane.position.y = -1.95;
    scene.add(shadowPlane);

    if (!isSoftwareGl) {
      renderer.compile(scene, camera);
    }

    // WebGL Context Loss Safety
    const onContextLost = (e) => {
      e.preventDefault();
      setWebglFailed(true);
    };
    const onContextRestored = () => {
      setWebglFailed(false);
    };
    renderer.domElement.addEventListener('webglcontextlost', onContextLost);
    renderer.domElement.addEventListener('webglcontextrestored', onContextRestored);

    // ResizeObserver for crisp container tracking (including Expand toggle)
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
    let dampedSpin = 0.35;
    let dampedScale = 1;

    function afterDraw(cb) {
      const gl = renderer.getContext();
      if (!gl || typeof gl.fenceSync !== 'function') {
        frameId = window.setTimeout(cb, 80);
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
          frameId = window.setTimeout(cb, 80);
        }
      };
      frameId = window.setTimeout(poll, 5);
    }

    function tick() {
      if (disposed) return;
      const delta = Math.min(clock.getDelta(), 0.1);
      const elapsed = clock.getElapsedTime();
      const { state: mode, audioLevel: rawLevel } = stateRef.current;

      const targetSpin =
        mode === 'processing'
          ? 2.2
          : mode === 'listening'
            ? 1.15
            : mode === 'speaking'
              ? 0.95
              : mode === 'offline'
                ? 0.12
                : 0.38;

      const targetScale =
        mode === 'listening' || mode === 'speaking'
          ? 1 + Math.min(0.24, rawLevel * 0.28)
          : mode === 'processing'
            ? 1 + Math.sin(elapsed * 4.5) * 0.05
            : 1 + Math.sin(elapsed * 1.6) * 0.025;

      dampedLevel = THREE.MathUtils.damp(dampedLevel, rawLevel, 10, delta);
      dampedSpin = THREE.MathUtils.damp(dampedSpin, targetSpin, 5, delta);
      dampedScale = THREE.MathUtils.damp(dampedScale, targetScale, 9, delta);

      if (!prefersReduced) {
        coreAssembly.position.y = Math.sin(elapsed * 1.4) * 0.05;
        innerCore.scale.setScalar(dampedScale);
        innerCore.rotation.y += delta * dampedSpin * 0.65;
        innerCore.rotation.x += delta * dampedSpin * 0.25;

        cageLines.rotation.y -= delta * dampedSpin * 0.45;
        cageLines.rotation.z += delta * dampedSpin * 0.2;

        collarMesh.rotation.y += delta * dampedSpin * 0.35;
        ring1.rotation.z += delta * dampedSpin * 0.7;
        ring1.rotation.x = Math.PI * 0.25 + Math.sin(elapsed * 0.8) * 0.15;

        ring2.rotation.x -= delta * dampedSpin * 0.55;
        ring2.rotation.y += delta * dampedSpin * 0.35;

        ring3.rotation.y += delta * dampedSpin * 0.42;
        ring3.rotation.z -= delta * dampedSpin * 0.22;

        conduitMesh.rotation.y -= delta * dampedSpin * 0.5;
        pipsMesh.rotation.y += delta * dampedSpin * 0.25;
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
      envTex.dispose();
      shadowTex.dispose();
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

  const stateLabels = {
    idle: 'Standby · Ready',
    listening: 'Listening · Microphone Active',
    processing: 'Reasoning · Evaluating Context',
    speaking: 'Speaking · Voice Output Active',
    offline: 'Offline · Local Utilities Operational',
  };

  return (
    <div className="relative flex flex-col">
      <div
        className={`relative w-full bg-white rounded-lg border border-black/10 overflow-hidden transition-all duration-200 ${
          expanded ? 'h-[440px]' : 'h-[280px]'
        }`}
      >
        {webglFailed ? (
          <div className="w-full h-full flex flex-col items-center justify-center bg-white text-center p-6">
            <div className="w-24 h-24 rounded-full border-2 border-black flex items-center justify-center">
              <div className="w-8 h-8 rounded-full bg-black" />
            </div>
            <p className="mt-3 text-xs font-mono text-[#525252]">
              3D WebGL viewport unavailable · 2D fallback active
            </p>
          </div>
        ) : (
          <div ref={mountRef} className="w-full h-full cursor-grab active:cursor-grabbing" />
        )}

        {/* Compact Bottom Control Dock (no backdrop-blur over WebGL) */}
        <div className="absolute bottom-3 left-1/2 -translate-x-1/2 flex items-center gap-3 px-3.5 py-1.5 rounded-full bg-white/95 border border-black/15 text-[11px] font-mono text-[#0A0A0A]">
          <span className="whitespace-nowrap">
            {stateLabels[effectiveState] || stateLabels.idle}
          </span>
          <span className="text-black/25" aria-hidden="true">|</span>
          <button
            type="button"
            onClick={() => resetCamRef.current?.()}
            className="flex items-center gap-1 text-[#525252] hover:text-black whitespace-nowrap"
            title="Reset 3D camera"
          >
            <RotateCcw className="w-3 h-3" />
            <span>Reset View</span>
          </button>
          <button
            type="button"
            onClick={() => setExpanded((prev) => !prev)}
            className="flex items-center gap-1 text-[#525252] hover:text-black whitespace-nowrap"
            title={expanded ? 'Compact 3D viewport' : 'Expand 3D viewport'}
          >
            {expanded ? <Minimize2 className="w-3 h-3" /> : <Maximize2 className="w-3 h-3" />}
            <span>{expanded ? 'Compact' : 'Expand'}</span>
          </button>
        </div>
      </div>
    </div>
  );
}
