"use client";
import { useEffect, useRef, useState } from "react";
import type { Model3d } from "@/lib/molecules";
import { ELEMENTS } from "@/lib/molecules";
import { fill } from "@/lib/i18n-dict";
import { useT } from "@/lib/i18n-client";

/* 3D views for the Learning lab (C-EDU-083): a rotatable bar chart, a molecule viewer, and AR where the device has it.
   Drawn with Babylon.js, which the campus view already uses; it loads only on these screens, after the page is up. */

type Cell = { classId: string; subjectId: string; average: number; learners: number };
type Axis = { id: string; name: string }[];

const valueColour = (v: number) => (v < 40 ? "#dc2626" : v < 60 ? "#f59e0b" : "#16a34a");

/** Classes along one side, subjects along the other, bar height = average mark out of 100. Drag to turn, scroll to zoom. */
export function Bars3d({ classes, subjects, cells }: { classes: Axis; subjects: Axis; cells: Cell[] }) {
  const t = useT();
  const canvas = useRef<HTMLCanvasElement>(null);
  const [hover, setHover] = useState<string | null>(null);
  useEffect(() => {
    let disposed = false, cleanup = () => {};
    (async () => {
      const B = await import("@babylonjs/core");
      if (disposed || !canvas.current || !cells.length) return;
      const engine = new B.Engine(canvas.current, true);
      const scene = new B.Scene(engine);
      scene.clearColor = new B.Color4(0, 0, 0, 0);
      const nx = classes.length, nz = subjects.length;
      const camera = new B.ArcRotateCamera("cam", -Math.PI / 4, Math.PI / 3, Math.max(nx, nz) * 2.2 + 8, new B.Vector3(0, 1.5, 0), scene);
      camera.lowerRadiusLimit = 4; camera.upperRadiusLimit = 80; camera.upperBetaLimit = Math.PI / 2.05;
      camera.attachControl(canvas.current, true);
      new B.HemisphericLight("sky", new B.Vector3(0.3, 1, 0.2), scene).intensity = 0.95;
      const mat = (hex: string) => { const m = new B.StandardMaterial(hex, scene); m.diffuseColor = B.Color3.FromHexString(hex); m.specularColor = new B.Color3(0.1, 0.1, 0.1); return m; };
      const ground = B.MeshBuilder.CreateGround("ground", { width: nx * 1.2 + 3, height: nz * 1.2 + 3 }, scene);
      ground.material = mat("#e7e5e4");
      const cx = (nx - 1) / 2, cz = (nz - 1) / 2;
      const labels = new Map<number, string>();
      for (const c of cells) {
        const i = classes.findIndex((x) => x.id === c.classId), k = subjects.findIndex((x) => x.id === c.subjectId);
        if (i < 0 || k < 0) continue;
        const height = Math.max(0.05, (c.average / 100) * 5);
        const bar = B.MeshBuilder.CreateBox(`bar-${i}-${k}`, { width: 0.8, depth: 0.8, height }, scene);
        bar.position = new B.Vector3((i - cx) * 1.2, height / 2, (k - cz) * 1.2);
        bar.material = mat(valueColour(c.average));
        labels.set(bar.uniqueId, `${classes[i].name} · ${subjects[k].name}: ${c.average} average (${c.learners} learners)`);
      }
      const text = (s: string, pos: InstanceType<typeof B.Vector3>) => {
        const tex = new B.DynamicTexture(`t-${s}`, { width: 512, height: 96 }, scene, true);
        tex.hasAlpha = true;
        tex.drawText(s.slice(0, 22), 8, 66, "bold 44px system-ui", "#57534e", "transparent", true);
        const plane = B.MeshBuilder.CreatePlane(`p-${s}`, { width: 2.4, height: 0.45 }, scene);
        const m = new B.StandardMaterial(`m-${s}`, scene);
        m.diffuseTexture = tex; m.emissiveColor = new B.Color3(1, 1, 1); m.backFaceCulling = false; m.useAlphaFromDiffuseTexture = true;
        plane.material = m; plane.position = pos; plane.billboardMode = B.Mesh.BILLBOARDMODE_ALL; plane.isPickable = false;
      };
      classes.forEach((x, i) => text(x.name, new B.Vector3((i - cx) * 1.2, 0.3, cz * 1.2 + 1.3)));
      subjects.forEach((x, k) => text(x.name, new B.Vector3(-cx * 1.2 - 1.9, 0.3, (k - cz) * 1.2)));
      scene.onPointerMove = () => {
        const pick = scene.pick(scene.pointerX, scene.pointerY);
        setHover(pick?.hit && pick.pickedMesh ? labels.get(pick.pickedMesh.uniqueId) ?? null : null);
      };
      engine.runRenderLoop(() => scene.render());
      const resize = () => engine.resize();
      window.addEventListener("resize", resize);
      cleanup = () => { window.removeEventListener("resize", resize); engine.dispose(); };
    })();
    return () => { disposed = true; cleanup(); };
  }, [classes, subjects, cells]);
  return (
    <div className="space-y-1">
      <canvas ref={canvas} className="card block w-full p-0" style={{ height: 420, touchAction: "none" }} data-testid="bars3d" aria-label={t("3D bar chart of average marks by class and subject")} />
      <p className="muted text-sm" role="status">{hover ?? t("Drag to turn the chart, scroll or pinch to zoom, and point at a bar for its numbers.")}</p>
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
    const check = xr
      ? Promise.all([xr.isSessionSupported("immersive-ar").catch(() => false), xr.isSessionSupported("immersive-vr").catch(() => false)])
      : Promise.resolve([false, false]);
    check.then(([ar, vr]) => setS({ webgl, ar, vr }));
  }, []);
  return s;
}

/** A molecule as balls and sticks. Turns by itself; drag to turn it yourself. "View in your space" opens AR where supported. */
export function MoleculeView({ model }: { model: Model3d }) {
  const t = useT();
  const canvas = useRef<HTMLCanvasElement>(null);
  const support = useDeviceSupport();
  const startAr = useRef<(() => Promise<void>) | null>(null);
  const [arError, setArError] = useState<string | null>(null);
  useEffect(() => {
    let disposed = false, cleanup = () => {};
    (async () => {
      const B = await import("@babylonjs/core");
      if (disposed || !canvas.current) return;
      const engine = new B.Engine(canvas.current, true);
      const scene = new B.Scene(engine);
      scene.clearColor = new B.Color4(0, 0, 0, 0);
      const span = Math.max(...model.atoms.map((a) => Math.hypot(a.x, a.y, a.z)), 1);
      const camera = new B.ArcRotateCamera("cam", -Math.PI / 2, Math.PI / 2.4, span * 3 + 3, B.Vector3.Zero(), scene);
      camera.lowerRadiusLimit = 2; camera.upperRadiusLimit = 40; camera.attachControl(canvas.current, true);
      camera.useAutoRotationBehavior = true;
      new B.HemisphericLight("sky", new B.Vector3(0.3, 1, 0.4), scene).intensity = 1;
      const root = new B.TransformNode("molecule", scene);
      const mats = new Map<string, InstanceType<typeof B.StandardMaterial>>();
      const mat = (hex: string) => { let m = mats.get(hex); if (!m) { m = new B.StandardMaterial(hex, scene); m.diffuseColor = B.Color3.FromHexString(hex); mats.set(hex, m); } return m; };
      model.atoms.forEach((a, i) => {
        const e = ELEMENTS[a.el] ?? { colour: "#ff69b4", radius: 0.5 };
        const ball = B.MeshBuilder.CreateSphere(`atom-${i}`, { diameter: e.radius * 1.2, segments: 24 }, scene);
        ball.position = new B.Vector3(a.x, a.y, a.z); ball.material = mat(e.colour); ball.parent = root;
      });
      const up = new B.Vector3(0, 1, 0);
      model.bonds.forEach((b, j) => {
        const A = model.atoms[b.a], C = model.atoms[b.b];
        const va = new B.Vector3(A.x, A.y, A.z), vc = new B.Vector3(C.x, C.y, C.z);
        const len = vc.subtract(va).length(), n = vc.subtract(va).normalize();
        const ref = Math.abs(n.y) > 0.9 ? new B.Vector3(1, 0, 0) : up;
        const side = B.Vector3.Cross(n, ref).normalize().scale(0.12);
        const axis = B.Vector3.Cross(up, n), angle = Math.acos(Math.max(-1, Math.min(1, B.Vector3.Dot(up, n))));
        for (let k = 0; k < b.order; k++) {
          const stick = B.MeshBuilder.CreateCylinder(`bond-${j}-${k}`, { diameter: 0.12, height: len, tessellation: 12 }, scene);
          stick.position = va.add(vc).scale(0.5).add(side.scale(k - (b.order - 1) / 2));
          stick.rotationQuaternion = axis.length() < 1e-6
            ? (angle > 1 ? B.Quaternion.RotationAxis(new B.Vector3(1, 0, 0), Math.PI) : B.Quaternion.Identity())
            : B.Quaternion.RotationAxis(axis.normalize(), angle);
          stick.material = mat("#a8a29e"); stick.parent = root;
        }
      });
      // In AR the model shows about 60 cm in front of you, 1 ångström = 5 cm.
      startAr.current = async () => {
        try {
          const xr = await scene.createDefaultXRExperienceAsync({ uiOptions: { sessionMode: "immersive-ar" }, optionalFeatures: true, disableDefaultUI: true });
          xr.baseExperience.onStateChangedObservable.add((st) => {
            if (st === B.WebXRState.IN_XR) { root.scaling.setAll(0.05); root.position = new B.Vector3(0, 0, 0.6); }
            if (st === B.WebXRState.NOT_IN_XR) { root.scaling.setAll(1); root.position = B.Vector3.Zero(); }
          });
          await xr.baseExperience.enterXRAsync("immersive-ar", "local", xr.renderTarget);
        } catch (e) { setArError(fill(t("Couldn't start AR: %s."), e instanceof Error ? e.message : "unknown error")); }
      };
      engine.runRenderLoop(() => scene.render());
      const resize = () => engine.resize();
      window.addEventListener("resize", resize);
      cleanup = () => { window.removeEventListener("resize", resize); engine.dispose(); startAr.current = null; };
    })();
    return () => { disposed = true; cleanup(); };
  }, [model, t]);
  return (
    <div className="space-y-2">
      <canvas ref={canvas} className="card block w-full p-0" style={{ height: 360, touchAction: "none" }} data-testid="molecule" aria-label={`3D model of ${model.name}`} />
      <div className="flex flex-wrap items-center gap-3">
        {support.ar && <button type="button" className="btn" onClick={() => startAr.current?.()}>{t("View in your space")}</button>}
        <p className="muted text-sm">{arError ?? (support.ar ? t("This device can show the model in your room: press the button and look around.") : support.ar === false ? t("This device or browser can't show models in your room (AR). The 3D view above still works.") : t("Checking whether this device can show models in your room…"))}</p>
      </div>
    </div>
  );
}

/** The device check, in words. */
export function DeviceCheck() {
  const s = useDeviceSupport();
  const t = useT();
  const row = (label: string, v: boolean | null) => <li data-testid={`support-${label.split(" ")[0].toLowerCase()}`}>{t(label)}: <strong>{v == null ? t("checking…") : v ? t("yes") : t("no")}</strong></li>;
  return <ul className="text-sm">{row("3D graphics (WebGL)", s.webgl)}{row("Augmented reality in the browser (WebXR AR)", s.ar)}{row("Virtual reality headsets (WebXR VR)", s.vr)}</ul>;
}
