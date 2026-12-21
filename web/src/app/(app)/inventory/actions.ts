"use server";
import { campusForRecord } from "@/lib/campuses";
import { campusLimit, inCampus } from "@/lib/campus-rules";
import { revalidatePath } from "next/cache";
import { and, eq, sql } from "drizzle-orm";
import { db, schema as s } from "@/db";
import { requirePerm } from "@/lib/auth";
import { attempt } from "@/lib/action";
import { audit } from "@/lib/audit";
import { itemSchema, movementSchema, supplierSchema } from "@/lib/validation";
import { UserError } from "@/lib/errors";
import type { FormState } from "@/components/action-form";
import { optionalId, readField } from "@/lib/form";

export async function addSupplier(_: FormState, fd: FormData): Promise<FormState> {
  return attempt(async () => {
    const ctx = await requirePerm("inventory.manage");
    const v = supplierSchema.parse(Object.fromEntries(fd));
    await db.insert(s.suppliers).values({ ...v, schoolId: ctx.school.id });
    revalidatePath("/inventory");
    return `${v.name} added.`;
  });
}

export async function addItem(_: FormState, fd: FormData): Promise<FormState> {
  return attempt(async () => {
    const ctx = await requirePerm("inventory.manage");
    const v = itemSchema.parse(Object.fromEntries(fd));
    const [it] = await db.insert(s.inventoryItems).values({ schoolId: ctx.school.id, name: v.name, unit: v.unit, reorderLevel: v.reorderLevel, supplierId: v.supplierId || null, campusId: await campusForRecord(ctx, readField(fd, "campusId", optionalId) ?? null) }).returning();
    if (v.openingStock) await db.insert(s.stockMovements).values({ schoolId: ctx.school.id, itemId: it.id, qty: v.openingStock, kind: "received", note: "Opening stock", by: ctx.user.id });
    await audit(ctx, "inventory.item", "item", it.id, { name: v.name });
    revalidatePath("/inventory");
    return `${v.name} added.`;
  });
}

export async function moveStock(_: FormState, fd: FormData): Promise<FormState> {
  return attempt(async () => {
    const ctx = await requirePerm("inventory.manage");
    const v = movementSchema.parse(Object.fromEntries(fd));
    const item = await db.query.inventoryItems.findFirst({ where: and(eq(s.inventoryItems.id, v.itemId), eq(s.inventoryItems.schoolId, ctx.school.id)) });
    if (!item || !inCampus(item.campusId, campusLimit(ctx.memberships, ctx.user.systemRole))) throw new UserError("Item not found");
    const qty = v.kind === "issued" ? -Math.abs(v.qty) : v.kind === "received" ? Math.abs(v.qty) : v.qty;
    if (v.kind === "issued" && !v.department) throw new UserError("Say which department it was issued to");
    const [{ stock }] = await db.select({ stock: sql<number>`coalesce(sum(${s.stockMovements.qty}), 0)::int` }).from(s.stockMovements).where(eq(s.stockMovements.itemId, item.id));
    if (stock + qty < 0) throw new UserError(`Only ${stock} ${item.unit} in stock.`);
    await db.insert(s.stockMovements).values({ schoolId: ctx.school.id, itemId: item.id, qty, kind: v.kind, department: v.department, note: v.note, by: ctx.user.id });
    await audit(ctx, `inventory.${v.kind}`, "item", item.id, { qty });
    revalidatePath("/inventory");
    const left = stock + qty;
    return `${item.name}: ${left} ${item.unit} in stock.` + (left <= item.reorderLevel ? " This is at or below the reorder level." : "");
  });
}
