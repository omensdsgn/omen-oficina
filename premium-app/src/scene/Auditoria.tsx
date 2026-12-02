// OMEN (solo para revisar, con ?debugcam): busca piezas con caras en el mismo plano que se pisan (parpadean).
import { useEffect } from 'react';
import { useThree } from '@react-three/fiber';
import * as THREE from 'three';

export function Auditoria() {
  const { scene } = useThree();
  useEffect(() => {
    if (!new URLSearchParams(location.search).has('debugcam')) return;
    (window as unknown as { __auditar: () => unknown[] }).__auditar = () => {
      scene.updateMatrixWorld(true);
      const props: { n: string; b: THREE.Box3 }[] = [];
      scene.traverse((o) => {
        if (!o.userData.prop || !o.visible) return;
        let vis = true; for (let p: THREE.Object3D | null = o; p; p = p.parent) if (!p.visible) vis = false;
        if (!vis) return;
        const b = new THREE.Box3().setFromObject(o);
        if (!b.isEmpty()) props.push({ n: o.name, b });
      });
      const eps = 0.006, out: unknown[] = [];
      const ov = (a0: number, a1: number, b0: number, b1: number) => Math.min(a1, b1) - Math.max(a0, b0);
      const ax = ['x', 'y', 'z'] as const;
      for (let i = 0; i < props.length; i++) for (let j = i + 1; j < props.length; j++) {
        const A = props[i].b, B = props[j].b;
        if (!A.intersectsBox(B)) continue;
        for (let k = 0; k < 3; k++) {
          const a = ax[k], o1 = ax[(k + 1) % 3], o2 = ax[(k + 2) % 3];
          const sMax = Math.abs(A.max[a] - B.max[a]) < eps, sMin = Math.abs(A.min[a] - B.min[a]) < eps;
          if (!sMax && !sMin) continue;
          const w1 = ov(A.min[o1], A.max[o1], B.min[o1], B.max[o1]), w2 = ov(A.min[o2], A.max[o2], B.min[o2], B.max[o2]);
          if (w1 < 0.12 || w2 < 0.12) continue;
          if (a === 'y' && sMin && !sMax) continue; // dos cosas apoyadas en el mismo piso: normal
          out.push({ a: props[i].n, b: props[j].n, eje: a, lado: sMax ? 'max' : 'min', plano: +(sMax ? A.max[a] : A.min[a]).toFixed(3), area: +(w1 * w2).toFixed(2), en: [+((Math.max(A.min.x, B.min.x) + Math.min(A.max.x, B.max.x)) / 2).toFixed(2), +((Math.max(A.min.z, B.min.z) + Math.min(A.max.z, B.max.z)) / 2).toFixed(2)] });
        }
      }
      return out;
    };
  }, [scene]);
  return null;
}
