// OMEN: la ciudad como una maqueta blanca de arquitectura. Nuestro edificio es el único de vidrio oscuro;
// alrededor, bloques bajos y lisos, parques con árboles, calles con autos que pasan y algo de gente en la vereda.
// Todo va fusionado o instanciado (pocas llamadas de dibujo) y la luz del día o de la noche hace el resto.
import { useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { LITE } from '../core/lite';
import { useOmen } from '../core/omen';

/** Losa del piso: un poco más grande que el edificio, para la terraza y el balcón. */
export const SLAB = { minX: -28, maxX: 33, minZ: -19, maxZ: 20.5 };
const PISO = 3.6;
const BASE_Y = -PISO * 4; // la oficina está en el quinto piso
const RAIL_H = 1.1;
const EXT = 230; // hasta dónde llega la ciudad
const CALLE = 12; // ancho de calle

const rnd = (i: number) => { const v = Math.sin(i * 127.1 + 311.7) * 43758.5453; return v - Math.floor(v); };

/** Nuestra manzana (el edificio y su plaza) y las calles que la rodean; después, la grilla sigue cada 56 m. */
const MZ = { minX: -42, maxX: 52, minZ: -37, maxZ: 37 };
const PASO = 56;
const callesX: number[] = []; // calles que corren en z (x fija)
const callesZ: number[] = []; // calles que corren en x (z fija)
for (let k = 0; k < 5; k++) {
  callesX.push(MZ.minX - CALLE / 2 - k * PASO, MZ.maxX + CALLE / 2 + k * PASO);
  callesZ.push(MZ.minZ - CALLE / 2 - k * PASO, MZ.maxZ + CALLE / 2 + k * PASO);
}
callesX.sort((a, b) => a - b); callesZ.sort((a, b) => a - b);

/** Manzanas entre calles (sin la nuestra). */
function manzanas() {
  const out: { x0: number; x1: number; z0: number; z1: number; i: number }[] = [];
  const bx = [-EXT, ...callesX, EXT], bz = [-EXT, ...callesZ, EXT];
  let i = 0;
  for (let a = 0; a < bx.length - 1; a++) for (let b = 0; b < bz.length - 1; b++) {
    const x0 = bx[a] + (a === 0 ? 0 : CALLE / 2), x1 = bx[a + 1] - (a + 1 === bx.length - 1 ? 0 : CALLE / 2);
    const z0 = bz[b] + (b === 0 ? 0 : CALLE / 2), z1 = bz[b + 1] - (b + 1 === bz.length - 1 ? 0 : CALLE / 2);
    i++;
    if (x1 - x0 < 8 || z1 - z0 < 8) continue;
    if (x0 >= MZ.minX - 1 && x1 <= MZ.maxX + 1 && z0 >= MZ.minZ - 1 && z1 <= MZ.maxZ + 1) continue; // la nuestra
    out.push({ x0, x1, z0, z1, i });
  }
  return out;
}

/** Fachada de nuestra torre: vidrio grafito con montantes; de noche, algunas oficinas encendidas. */
function fachada() {
  const W = LITE ? 256 : 512, cols = 12, rows = 4;
  const mk = (noche: boolean) => {
    const c = document.createElement('canvas'); c.width = W; c.height = W;
    const g = c.getContext('2d')!;
    g.fillStyle = noche ? '#000000' : '#2a2c2e'; g.fillRect(0, 0, W, W);
    const cw = W / cols, ch = W / rows;
    for (let y = 0; y < rows; y++) for (let x = 0; x < cols; x++) {
      const r = rnd(x * 31 + y * 977 + 5);
      g.fillStyle = noche ? (r > 0.74 ? '#f2cf96' : r > 0.58 ? '#4a3d2c' : '#000000') : (r > 0.5 ? '#4a5560' : '#3d4750');
      g.fillRect(x * cw + 3, y * ch + ch * 0.12, cw - 6, ch * 0.8);
    }
    const t = new THREE.CanvasTexture(c);
    t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
    return t;
  };
  return { map: mk(false), luces: mk(true) };
}

/** Caja con UV en metros (para que la fachada repita a escala real). */
function cajaUV(w: number, h: number, d: number, x: number, y0: number, z: number, mx = 1 / 30, my = 1 / (PISO * 4)) {
  const g = new THREE.BoxGeometry(w, h, d);
  const uv = g.attributes.uv as THREE.BufferAttribute;
  const size: [number, number][] = [[d, h], [d, h], [0, 0], [0, 0], [w, h], [w, h]];
  for (let f = 0; f < 6; f++) for (let k = 0; k < 4; k++) {
    const i = f * 4 + k, [sw, sh] = size[f];
    uv.setXY(i, sw === 0 ? 0.001 : uv.getX(i) * sw * mx, sh === 0 ? 0.001 : uv.getY(i) * sh * my);
  }
  return g.translate(x, y0 + h / 2, z);
}

/** Bloques blancos: bajos cerca (para que el nuestro mande), más variados lejos; algunas manzanas son parque. */
function ciudad() {
  const edif: THREE.BufferGeometry[] = [], parques: THREE.BufferGeometry[] = [];
  const arboles: [number, number, number][] = [];
  for (const m of manzanas()) {
    const cx = (m.x0 + m.x1) / 2, cz = (m.z0 + m.z1) / 2;
    const dist = Math.hypot(cx - 5, cz);
    const w = m.x1 - m.x0, d = m.z1 - m.z0;
    // parques: más seguido cerca, para que la vista respire
    if (rnd(m.i * 3.1) < (dist < 110 ? 0.42 : 0.22)) {
      parques.push(new THREE.BoxGeometry(w - 4, 0.25, d - 4).translate(cx, BASE_Y + 0.125, cz));
      const n = LITE ? 6 : Math.round((w * d) / 120);
      for (let t = 0; t < n; t++) {
        const tx = m.x0 + 4 + rnd(m.i * 7 + t) * (w - 8), tz = m.z0 + 4 + rnd(m.i * 11 + t * 3) * (d - 8);
        if (Math.abs(tx - cx) < 3 || Math.abs(tz - cz) < 3) continue; // senderos en cruz
        arboles.push([tx, tz, 0.8 + rnd(m.i + t * 5) * 0.6]);
      }
      continue;
    }
    // edificios: una o dos barras por manzana, o una manzana con patio
    const alto = (k: number) => {
      const base = dist < 90 ? 6 + rnd(k) * 9 : dist < 160 ? 8 + rnd(k) * 18 : 10 + rnd(k) * 30;
      const torre = dist > 100 && rnd(k + 9) > 0.86;
      return Math.round((torre ? 40 + rnd(k + 2) * 25 : base) / PISO) * PISO;
    };
    const r = 3; // retiro de la vereda
    const tipo = rnd(m.i * 5.7);
    if (tipo < 0.4 && w > 30 && d > 30) {
      // manzana con patio: cuatro barras
      const e = 11, h = alto(m.i);
      edif.push(cajaUV(w - 2 * r, h, e, cx, BASE_Y, m.z0 + r + e / 2));
      edif.push(cajaUV(w - 2 * r, h, e, cx, BASE_Y, m.z1 - r - e / 2));
      edif.push(cajaUV(e, h, d - 2 * r - 2 * e, m.x0 + r + e / 2, BASE_Y, cz));
      edif.push(cajaUV(e, h, d - 2 * r - 2 * e, m.x1 - r - e / 2, BASE_Y, cz));
      for (let t = 0; t < 3; t++) arboles.push([cx + (rnd(m.i + t) - 0.5) * (w - 30), cz + (rnd(m.i + t * 2) - 0.5) * (d - 30), 0.7]);
    } else {
      const partes = 1 + Math.floor(rnd(m.i * 9.3) * 3);
      for (let p = 0; p < partes; p++) {
        const k = m.i * 13 + p;
        const bw = Math.min(w - 2 * r, 14 + rnd(k) * 20), bd = Math.min(d - 2 * r, 14 + rnd(k + 1) * 20);
        const bx = m.x0 + r + bw / 2 + rnd(k + 2) * Math.max(0, w - 2 * r - bw);
        const bz = m.z0 + r + bd / 2 + rnd(k + 3) * Math.max(0, d - 2 * r - bd);
        const h = alto(k);
        edif.push(cajaUV(bw, h, bd, bx, BASE_Y, bz));
        // un volumen chico en la terraza (máquinas, escalera)
        if (rnd(k + 4) > 0.4) edif.push(cajaUV(bw * 0.3, 2.4, bd * 0.3, bx + (rnd(k + 5) - 0.5) * bw * 0.4, BASE_Y + h, bz + (rnd(k + 6) - 0.5) * bd * 0.4));
      }
    }
    // árboles de vereda
    if (!LITE) for (let t = 0; t < 4; t++) arboles.push([m.x0 + 1.2 + rnd(m.i + t * 17) * (w - 2.4), t % 2 ? m.z0 + 1.2 : m.z1 - 1.2, 0.55]);
  }
  // nuestra manzana: plaza con árboles alrededor de la torre
  for (let t = 0; t < (LITE ? 10 : 26); t++) {
    const lado = t % 4, u = rnd(t * 3.3);
    const tx = lado < 2 ? MZ.minX + 3 + u * (MZ.maxX - MZ.minX - 6) : lado === 2 ? MZ.minX + 4 : MZ.maxX - 4;
    const tz = lado === 0 ? MZ.minZ + 4 : lado === 1 ? MZ.maxZ - 4 : MZ.minZ + 3 + u * (MZ.maxZ - MZ.minZ - 6);
    arboles.push([tx, tz, 0.55 + rnd(t) * 0.3]);
  }
  return { edif: mergeGeometries(edif)!, parques: mergeGeometries(parques)!, arboles };
}

/** Calles con líneas punteadas. */
function calles() {
  const asfalto: THREE.BufferGeometry[] = [], lineas: THREE.BufferGeometry[] = [];
  for (const x of callesX) {
    asfalto.push(new THREE.BoxGeometry(CALLE, 0.06, EXT * 2).translate(x, BASE_Y + 0.03, 0));
    for (let z = -EXT; z < EXT; z += 7) lineas.push(new THREE.BoxGeometry(0.18, 0.02, 3).translate(x, BASE_Y + 0.07, z));
  }
  for (const z of callesZ) {
    asfalto.push(new THREE.BoxGeometry(EXT * 2, 0.061, CALLE).translate(0, BASE_Y + 0.031, z));
    for (let x = -EXT; x < EXT; x += 7) lineas.push(new THREE.BoxGeometry(3, 0.02, 0.18).translate(x, BASE_Y + 0.075, z));
  }
  return { asfalto: mergeGeometries(asfalto)!, lineas: mergeGeometries(lineas)! };
}

/** Árboles: tronco y copa en dos instancias. */
function Arboles({ lista }: { lista: [number, number, number][] }) {
  const { tronco, copa } = useMemo(() => {
    const o = new THREE.Object3D();
    const tronco = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.18, 0.25, 2.4, 6).translate(0, 1.2, 0), new THREE.MeshLambertMaterial({ color: '#8a7f72' }), lista.length);
    const copa = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(2.1, 0).translate(0, 3.6, 0), new THREE.MeshLambertMaterial({ color: '#a9c58a', flatShading: true }), lista.length);
    lista.forEach(([x, z, s], i) => {
      o.position.set(x, BASE_Y, z); o.scale.setScalar(s); o.rotation.y = rnd(i) * 6; o.updateMatrix();
      tronco.setMatrixAt(i, o.matrix); copa.setMatrixAt(i, o.matrix);
    });
    return { tronco, copa };
  }, [lista]);
  return <><primitive object={tronco} /><primitive object={copa} /></>;
}

/** Autos: van y vienen por los dos carriles de cada calle. De noche, luces delanteras y traseras. */
type Auto = { eje: 'x' | 'z'; linea: number; sentido: 1 | -1; pos: number; vel: number };
function Autos({ dia }: { dia: boolean }) {
  const autos = useMemo<Auto[]>(() => {
    const out: Auto[] = [];
    const n = LITE ? 18 : 54;
    for (let i = 0; i < n; i++) {
      const enX = i % 2 === 0;
      const lineas = enX ? callesZ : callesX;
      // más tránsito en las calles cerca de nuestra manzana
      const li = rnd(i * 1.7) < 0.55 ? (lineas.length / 2 - 1 + Math.round(rnd(i * 2.1))) : Math.floor(rnd(i * 3.7) * lineas.length);
      const sentido = rnd(i * 4.1) > 0.5 ? 1 : -1;
      out.push({ eje: enX ? 'x' : 'z', linea: lineas[li] + sentido * 2.6, sentido, pos: (rnd(i * 5.3) - 0.5) * 2 * EXT, vel: 9 + rnd(i * 6.1) * 6 });
    }
    return out;
  }, []);
  const { cuerpo, luces } = useMemo(() => {
    const geo = mergeGeometries([
      new THREE.BoxGeometry(4.2, 0.8, 1.8).translate(0, 0.6, 0),
      new THREE.BoxGeometry(2.2, 0.6, 1.6).translate(-0.2, 1.3, 0),
    ])!;
    const cuerpo = new THREE.InstancedMesh(geo, new THREE.MeshLambertMaterial(), autos.length);
    const colores = ['#f4f4f2', '#f4f4f2', '#d9d9d6', '#2b2d30', '#9aa3ab', '#f4f4f2', '#b84a3e', '#3e5a7a'];
    autos.forEach((_, i) => cuerpo.setColorAt(i, new THREE.Color(colores[Math.floor(rnd(i * 9.9) * colores.length)])));
    const lg = mergeGeometries([
      new THREE.BoxGeometry(0.1, 0.18, 0.35).translate(2.12, 0.65, 0.6), new THREE.BoxGeometry(0.1, 0.18, 0.35).translate(2.12, 0.65, -0.6),
    ])!;
    const luces = new THREE.InstancedMesh(lg, new THREE.MeshBasicMaterial({ color: '#fff1c8', toneMapped: false }), autos.length);
    return { cuerpo, luces };
  }, [autos]);
  const o = useRef(new THREE.Object3D()).current;
  useFrame((_, dt) => {
    const paso = Math.min(dt, 0.1);
    autos.forEach((a, i) => {
      a.pos += a.sentido * a.vel * paso;
      if (a.pos > EXT) a.pos = -EXT; else if (a.pos < -EXT) a.pos = EXT;
      if (a.eje === 'x') { o.position.set(a.pos, BASE_Y + 0.06, a.linea); o.rotation.set(0, a.sentido > 0 ? 0 : Math.PI, 0); }
      else { o.position.set(a.linea, BASE_Y + 0.06, a.pos); o.rotation.set(0, a.sentido > 0 ? -Math.PI / 2 : Math.PI / 2, 0); }
      o.updateMatrix();
      cuerpo.setMatrixAt(i, o.matrix); luces.setMatrixAt(i, o.matrix);
    });
    cuerpo.instanceMatrix.needsUpdate = true; luces.instanceMatrix.needsUpdate = true;
  });
  return <><primitive object={cuerpo} /><primitive object={luces} visible={!dia} /></>;
}

/** Gente caminando por la vereda de nuestra manzana (solo en compu). */
function Gente() {
  const n = 26;
  const datos = useMemo(() => Array.from({ length: n }, (_, i) => ({ u: rnd(i * 2.3), vel: 0.004 + rnd(i * 3.9) * 0.004, sentido: rnd(i) > 0.5 ? 1 : -1, borde: 1.5 + rnd(i * 7) * 1.5 })), []);
  const malla = useMemo(() => {
    const m = new THREE.InstancedMesh(new THREE.CapsuleGeometry(0.28, 1.1, 2, 6).translate(0, 0.83, 0), new THREE.MeshLambertMaterial(), n);
    const c = ['#3a3d42', '#f2f2ef', '#6d7f8f', '#b9a58a', '#2b2d30', '#A3D801'];
    datos.forEach((_, i) => m.setColorAt(i, new THREE.Color(c[i === 3 ? 5 : Math.floor(rnd(i * 5.5) * 5)])));
    return m;
  }, [datos]);
  const o = useRef(new THREE.Object3D()).current;
  // recorren el perímetro de la manzana, por la vereda
  const W = MZ.maxX - MZ.minX, D = MZ.maxZ - MZ.minZ, P = 2 * (W + D);
  useFrame((_, dt) => {
    datos.forEach((g, i) => {
      g.u = (g.u + g.sentido * g.vel * Math.min(dt, 0.1) * 60 / P * 10 + 1) % 1;
      let s = g.u * P, x: number, z: number;
      if (s < W) { x = MZ.minX + s; z = MZ.minZ + g.borde; }
      else if ((s -= W) < D) { x = MZ.maxX - g.borde; z = MZ.minZ + s; }
      else if ((s -= D) < W) { x = MZ.maxX - s; z = MZ.maxZ - g.borde; }
      else { s -= W; x = MZ.minX + g.borde; z = MZ.maxZ - s; }
      o.position.set(x, BASE_Y, z); o.updateMatrix(); malla.setMatrixAt(i, o.matrix);
    });
    malla.instanceMatrix.needsUpdate = true;
  });
  return <primitive object={malla} />;
}

export function City() {
  const dia = useOmen((o) => o.dia);
  const { edif, parques, arboles } = useMemo(ciudad, []);
  const { asfalto, lineas } = useMemo(calles, []);
  const { torre, fach } = useMemo(() => {
    const fach = fachada();
    const torre = cajaUV(54, -BASE_Y - 0.6, 34, 3.5, BASE_Y, 0, 1 / 30, 1 / (PISO * 4));
    return { torre, fach };
  }, []);
  const suelo = dia ? '#dcdad4' : '#1a1d22';
  return (
    <group>
      {/* el suelo de la ciudad (veredas y manzanas) */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, BASE_Y, 0]}>
        <planeGeometry args={[EXT * 2.4, EXT * 2.4]} />
        <meshLambertMaterial color={suelo} emissive={dia ? '#000000' : '#111418'} />
      </mesh>
      <mesh geometry={asfalto}><meshLambertMaterial color={dia ? '#c6c5c0' : '#14171b'} emissive={dia ? '#000000' : '#0c0e11'} /></mesh>
      <mesh geometry={lineas}><meshBasicMaterial color={dia ? '#ffffff' : '#5a5d62'} /></mesh>
      <mesh geometry={parques}><meshLambertMaterial color={dia ? '#b5cf93' : '#1d2a1e'} emissive={dia ? '#000000' : '#101a11'} /></mesh>
      <mesh geometry={edif}><meshLambertMaterial color={dia ? '#f7f6f3' : '#2a2e35'} emissive={dia ? '#000000' : '#1b1f26'} /></mesh>
      <Arboles lista={arboles} />
      <Autos dia={dia} />
      {!LITE && <Gente />}
      {/* nuestra torre: vidrio grafito, de noche con oficinas encendidas, y una línea lima a la altura de la calle */}
      <mesh geometry={torre}>
        <meshStandardMaterial map={fach.map} emissiveMap={fach.luces} emissive="#ffffff" emissiveIntensity={dia ? 0 : 0.32} roughness={0.35} metalness={0.3} />
      </mesh>
      <mesh position={[3.5, BASE_Y + PISO, 0]}>
        <boxGeometry args={[54.8, 0.3, 34.8]} />
        <meshBasicMaterial color="#A3D801" toneMapped={false} />
      </mesh>
      {/* la plaza de nuestra manzana */}
      <mesh position={[(MZ.minX + MZ.maxX) / 2, BASE_Y + 0.06, 0]}>
        <boxGeometry args={[MZ.maxX - MZ.minX, 0.12, MZ.maxZ - MZ.minZ]} />
        <meshLambertMaterial color={dia ? '#e8e6e1' : '#23262b'} emissive={dia ? '#000000' : '#16191d'} />
      </mesh>
    </group>
  );
}

/** Losa de hormigón con borde y una baranda de vidrio alrededor. */
export function Slab() {
  const { slab, glass, rail, posts } = useMemo(() => {
    const w = SLAB.maxX - SLAB.minX, d = SLAB.maxZ - SLAB.minZ;
    const cx = (SLAB.minX + SLAB.maxX) / 2, cz = (SLAB.minZ + SLAB.maxZ) / 2;
    const slab = new THREE.BoxGeometry(w, 0.6, d).translate(cx, -0.33, cz);
    const sides: [number, number, number, number][] = [ // x, z, largo, girado
      [cx, SLAB.minZ + 0.05, w, 0], [cx, SLAB.maxZ - 0.05, w, 0], [SLAB.minX + 0.05, cz, d, 1], [SLAB.maxX - 0.05, cz, d, 1],
    ];
    const g: THREE.BufferGeometry[] = [], r: THREE.BufferGeometry[] = [], p: THREE.BufferGeometry[] = [];
    for (const [x, z, len, rot] of sides) {
      const glassPane = new THREE.BoxGeometry(len, RAIL_H - 0.08, 0.03);
      const handrail = new THREE.BoxGeometry(len, 0.06, 0.08);
      if (rot) { glassPane.rotateY(Math.PI / 2); handrail.rotateY(Math.PI / 2); }
      g.push(glassPane.translate(x, (RAIL_H - 0.08) / 2, z));
      r.push(handrail.translate(x, RAIL_H, z));
      for (let s = -len / 2; s <= len / 2 + 0.01; s += 2.5) {
        const post = new THREE.BoxGeometry(0.06, RAIL_H, 0.06);
        p.push(post.translate(rot ? x : x + s, RAIL_H / 2, rot ? z + s : z));
      }
    }
    return { slab, glass: mergeGeometries(g)!, rail: mergeGeometries(r)!, posts: mergeGeometries(p)! };
  }, []);
  return (
    <group>
      <mesh geometry={slab} receiveShadow>
        <meshStandardMaterial color="#6f6d68" roughness={0.92} />
      </mesh>
      <mesh geometry={glass}>
        <meshStandardMaterial color="#a8c8d8" transparent opacity={0.18} roughness={0.05} metalness={0.1} depthWrite={false} />
      </mesh>
      <mesh geometry={rail}>
        <meshStandardMaterial color="#26282b" roughness={0.4} metalness={0.7} />
      </mesh>
      <mesh geometry={posts}>
        <meshStandardMaterial color="#26282b" roughness={0.4} metalness={0.7} />
      </mesh>
    </group>
  );
}
