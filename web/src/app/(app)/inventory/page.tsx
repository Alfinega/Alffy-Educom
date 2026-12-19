import type { Metadata } from "next";
import { desc, eq, sql } from "drizzle-orm";
import { db, schema as s } from "@/db";
import { requirePage } from "@/lib/auth";
import { QuickForm } from "@/components/quick-form";
import { campusLimit, inCampus } from "@/lib/campus-rules";
import { campusesOf } from "@/lib/queries";
import { addItem, addSupplier, moveStock } from "./actions";

export const metadata: Metadata = { title: "Inventory" };

export default async function Inventory() {
  const ctx = await requirePage("inventory.manage");
  const limit = campusLimit(ctx.memberships, ctx.user.systemRole);
  const [allItems, suppliers, allMoves, campuses] = await Promise.all([
    db.select({ i: s.inventoryItems, stock: sql<number>`coalesce((select sum(qty) from stock_movements m where m.item_id = ${s.inventoryItems.id}), 0)::int` }).from(s.inventoryItems).where(eq(s.inventoryItems.schoolId, ctx.school.id)).orderBy(s.inventoryItems.name),
    db.select().from(s.suppliers).where(eq(s.suppliers.schoolId, ctx.school.id)),
    db.select({ m: s.stockMovements, name: s.inventoryItems.name, unit: s.inventoryItems.unit }).from(s.stockMovements).innerJoin(s.inventoryItems, eq(s.inventoryItems.id, s.stockMovements.itemId))
      .where(eq(s.stockMovements.schoolId, ctx.school.id)).orderBy(desc(s.stockMovements.createdAt)).limit(60),
    campusesOf(ctx.school.id),
  ]);
  // Each campus store sees its own items plus shared ones; school-wide staff see every store.
  const items = allItems.filter((x) => inCampus(x.i.campusId, limit));
  const seen = new Set(items.map((x) => x.i.id));
  const moves = allMoves.filter((x) => seen.has(x.m.itemId)).slice(0, 20);
  const multi = campuses.length > 1;
  const campusName = new Map(campuses.map((c) => [c.id, c.name]));
  const campusField = multi ? [{ name: "campusId", label: limit ? "Campus" : "Campus (blank = shared)", type: "select" as const, required: !!limit && limit.length > 1,
    options: campuses.filter((c) => inCampus(c.id, limit)).map((c) => ({ value: c.id, label: c.name })) }] : [];
  const low = items.filter((x) => x.stock <= x.i.reorderLevel);
  const sup = new Map(suppliers.map((x) => [x.id, x]));
  return (
    <div className="space-y-6">
      <div><h1 className="h1">Inventory</h1><p className="muted">Stock is calculated from every receipt and issue, never typed in.</p></div>
      {low.length > 0 && <div className="card border-amber-300 bg-amber-50 text-sm"><span className="font-semibold">Low stock:</span> {low.map((x) => `${x.i.name} (${x.stock} ${x.i.unit})`).join(", ")}</div>}
      <div className="grid gap-4 lg:grid-cols-3">
        <div className="lg:col-span-2"><QuickForm action={addItem} title="Add an item" cols={3} fields={[{ name: "name", label: "Item", required: true }, { name: "unit", label: "Unit", required: true, defaultValue: "pcs" }, { name: "reorderLevel", label: "Reorder at", type: "number", defaultValue: 10 }, { name: "supplierId", label: "Supplier", type: "select", options: suppliers.map((x) => ({ value: x.id, label: x.name })) }, { name: "openingStock", label: "Opening stock", type: "number", defaultValue: 0 }, ...campusField]} /></div>
        <QuickForm action={addSupplier} title="Add a supplier" cols={1} fields={[{ name: "name", label: "Name", required: true }, { name: "phone", label: "Phone" }, { name: "email", label: "Email" }]} />
      </div>
      <QuickForm action={moveStock} title="Receive or issue stock" cols={4} fields={[
        { name: "itemId", label: "Item", type: "select", required: true, options: items.map((x) => ({ value: x.i.id, label: `${x.i.name} (${x.stock} ${x.i.unit})` })) },
        { name: "kind", label: "Movement", type: "select", required: true, defaultValue: "issued", options: [{ value: "received", label: "Received" }, { value: "issued", label: "Issued to department" }, { value: "adjustment", label: "Adjustment (+/-)" }] },
        { name: "qty", label: "Quantity", type: "number", required: true }, { name: "department", label: "Department", placeholder: "e.g. Sciences" }, { name: "note", label: "Note", wide: true }]} />
      <div className="card overflow-x-auto"><table className="table"><thead><tr><th>Item</th>{multi && <th>Campus</th>}<th>In stock</th><th>Reorder at</th><th>Supplier</th></tr></thead>
        <tbody>{items.map((x) => <tr key={x.i.id}><td className="font-medium">{x.i.name}</td>{multi && <td>{x.i.campusId ? campusName.get(x.i.campusId) : "Shared"}</td>}<td className={x.stock <= x.i.reorderLevel ? "font-semibold text-amber-700" : ""}>{x.stock} {x.i.unit}</td><td>{x.i.reorderLevel}</td><td>{x.i.supplierId ? sup.get(x.i.supplierId)?.name : "—"}</td></tr>)}</tbody></table></div>
      {moves.length > 0 && <div className="card"><h2 className="mb-2 font-semibold">Recent movements</h2><table className="table"><tbody>{moves.map(({ m, name, unit }) => <tr key={m.id}><td className="text-xs">{m.createdAt.toLocaleDateString("en-GB")}</td><td>{name}</td><td className={m.qty < 0 ? "text-red-700" : "text-brand-700"}>{m.qty > 0 ? "+" : ""}{m.qty} {unit}</td><td>{m.kind}{m.department ? ` → ${m.department}` : ""}</td><td className="text-xs text-stone-500">{m.note}</td></tr>)}</tbody></table></div>}
    </div>
  );
}
