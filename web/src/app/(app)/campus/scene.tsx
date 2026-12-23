"use client";
import { useEffect, useRef, useState } from "react";
import { useT } from "@/lib/i18n-client";

export type Block = { stage: string; name: string; color: string; rooms: { label: string; students: number | null; capacity: number }[] };

export function CampusScene({ blocks }: { blocks: Block[] }) {
  const t = useT();
  const canvas = useRef<HTMLCanvasElement>(null);
  const [picked, setPicked] = useState<Block | null>(null);

  useEffect(() => {
    let disposed = false;
    let cleanup = () => {};
    (async () => {
      const B = await import("@babylonjs/core");
      if (disposed || !canvas.current) return;
      const engine = new B.Engine(canvas.current, true, { preserveDrawingBuffer: false, stencil: true });
      const scene = new B.Scene(engine);
      scene.clearColor = new B.Color4(0.93, 0.96, 0.94, 1);
      const camera = new B.ArcRotateCamera("cam", -Math.PI / 3, Math.PI / 3.2, 70, new B.Vector3(0, 0, 0), scene);
      camera.lowerRadiusLimit = 25; camera.upperRadiusLimit = 140; camera.upperBetaLimit = Math.PI / 2.2;
      camera.attachControl(canvas.current, true);
      new B.HemisphericLight("sky", new B.Vector3(0.3, 1, 0.2), scene).intensity = 0.9;
      const sun = new B.DirectionalLight("sun", new B.Vector3(-1, -2, -1), scene);
      sun.intensity = 0.6;

      const mat = (hex: string, alpha = 1) => {
        const m = new B.StandardMaterial(hex + alpha, scene);
        m.diffuseColor = B.Color3.FromHexString(hex); m.alpha = alpha; m.specularColor = new B.Color3(0.1, 0.1, 0.1);
        return m;
      };
      const ground = B.MeshBuilder.CreateGround("ground", { width: 120, height: 90 }, scene);
      ground.material = mat("#9cc79a");
      const field = B.MeshBuilder.CreateGround("field", { width: 36, height: 22 }, scene);
      field.position = new B.Vector3(0, 0.02, 28); field.material = mat("#6fae6a");
      const admin = B.MeshBuilder.CreateBox("admin", { width: 14, height: 6, depth: 8 }, scene);
      admin.position = new B.Vector3(0, 3, -6); admin.material = mat("#d9cfc0");
      const roof = B.MeshBuilder.CreateCylinder("roof", { diameter: 10, height: 15, tessellation: 3 }, scene);
      roof.rotation.z = Math.PI / 2; roof.position = new B.Vector3(0, 7.4, -6); roof.scaling.y = 0.95; roof.material = mat("#a0522d");

      const pickMap = new Map<number, Block>();
      const spacing = 30;
      blocks.forEach((b, i) => {
        const angle = (i / blocks.length) * Math.PI * 2 + Math.PI;
        const center = new B.Vector3(Math.cos(angle) * spacing, 0, Math.sin(angle) * spacing * 0.6 - 4);
        const perFloor = 4;
        const floors = Math.ceil(b.rooms.length / perFloor);
        b.rooms.forEach((r, j) => {
          const floor = Math.floor(j / perFloor), col = j % perFloor;
          const room = B.MeshBuilder.CreateBox(`${b.stage}-${j}`, { width: 4.2, height: 3, depth: 5 }, scene);
          room.position = center.add(new B.Vector3((col - (perFloor - 1) / 2) * 4.5, 1.5 + floor * 3.1, 0));
          room.material = mat(b.color, 0.35);
          pickMap.set(room.uniqueId, b);
          const fill = r.students == null ? 0.5 : Math.min(1, r.students / Math.max(1, r.capacity));
          if (fill > 0) {
            const inner = B.MeshBuilder.CreateBox(`${b.stage}-${j}-fill`, { width: 3.8, height: 2.7 * fill, depth: 4.6 }, scene);
            inner.position = room.position.add(new B.Vector3(0, -1.35 + (2.7 * fill) / 2, 0));
            inner.material = mat(b.color);
            pickMap.set(inner.uniqueId, b);
          }
        });
        const slab = B.MeshBuilder.CreateBox(`${b.stage}-roof`, { width: perFloor * 4.5 + 1, height: 0.4, depth: 6 }, scene);
        slab.position = center.add(new B.Vector3(0, floors * 3.1 + 0.2, 0));
        slab.material = mat("#5b4636");
        pickMap.set(slab.uniqueId, b);
      });

      scene.onPointerObservable.add((info) => {
        if (info.type !== B.PointerEventTypes.POINTERTAP) return;
        const m = info.pickInfo?.pickedMesh;
        setPicked(m ? pickMap.get(m.uniqueId) ?? null : null);
      });
      let t = 0;
      scene.registerBeforeRender(() => { t += engine.getDeltaTime(); if (t < 6000) camera.alpha += 0.0015; });
      engine.runRenderLoop(() => scene.render());
      const resize = () => engine.resize();
      window.addEventListener("resize", resize);
      cleanup = () => { window.removeEventListener("resize", resize); engine.dispose(); };
    })();
    return () => { disposed = true; cleanup(); };
  }, [blocks]);

  return (
    <div className="grid gap-4 lg:grid-cols-[1fr_280px]">
      <canvas ref={canvas} className="h-[520px] w-full rounded-xl border border-stone-200 outline-none" aria-label={t("3D campus view")} />
      <aside className="card">
        {picked ? (
          <>
            <h2 className="h2 mb-2" style={{ color: picked.color }}>{picked.name}</h2>
            <ul className="space-y-1 text-sm">
              {picked.rooms.map((r) => (
                <li key={r.label} className="flex justify-between"><span>{r.label}</span><span className="tabular-nums text-stone-500">{r.students == null ? "" : `${r.students}/${r.capacity}`}</span></li>
              ))}
            </ul>
          </>
        ) : (
          <>
            <h2 className="h2 mb-2">{t("Blocks")}</h2>
            <ul className="space-y-2 text-sm">
              {blocks.map((b) => (
                <li key={b.stage}><button className="flex items-center gap-2" onClick={() => setPicked(b)}><span className="h-3 w-3 rounded" style={{ background: b.color }} /> {b.name} ({b.rooms.length}{" "}{t("classes)")}</button></li>
              ))}
            </ul>
            <p className="muted mt-4 text-xs">{t("Drag to orbit, scroll to zoom.")}</p>
          </>
        )}
      </aside>
    </div>
  );
}
