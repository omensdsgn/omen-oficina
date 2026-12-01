// OMEN: la oficina en un piso alto de una torre, de noche, rodeada de ciudad.
// Reemplaza el césped, el bosque y el patio de servicio (caños, ductos, garrafas) del plugin original.
// Todo es geometría simple fusionada (pocas llamadas de dibujo) y una textura de ventanas pintada en un canvas.
import { useMemo } from 'react';
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { LITE } from '../core/lite';
import { useOmen } from '../core/omen';

/** Losa del piso: un poco más grande que el edificio, para la terraza y el balcón. */
export const SLAB = { minX: -28, maxX: 33, minZ: -19, maxZ: 20.5 };
const BASE_Y = -90; // la calle, unos 25 pisos más abajo
const RAIL_H = 1.1;

const rnd = (i: number) => { const v = Math.sin(i * 127.1 + 311.7) * 43758.5453; return v - Math.floor(v); };

/** Fachada nocturna: grilla de ventanas, algunas encendidas (cálidas o frías), la mayoría apagadas. */
function windowTexture(seed: number, dia = false) {
  const W = LITE ? 256 : 512, cols = 16, rows = 32;
  const c = document.createElement('canvas');
  c.width = W; c.height = W;
  const g = c.getContext('2d')!;
  g.fillStyle = dia ? '#9aa5b1' : '#0c1018';
  g.fillRect(0, 0, W, W);
  const cw = W / cols, ch = W / rows;
  for (let y = 0; y < rows; y++) for (let x = 0; x < cols; x++) {
    const r = rnd(seed + x * 31 + y * 977);
    g.fillStyle = dia ? (r > 0.7 ? '#c9d8e6' : r > 0.35 ? '#5f7488' : '#4a5d70') : r > 0.86 ? (r > 0.96 ? '#a9c4ff' : '#ffd49a') : r > 0.5 ? '#1b2333' : '#141a26';
    g.fillRect(x * cw + cw * 0.18, y * ch + ch * 0.2, cw * 0.64, ch * 0.62);
  }
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

/** Caja con las ventanas a escala real (una ventana cada 1,5 m de ancho y 1,75 m de alto: se lee mejor de lejos). */
function towerBox(w: number, h: number, d: number, x: number, y0: number, z: number, luz = 1) {
  const g = new THREE.BoxGeometry(w, h, d);
  const n = g.attributes.position.count;
  g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(n * 3).fill(luz), 3));
  const uv = g.attributes.uv as THREE.BufferAttribute;
  // caras: +x, -x, +y, -y, +z, -z (4 vértices cada una)
  const size: [number, number][] = [[d, h], [d, h], [0, 0], [0, 0], [w, h], [w, h]];
  const off = rnd(x * 13 + z * 7);
  for (let f = 0; f < 6; f++) for (let k = 0; k < 4; k++) {
    const i = f * 4 + k;
    const [sw, sh] = size[f];
    uv.setXY(i, sw === 0 ? 0.01 : uv.getX(i) * sw / 24 + off, sh === 0 ? 0.01 : uv.getY(i) * sh / 56 + off * 3);
  }
  return g.translate(x, y0 + h / 2, z);
}

/** La ciudad alrededor: torres de distintas alturas; las cercanas, más bajas que la oficina. */
function cityGeometry() {
  const boxes: THREE.BufferGeometry[] = [];
  let i = 0;
  const cx = 2.5, cz = 0;
  for (let x = -150; x <= 155; x += 17) {
    for (let z = -140; z <= 140; z += 17) {
      i++;
      const jx = x + (rnd(i) - 0.5) * 6, jz = z + (rnd(i + 50) - 0.5) * 6;
      const dist = Math.hypot(jx - cx, jz - cz);
      if (dist < 52) continue; // aire alrededor de la torre
      if (rnd(i + 3) < 0.18) continue; // alguna plaza
      const w = 8 + rnd(i + 5) * 8, d = 8 + rnd(i + 9) * 8;
      const near = dist < 85;
      const h = near ? 45 + rnd(i + 11) * 40 : 55 + rnd(i + 11) * 95; // de -90 a entre -45 y +60
      // cuanto más lejos, más se funde con la noche: solo la torre de la oficina queda nítida
      const luz = Math.max(0.04, Math.min(0.62, 1.0 - (dist - 50) / 60));
      boxes.push(towerBox(w, h, d, jx, BASE_Y, jz, luz * luz));
    }
  }
  return mergeGeometries(boxes)!;
}

export function City() {
  const dia = useOmen((o) => o.dia);
  const { geo, mat, tower } = useMemo(() => {
    const tex = windowTexture(1, dia);
    // sin luces: la textura ya trae las ventanas encendidas; el color por vértice apaga las torres lejanas
    // de día no se apagan por distancia: la bruma clara las funde con el cielo
    const mat = new THREE.MeshBasicMaterial({ map: tex, vertexColors: !dia });
    // los pisos de abajo de nuestra propia torre
    const tower = towerBox(SLAB.maxX - SLAB.minX - 2, -BASE_Y - 0.6, SLAB.maxZ - SLAB.minZ - 2, (SLAB.minX + SLAB.maxX) / 2, BASE_Y, (SLAB.minZ + SLAB.maxZ) / 2, 0.55);
    return { geo: cityGeometry(), mat, tower };
  }, [dia]);
  return (
    <group>
      <mesh geometry={geo} material={mat} />
      <mesh geometry={tower} material={mat} />
      {/* la calle, abajo */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, BASE_Y, 0]}>
        <planeGeometry args={[420, 420]} />
        <meshStandardMaterial color={dia ? '#8c949c' : '#0a0e16'} roughness={1} />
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
