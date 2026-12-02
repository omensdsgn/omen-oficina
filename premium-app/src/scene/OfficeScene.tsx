import { Auditoria } from './Auditoria';
import { useOmen } from '../core/omen';
import { CALIDAD_ELEGIDA, LITE, pasarALivianaSola } from '../core/lite';
import { Suspense, useEffect, useMemo, useRef } from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { Environment, Lightformer } from '@react-three/drei';
import { EffectComposer, N8AO, Bloom, Vignette, ToneMapping, HueSaturation, BrightnessContrast } from '@react-three/postprocessing';
import { ToneMappingMode } from 'postprocessing';
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { useOffice } from '../store/useOffice';
import { Office } from './Office';
import { Agents } from './Agents';
import { Player } from './Player';
import { Npcs } from './Npcs';
import { CameraDirector, PRESETS } from './CameraDirector';
import { FOOTPRINT } from '../world/layout';
import { RENDER, RenderController } from './RenderController';
import { PERF_SHOT, PerfProbe } from './PerfProbe';
import { INSIDE, insideIntensity, insideLight } from './inside';

/** Warm room lights, like ceiling lamps: [x, z, intensity, distance]. */
// Few, wide lights: every point light costs something on every pixel.
const ROOM_LIGHTS: [number, number, number, number][] = [
  [-15, -10, 22, 12], [-6.2, -10, 18, 10], [2.5, -10, 22, 13], [15, -10, 20, 12],
  [-15, 1.2, 20, 11], [-15, 10, 20, 11], [-4, 5, 28, 15],
  [7.5, 6, 26, 14], [15, 6, 26, 14], [0, 12.5, 9, 6],
];

/** The sun/moon shadows only change when the building does, so draw them a few times after loading, not every frame. */
function StaticShadows() {
  const gl = useThree((s) => s.gl);
  useEffect(() => {
    gl.shadowMap.autoUpdate = false;
    const timers = [300, 1500, 4000].map((t) => setTimeout(() => { gl.shadowMap.needsUpdate = true; }, t));
    return () => { timers.forEach(clearTimeout); gl.shadowMap.autoUpdate = true; };
  }, [gl]);
  return null;
}

/**
 * An invisible roof: it renders nothing but blocks the sun, so sunlight only reaches the
 * floor through the windows (and their blinds) — the warm striped light of a real office.
 */
function ShadowRoof() {
  // one plane per block of the building (main block and east wing), merged so it stays one draw call
  const geometry = useMemo(() => mergeGeometries(FOOTPRINT.map((b) => new THREE.PlaneGeometry(b.maxX - b.minX + 0.6, b.maxZ - b.minZ + 0.6)
    .rotateX(-Math.PI / 2).translate((b.minX + b.maxX) / 2, 3.02, (b.minZ + b.maxZ) / 2)))!, []);
  return (
    <mesh geometry={geometry} castShadow>
      <meshBasicMaterial colorWrite={false} depthWrite={false} side={THREE.DoubleSide} />
    </mesh>
  );
}

export function OfficeScene() {
  const select = useOffice((s) => s.select);
  const mode = useOffice((s) => s.mode);
  const inside = useOffice((s) => insideLight(s.mode, s.shot));
  const dia = useOmen((o) => o.dia); // OMEN: de día / de noche
  const cielo = dia ? '#e4e9ee' : '#0b1222';
  return (
    <Canvas
      shadows={LITE ? false : { type: THREE.PCFSoftShadowMap }}
      dpr={RENDER ? RENDER.dpr : LITE ? 1 : [1, 1.5]}
      frameloop={RENDER ? 'never' : 'always'}
      style={RENDER ? { position: 'fixed', left: 0, top: 0, width: RENDER.w, height: RENDER.h } : undefined}
      camera={{ position: PRESETS.overview.pos.toArray(), fov: 45, near: 0.1, far: 330 }}
      gl={{ antialias: LITE, toneMapping: LITE ? THREE.ACESFilmicToneMapping : THREE.NoToneMapping, stencil: false, preserveDrawingBuffer: !!RENDER }}
      onCreated={(state) => { if (import.meta.env.DEV) (window as unknown as { __r3f: unknown }).__r3f = state; }}
      onPointerMissed={() => { if (mode === 'overview') select(null); }}
      onContextMenu={(e) => e.preventDefault()}
    >
      {/* evening: dark outside, the office lit warm from inside */}
      <color attach="background" args={[cielo]} />
      <fog key={cielo} attach="fog" args={[cielo, dia ? 150 : 120, dia ? 340 : 310]} />

      <hemisphereLight args={dia ? ['#e4eef8', '#8d8273'] : ['#4a5f8f', '#2a1d14']} intensity={inside ? INSIDE.hemisphere : dia ? 1.15 : 0.6} />
      <ambientLight intensity={inside ? INSIDE.ambient : dia ? 0.35 : 0.1} color={dia ? '#ffffff' : '#ffe2c2'} />
      {/* moonlight */}
      <directionalLight
        position={[22, 30, 18]}
        intensity={dia ? 2.4 : 0.75}
        color={dia ? '#fff1d9' : '#a9bcff'}
        castShadow={!LITE}
        shadow-mapSize={LITE ? [512, 512] : [4096, 4096]}
        shadow-camera-left={-34}
        shadow-camera-right={34}
        shadow-camera-top={30}
        shadow-camera-bottom={-30}
        shadow-camera-near={1}
        shadow-camera-far={110}
        shadow-bias={-0.0006}
        shadow-normalBias={0.07}
        shadow-radius={4}
      />
      {!LITE && <ShadowRoof />}
      {/* inside, the lamps reach the corners too (see inside.ts) */}
      {ROOM_LIGHTS.map(([x, z, i, d], k) => (
        <pointLight key={k} position={[x, 2.7, z]} intensity={inside ? insideIntensity(i, 2.7) : i} distance={inside ? d * INSIDE.reach : d} decay={inside ? INSIDE.decay : 2} color="#ffcf98" />
      ))}

      <Environment resolution={LITE ? 64 : 256} frames={1}>
        <Lightformer form="rect" intensity={0.7} color="#ffd9b0" position={[0, 6, 0]} rotation-x={Math.PI / 2} scale={[20, 10, 1]} />
        <Lightformer form="rect" intensity={0.4} color="#ffb47a" position={[-12, 3, 0]} rotation-y={Math.PI / 2} scale={[10, 4, 1]} />
        <Lightformer form="rect" intensity={0.3} color="#7f95d6" position={[12, 3, 0]} rotation-y={-Math.PI / 2} scale={[10, 4, 1]} />
      </Environment>

      <Office />
      <Suspense fallback={null}>
        <Agents />
        {!LITE && <Npcs />}
        <Player />
      </Suspense>
      <CameraDirector />
      <Auditoria />
      {RENDER && <RenderController />}
      {PERF_SHOT && <PerfProbe />}

      {!LITE && <StaticShadows />}
      {!LITE && !CALIDAD_ELEGIDA && !RENDER && <MedidorFps />}
      {!LITE && <EffectComposer multisampling={2}>
        {/* at eye level a 1.1 m occlusion radius turns every corner brown, so inside it is tighter and lighter */}
        <N8AO aoRadius={inside ? INSIDE.ao.radius : 1.1} intensity={inside ? INSIDE.ao.intensity : 2.6} distanceFalloff={1.2} color="#3a2414" halfRes quality="medium" />
        <Bloom intensity={0.35} luminanceThreshold={0.82} luminanceSmoothing={0.2} mipmapBlur />
        <HueSaturation saturation={0.08} />
        <BrightnessContrast brightness={0.02} contrast={0.08} />
        <ToneMapping mode={ToneMappingMode.ACES_FILMIC} />
        <Vignette offset={0.28} darkness={0.5} />
      </EffectComposer>}
    </Canvas>
  );
}

/** OMEN: mide los cuadros por segundo entre los 5 y los 12 s; si promedia menos de 30, pasa sola a calidad liviana. */
function MedidorFps() {
  const t = useRef({ t0: 0, cuadros: 0, listo: false });
  useFrame((st) => {
    const m = t.current;
    if (m.listo || document.hidden) return;
    const ahora = st.clock.elapsedTime;
    if (ahora < 5) return;
    if (!m.t0) m.t0 = ahora;
    m.cuadros++;
    if (ahora - m.t0 >= 7) {
      m.listo = true;
      if (m.cuadros / (ahora - m.t0) < 30) pasarALivianaSola();
    }
  });
  return null;
}
