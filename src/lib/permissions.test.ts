import { describe, expect, it } from "vitest";
import { canImpersonate, isValidRole, rank, type Role } from "./permissions";

const inst = "inst-1";
const u = (role: Role, institutionId: string | null = inst) => ({
  role,
  institutionId,
});

describe("rank", () => {
  it("orders master above admin above staff above student", () => {
    expect(rank("system_master")).toBeGreaterThan(rank("system_admin"));
    expect(rank("system_admin")).toBeGreaterThan(rank("staff"));
    expect(rank("staff")).toBeGreaterThan(rank("student"));
  });
  it("keeps parent outside the chain", () => {
    expect(rank("parent")).toBe(0);
  });
});

describe("isValidRole", () => {
  it("accepts the 8 spec roles and rejects junk", () => {
    expect(isValidRole("hod")).toBe(true);
    expect(isValidRole("superuser")).toBe(false);
  });
});

describe("canImpersonate", () => {
  it("allows downward within an institution", () => {
    expect(canImpersonate(u("institution_admin"), u("staff"))).toEqual({
      ok: true,
    });
    expect(canImpersonate(u("hod"), u("staff"))).toEqual({ ok: true });
  });
  it("blocks upward, peer and master-targeting", () => {
    expect(canImpersonate(u("staff"), u("hod")).ok).toBe(false);
    expect(canImpersonate(u("staff"), u("staff")).ok).toBe(false);
    expect(canImpersonate(u("system_admin"), u("system_master")).ok).toBe(
      false
    );
  });
  it("blocks cross-institution except for system master", () => {
    expect(
      canImpersonate(u("institution_admin"), u("staff", "inst-2")).ok
    ).toBe(false);
    expect(
      canImpersonate(
        u("system_master", null),
        u("institution_admin", "inst-2")
      )
    ).toEqual({ ok: true });
  });
});
