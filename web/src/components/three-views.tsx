"use client";
import { useEffect, useRef, useState } from "react";
import type { Model3d } from "@/lib/molecules";
import { ELEMENTS } from "@/lib/molecules";

/* 3D views for the Learning lab (C-EDU-083): a rotatable bar chart, a molecule viewer, and AR where the device has it.
   three.js loads only on these screens, after the page is up. */

type Cell = { classId: string; subjectId: string; average: number; learners: number };
type Axis = { id: string; name: string }[];

const valueColour = (v: number) => (v < 40 ? 0xdc2626 : v < 60 ? 0xf59e0b : 0x16a34a);

function labelSprite(THREE: typeof import("three"), text: string, size = 0.35) {
  const c = document.createElement("canvas");
  const ctx = c.getContext("2d")!;
  ctx.font = "bold 48px system-ui";
  c.width = Math.ceil(ctx.measureText(text).width) + 20; c.height = 64;
  const g = c.getContext("2d")!;
  g.font = "bold 48px system-ui"; g.fillStyle = "#57534e"; g.textBaseline = "middle"; g.fillText(text, 10, 32);
  const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(c), depthTest: false }));
  sprite.scale.set((c.width / c.height) * size, size, 1);
  return sprite;
}

/** Classes along one side, subjects along the other, bar height = average mark out of 100. Drag to turn, scroll to zoom. */
export function Bars3d({ classes, subjects, cells }: { classes: Axis; subjects: Axis; cells: Cell[] }) {
  const box = useRef<HTMLDivElement>(null);
  const [hover, setHover] = useState<string | null>(null);
  useEffect(() => {
    const el = box.current;
    if (!el || !cells.length) return;
    let stop = () => {};
    (async () => {
      const THREE = await import("three");
      const { OrbitControls } = await import("three/examples/jsm/controls/OrbitControls.js");
      const w = el.clientWidth, h = 420;
      const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
      renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2)); renderer.setSize(w, h);
      el.appendChild(renderer.domElement);
      const scene = new THREE.Scene();
      const camera = new THREE.PerspectiveCamera(45, w / h, 0.1, 200);
      const nx = classes.length, nz = subjects.length;
      camera.position.set(nx * 1.2 + 4, 7, nz * 1.6 + 4);
      scene.add(new THREE.AmbientLight(0xffffff, 0.7));
      const sun = new THREE.DirectionalLight(0xffffff, 0.9); sun.position.set(5, 10, 7); scene.add(sun);
      const grid = new THREE.GridHelper(Math.max(nx, nz) * 1.5 + 2, Math.max(nx, nz) + 2, 0xa8a29e, 0xe7e5e4); scene.add(grid);
      const bars: { mesh: import("three").Mesh; label: string }[] = [];
      const cx = (nx - 1) / 2, cz = (nz - 1) / 2;
      for (const c of cells) {
        const i = classes.findIndex((x) => x.id === c.classId), k = subjects.findIndex((x) => x.id === c.subjectId);
        if (i < 0 || k < 0) continue;
        const height = Math.max(0.05, (c.average / 100) * 5);
        const mesh = new THREE.Mesh(new THREE.BoxGeometry(0.8, height, 0.8), new THREE.MeshStandardMaterial({ color: valueColour(c.average) }));
        mesh.position.set((i - cx) * 1.2, height / 2, (k - cz) * 1.2);
        scene.add(mesh);
        bars.push({ mesh, label: `${classes[i].name} · ${subjects[k].name}: ${c.average} average (${c.learners} learners)` });
      }
      classes.forEach((x, i) => { const s = labelSprite(THREE, x.name); s.position.set((i - cx) * 1.2, 0.2, cz * 1.2 + 1.2); scene.add(s); });
      subjects.forEach((x, k) => { const s = labelSprite(THREE, x.name); s.position.set(-cx * 1.2 - 1.6, 0.2, (k - cz) * 1.2); scene.add(s); });
      const controls = new OrbitControls(camera, renderer.domElement);
      controls.target.set(0, 1.5, 0); controls.update();
      const ray = new THREE.Raycaster(), pointer = new THREE.Vector2();
      const move = (e: PointerEvent) => {
        const r = renderer.domElement.getBoundingClientRect();
        pointer.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
        ray.setFromCamera(pointer, camera);
        const hit = ray.intersectObjects(bars.map((b) => b.mesh))[0];
        setHover(hit ? bars.find((b) => b.mesh === hit.object)!.label : null);
      };
      renderer.domElement.addEventListener("pointermove", move);
      renderer.setAnimationLoop(() => renderer.render(scene, camera));
      stop = () => { renderer.setAnimationLoop(null); renderer.domElement.removeEventListener("pointermove", move); controls.dispose(); renderer.dispose(); el.removeChild(renderer.domElement); };
    })();
    return () => stop();
  }, [classes, subjects, cells]);
  return (
    <div className="space-y-1">
      <div ref={box} className="card w-full overflow-hidden p-0" style={{ height: 420 }} data-testid="bars3d" aria-label="3D bar chart of average marks by class and subject" />
      <p className="muted text-sm" role="status">{hover ?? "Drag to turn the chart, scroll or pinch to zoom, and point at a bar for its numbers."}</p>
    </div>
  );
}

type Support = { webgl: boolean; ar: boolean | null; vr: boolean | null };

/** What this device can do: 3D at all, and augmented or virtual reality in the browser (WebXR). */
export function useDeviceSupport(): Support {
  const [s, setS] = useState<Support>({ webgl: false, ar: null, vr: null });
  useEffect(() => {
    const c = document.createElement("canvas");
    const webgl = !!(c.getContext("webgl2") || c.getContext("webgl"));
    const xr = (navigator as Navigator & { xr?: { isSessionSupported(m: string): Promise<boolean> } }).xr;
    if (!xr) { Promise.resolve().then(() => setS({ webgl, ar: false, vr: false })); return; }
    Promise.all([xr.isSessionSupported("immersive-ar").catch(() => false), xr.isSessionSupported("immersive-vr").catch(() => false)]).then(([ar, vr]) => setS({ webgl, ar, vr }));
  }, []);
  return s;
}

/** A molecule as balls and sticks. Turns by itself; drag to turn it yourself. "View in your space" opens AR where supported. */
export function MoleculeView({ model }: { model: Model3d }) {
  const box = useRef<HTMLDivElement>(null);
  const arSlot = useRef<HTMLDivElement>(null);
  const support = useDeviceSupport();
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    let stop = () => {};
    (async () => {
      const THREE = await import("three");
      const { OrbitControls } = await import("three/examples/jsm/controls/OrbitControls.js");
      const w = el.clientWidth, h = 360;
      const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
      renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2)); renderer.setSize(w, h);
      renderer.xr.enabled = true;
      el.appendChild(renderer.domElement);
      const scene = new THREE.Scene();
      const camera = new THREE.PerspectiveCamera(45, w / h, 0.01, 100);
      const span = Math.max(...model.atoms.map((a) => Math.hypot(a.x, a.y, a.z)), 1);
      camera.position.set(0, 0, span * 3 + 2);
      scene.add(new THREE.AmbientLight(0xffffff, 0.8));
      const sun = new THREE.DirectionalLight(0xffffff, 1); sun.position.set(3, 5, 4); scene.add(sun);
      const group = new THREE.Group();
      for (const a of model.atoms) {
        const e = ELEMENTS[a.el] ?? { colour: "#ff69b4", radius: 0.5 };
        const m = new THREE.Mesh(new THREE.SphereGeometry(e.radius * 0.6, 32, 16), new THREE.MeshStandardMaterial({ color: e.colour, roughness: 0.4 }));
        m.position.set(a.x, a.y, a.z); group.add(m);
      }
      const up = new THREE.Vector3(0, 1, 0);
      for (const b of model.bonds) {
        const A = model.atoms[b.a], B = model.atoms[b.b];
        const va = new THREE.Vector3(A.x, A.y, A.z), vb = new THREE.Vector3(B.x, B.y, B.z);
        const dir = vb.clone().sub(va), len = dir.length();
        const side = new THREE.Vector3().crossVectors(dir, Math.abs(dir.y) > 0.9 * len ? new THREE.Vector3(1, 0, 0) : up).normalize().multiplyScalar(0.12);
        for (let n = 0; n < b.order; n++) {
          const shift = side.clone().multiplyScalar(n - (b.order - 1) / 2);
          const stick = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, len, 12), new THREE.MeshStandardMaterial({ color: 0xa8a29e }));
          stick.position.copy(va.clone().add(vb).multiplyScalar(0.5).add(shift));
          stick.quaternion.setFromUnitVectors(up, dir.clone().normalize());
          group.add(stick);
        }
      }
      scene.add(group);
      const controls = new OrbitControls(camera, renderer.domElement);
      controls.autoRotate = true; controls.autoRotateSpeed = 2;
      // In AR the model shows about 60 cm in front of you, 1 ångström = 5 cm.
      renderer.xr.addEventListener("sessionstart", () => { group.scale.setScalar(0.05); group.position.set(0, 0, -0.6); });
      renderer.xr.addEventListener("sessionend", () => { group.scale.setScalar(1); group.position.set(0, 0, 0); });
      if (arSlot.current && support.ar) {
        const { ARButton } = await import("three/examples/jsm/webxr/ARButton.js");
        const btn = ARButton.createButton(renderer, { optionalFeatures: ["dom-overlay"], domOverlay: { root: document.body } });
        btn.style.position = "static"; btn.className = "btn"; btn.removeAttribute("style");
        arSlot.current.appendChild(btn);
      }
      renderer.setAnimationLoop(() => { if (!renderer.xr.isPresenting) controls.update(); else group.rotation.y += 0.005; renderer.render(scene, camera); });
      stop = () => { renderer.setAnimationLoop(null); controls.dispose(); renderer.dispose(); el.removeChild(renderer.domElement); arSlot.current?.replaceChildren(); };
    })();
    return () => stop();
  }, [model, support.ar]);
  return (
    <div className="space-y-2">
      <div ref={box} className="card w-full overflow-hidden p-0" style={{ height: 360 }} data-testid="molecule" aria-label={`3D model of ${model.name}`} />
      <div className="flex flex-wrap items-center gap-3">
        <div ref={arSlot} />
        <p className="muted text-sm">{support.ar ? "This device can show the model in your room: press the button and look around." : support.ar === false ? "This device or browser can't show models in your room (AR). The 3D view above still works." : "Checking whether this device can show models in your room…"}</p>
      </div>
    </div>
  );
}

/** The device check, in words. */
export function DeviceCheck() {
  const s = useDeviceSupport();
  const row = (label: string, v: boolean | null) => <li data-testid={`support-${label.split(" ")[0].toLowerCase()}`}>{label}: <strong>{v == null ? "checking…" : v ? "yes" : "no"}</strong></li>;
  return <ul className="text-sm">{row("3D graphics (WebGL)", s.webgl)}{row("Augmented reality in the browser (WebXR AR)", s.ar)}{row("Virtual reality headsets (WebXR VR)", s.vr)}</ul>;
}
