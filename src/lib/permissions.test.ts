import { describe, expect, it } from "vitest";
import {
  canImpersonate,
  hasFunction,
  isValidOperatorFunction,
  isValidRole,
  rank,
  type Role,
} from "./permissions";

const inst = "inst-1";
const u = (role: Role, institutionId: string | null = inst) => ({
  role,
  institutionId,
});

describe("rank", () => {
  it("orders master above admin above teacher above student", () => {
    expect(rank("system_master")).toBeGreaterThan(rank("system_admin"));
    expect(rank("system_admin")).toBeGreaterThan(rank("teacher"));
    expect(rank("teacher")).toBeGreaterThan(rank("student"));
  });
  it("keeps parent outside the chain", () => {
    expect(rank("parent")).toBe(0);
  });
});

describe("isValidRole", () => {
  it("accepts the 8 spec roles and rejects junk", () => {
    expect(isValidRole("hod")).toBe(true);
    expect(isValidRole("teacher")).toBe(true);
    expect(isValidRole("staff")).toBe(false);
    expect(isValidRole("superuser")).toBe(false);
  });
});

describe("canImpersonate", () => {
  it("allows downward within an institution", () => {
    expect(canImpersonate(u("institution_admin"), u("teacher"))).toEqual({
      ok: true,
    });
    expect(canImpersonate(u("hod"), u("teacher"))).toEqual({ ok: true });
  });
  it("blocks upward, peer and master-targeting", () => {
    expect(canImpersonate(u("teacher"), u("hod")).ok).toBe(false);
    expect(canImpersonate(u("teacher"), u("teacher")).ok).toBe(false);
    expect(canImpersonate(u("system_admin"), u("system_master")).ok).toBe(
      false
    );
  });
  it("blocks cross-institution except for system master", () => {
    expect(
      canImpersonate(u("institution_admin"), u("teacher", "inst-2")).ok
    ).toBe(false);
    expect(
      canImpersonate(
        u("system_master", null),
        u("institution_admin", "inst-2")
      )
    ).toEqual({ ok: true });
  });
  it("restricts parent impersonation to institution_admin and above", () => {
    expect(canImpersonate(u("teacher"), u("parent")).ok).toBe(false);
    expect(canImpersonate(u("hod"), u("parent")).ok).toBe(false);
    expect(canImpersonate(u("institution_admin"), u("parent"))).toEqual({
      ok: true,
    });
    expect(
      canImpersonate(u("system_master", null), u("parent", "inst-2"))
    ).toEqual({ ok: true });
  });
});

describe("operator functions", () => {
  it("validates function names", () => {
    expect(isValidOperatorFunction("support")).toBe(true);
    expect(isValidOperatorFunction("janitor")).toBe(false);
  });
  it("scopes functions to system operators", () => {
    expect(
      hasFunction(
        { role: "system_operator", operatorFunctions: ["support"] },
        "support"
      )
    ).toBe(true);
    expect(
      hasFunction(
        { role: "system_operator", operatorFunctions: ["support"] },
        "db-admin"
      )
    ).toBe(false);
    expect(
      hasFunction(
        { role: "teacher", operatorFunctions: ["support"] },
        "support"
      )
    ).toBe(false);
  });
});
