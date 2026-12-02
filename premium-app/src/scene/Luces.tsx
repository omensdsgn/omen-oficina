// OMEN: luces de las terrazas. Guirnaldas de lamparitas cálidas (de la pared a postes junto a la baranda)
// y una tira LED lima que recorre todo el borde de la losa. Todo en pocas mallas (instancias y líneas fusionadas).
import { useMemo } from 'react';
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { SLAB } from './City';

const ALTO = 2.75;
type P3 = [number, number, number];
/** una guirnalda: desde (pared o poste) hasta un poste */
type Tramo = { a: P3; b: P3; posteA?: boolean };

const T: Tramo[] = [
  // oeste: de la pared de la cocina a la baranda, sobre la barra y la mesa larga
  ...[-1, 1.5, 4, 6.5, 9].map((z): Tramo => ({ a: [-20.12, ALTO, z], b: [-27.55, ALTO, z] })),
  // este: de la pared del salón a la baranda, sobre los juegos
  ...[1, 6, 11].map((z): Tramo => ({ a: [20.12, ALTO, z], b: [32.55, ALTO, z] })),
  { a: [20.6, ALTO, 16.6], b: [32.55, ALTO, 16.6], posteA: true },
  // frente: sobre la mesa larga y los dos livings
  ...[-7.4, -4.6, 4.6, 7.4, 11.6, 14, 16.4].map((x): Tramo => ({ a: [x, ALTO, 15.14], b: [x, ALTO, 20.1] })),
];
/** dónde van los postes (para no poner macetas encima) */
export const POSTES: [number, number][] = [
  ...T.map((t) => [t.b[0], t.b[2]] as [number, number]),
  ...T.filter((t) => t.posteA).map((t) => [t.a[0], t.a[2]] as [number, number]),
];

const PASO = 0.55;
function puntos(t: Tramo) {
  const a = new THREE.Vector3(...t.a), b = new THREE.Vector3(...t.b);
  const largo = a.distanceTo(b);
  const caida = Math.min(0.7, largo * 0.04);
  const n = Math.max(2, Math.round(largo / PASO));
  return Array.from({ length: n + 1 }, (_, i) => {
    const u = i / n;
    const p = a.clone().lerp(b, u);
    p.y -= 4 * caida * u * (1 - u); // parábola: cuelga en el medio
    return p;
  });
}

export function Luces() {
  const { cables, lamparas, postes, led } = useMemo(() => {
    const lineas: number[] = [];
    const lamparas: THREE.Vector3[] = [];
    for (const t of T) {
      const ps = puntos(t);
      for (let i = 0; i < ps.length - 1; i++) lineas.push(...ps[i].toArray(), ...ps[i + 1].toArray());
      lamparas.push(...ps.slice(1, -1).map((p) => p.clone().add(new THREE.Vector3(0, -0.07, 0))));
    }
    const cables = new THREE.BufferGeometry();
    cables.setAttribute('position', new THREE.Float32BufferAttribute(lineas, 3));

    const pg: THREE.BufferGeometry[] = [];
    for (const [x, z] of POSTES) {
      pg.push(new THREE.CylinderGeometry(0.035, 0.045, ALTO + 0.1, 8).translate(x, (ALTO + 0.1) / 2, z));
      pg.push(new THREE.CylinderGeometry(0.14, 0.16, 0.06, 12).translate(x, 0.03, z));
    }
    const postes = mergeGeometries(pg)!;

    // tira LED lima por dentro de la baranda, en el borde de la losa
    const e = 0.16, y = 0.035;
    const w = SLAB.maxX - SLAB.minX - 2 * e, d = SLAB.maxZ - SLAB.minZ - 2 * e;
    const cx = (SLAB.minX + SLAB.maxX) / 2, cz = (SLAB.minZ + SLAB.maxZ) / 2;
    const led = mergeGeometries([
      new THREE.BoxGeometry(w, 0.025, 0.05).translate(cx, y, SLAB.minZ + e),
      new THREE.BoxGeometry(w, 0.025, 0.05).translate(cx, y, SLAB.maxZ - e),
      new THREE.BoxGeometry(0.05, 0.025, d).translate(SLAB.minX + e, y, cz),
      new THREE.BoxGeometry(0.05, 0.025, d).translate(SLAB.maxX - e, y, cz),
      // y bajo el frente de la barra de comida
      new THREE.BoxGeometry(0.03, 0.03, 4.0).translate(-23.67, 0.09, 1.0),
    ])!;
    return { cables, lamparas, postes, led };
  }, []);

  const bulbos = useMemo(() => {
    const geo = new THREE.SphereGeometry(0.055, 8, 6);
    const mat = new THREE.MeshBasicMaterial({ color: '#ffd38a', toneMapped: false });
    const m = new THREE.InstancedMesh(geo, mat, lamparas.length);
    const o = new THREE.Object3D();
    lamparas.forEach((p, i) => { o.position.copy(p); o.updateMatrix(); m.setMatrixAt(i, o.matrix); });
    m.instanceMatrix.needsUpdate = true;
    return m;
  }, [lamparas]);

  return (
    <group>
      <lineSegments geometry={cables}>
        <lineBasicMaterial color="#1c1c1a" />
      </lineSegments>
      <primitive object={bulbos} />
      <mesh geometry={postes} castShadow>
        <meshStandardMaterial color="#26282b" roughness={0.45} metalness={0.6} />
      </mesh>
      <mesh geometry={led}>
        <meshBasicMaterial color="#A3D801" toneMapped={false} />
      </mesh>
    </group>
  );
}
