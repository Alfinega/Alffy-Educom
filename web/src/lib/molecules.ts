/* 3D models for the Learning lab's 3D viewer and AR (C-EDU-083). Pure data: positions in ångströms, centred on 0.
   Bond lengths and angles are textbook approximations, good enough to see shape (bent, linear, tetrahedral, pyramidal). */

export type Atom = { el: string; x: number; y: number; z: number };
export type Bond = { a: number; b: number; order: 1 | 2 | 3 };
export type Model3d = { key: string; name: string; formula: string; subject: "Chemistry" | "Biology"; shape: string; atoms: Atom[]; bonds: Bond[] };

/** CPK colours and display radii (ångströms) by element. */
export const ELEMENTS: Record<string, { colour: string; radius: number; name: string }> = {
  H: { colour: "#ffffff", radius: 0.31, name: "Hydrogen" },
  C: { colour: "#404040", radius: 0.7, name: "Carbon" },
  N: { colour: "#3050f8", radius: 0.65, name: "Nitrogen" },
  O: { colour: "#ff0d0d", radius: 0.6, name: "Oxygen" },
  Na: { colour: "#ab5cf2", radius: 0.9, name: "Sodium" },
  Cl: { colour: "#1ff01f", radius: 0.9, name: "Chlorine" },
};

// Tetrahedral directions (unit vectors).
const TET = [[1, 1, 1], [1, -1, -1], [-1, 1, -1], [-1, -1, 1]].map(([x, y, z]) => [x / Math.sqrt(3), y / Math.sqrt(3), z / Math.sqrt(3)]);

function nacl(n = 2): { atoms: Atom[]; bonds: Bond[] } {
  const atoms: Atom[] = [], idx = new Map<string, number>(), a = 2.82, off = (n * a) / 2;
  for (let i = 0; i <= n; i++) for (let j = 0; j <= n; j++) for (let k = 0; k <= n; k++) {
    idx.set(`${i},${j},${k}`, atoms.length);
    atoms.push({ el: (i + j + k) % 2 ? "Cl" : "Na", x: i * a - off, y: j * a - off, z: k * a - off });
  }
  const bonds: Bond[] = [];
  for (const [key, ia] of idx) {
    const [i, j, k] = key.split(",").map(Number);
    for (const [di, dj, dk] of [[1, 0, 0], [0, 1, 0], [0, 0, 1]]) { const ib = idx.get(`${i + di},${j + dj},${k + dk}`); if (ib != null) bonds.push({ a: ia, b: ib, order: 1 }); }
  }
  return { atoms, bonds };
}

export const MODELS: Model3d[] = [
  { key: "water", name: "Water", formula: "H₂O", subject: "Chemistry", shape: "Bent, about 104.5°",
    atoms: [{ el: "O", x: 0, y: 0.12, z: 0 }, { el: "H", x: 0.76, y: -0.47, z: 0 }, { el: "H", x: -0.76, y: -0.47, z: 0 }],
    bonds: [{ a: 0, b: 1, order: 1 }, { a: 0, b: 2, order: 1 }] },
  { key: "carbon-dioxide", name: "Carbon dioxide", formula: "CO₂", subject: "Chemistry", shape: "Linear, 180°",
    atoms: [{ el: "C", x: 0, y: 0, z: 0 }, { el: "O", x: 1.16, y: 0, z: 0 }, { el: "O", x: -1.16, y: 0, z: 0 }],
    bonds: [{ a: 0, b: 1, order: 2 }, { a: 0, b: 2, order: 2 }] },
  { key: "methane", name: "Methane", formula: "CH₄", subject: "Chemistry", shape: "Tetrahedral, 109.5°",
    atoms: [{ el: "C", x: 0, y: 0, z: 0 }, ...TET.map(([x, y, z]) => ({ el: "H", x: x * 1.09, y: y * 1.09, z: z * 1.09 }))],
    bonds: [1, 2, 3, 4].map((b) => ({ a: 0, b, order: 1 as const })) },
  { key: "ammonia", name: "Ammonia", formula: "NH₃", subject: "Chemistry", shape: "Trigonal pyramid, about 107°",
    atoms: [{ el: "N", x: 0, y: 0.38, z: 0 }, ...[0, 1, 2].map((i) => ({ el: "H", x: 0.94 * Math.cos((i * 2 * Math.PI) / 3), y: 0, z: 0.94 * Math.sin((i * 2 * Math.PI) / 3) }))],
    bonds: [1, 2, 3].map((b) => ({ a: 0, b, order: 1 as const })) },
  { key: "nitrogen", name: "Nitrogen gas", formula: "N₂", subject: "Chemistry", shape: "Linear, triple bond",
    atoms: [{ el: "N", x: -0.55, y: 0, z: 0 }, { el: "N", x: 0.55, y: 0, z: 0 }], bonds: [{ a: 0, b: 1, order: 3 }] },
  { key: "ethanol", name: "Ethanol", formula: "C₂H₅OH", subject: "Chemistry", shape: "Two tetrahedral carbons and an OH group",
    atoms: [
      { el: "C", x: -1.17, y: -0.4, z: 0 }, { el: "C", x: 0.23, y: 0.17, z: 0 }, { el: "O", x: 1.2, y: -0.86, z: 0 }, { el: "H", x: 2.05, y: -0.4, z: 0 },
      { el: "H", x: -1.2, y: -1.49, z: 0 }, { el: "H", x: -1.71, y: -0.04, z: 0.88 }, { el: "H", x: -1.71, y: -0.04, z: -0.88 },
      { el: "H", x: 0.38, y: 0.8, z: 0.88 }, { el: "H", x: 0.38, y: 0.8, z: -0.88 },
    ],
    bonds: [{ a: 0, b: 1, order: 1 }, { a: 1, b: 2, order: 1 }, { a: 2, b: 3, order: 1 }, { a: 0, b: 4, order: 1 }, { a: 0, b: 5, order: 1 }, { a: 0, b: 6, order: 1 }, { a: 1, b: 7, order: 1 }, { a: 1, b: 8, order: 1 }] },
  { key: "sodium-chloride", name: "Sodium chloride lattice", formula: "NaCl", subject: "Chemistry", shape: "Cubic: each ion has 6 neighbours", ...nacl(2) },
];

export const modelOf = (key: string) => MODELS.find((m) => m.key === key);

/** Angle in degrees at atom b between atoms a and c, for checking shapes. */
export function bondAngle(m: Model3d, a: number, b: number, c: number): number {
  const A = m.atoms[a], B = m.atoms[b], C = m.atoms[c];
  const u = [A.x - B.x, A.y - B.y, A.z - B.z], v = [C.x - B.x, C.y - B.y, C.z - B.z];
  const dot = u[0] * v[0] + u[1] * v[1] + u[2] * v[2];
  const nu = Math.hypot(u[0], u[1], u[2]), nv = Math.hypot(v[0], v[1], v[2]);
  return (Math.acos(Math.max(-1, Math.min(1, dot / (nu * nv)))) * 180) / Math.PI;
}
