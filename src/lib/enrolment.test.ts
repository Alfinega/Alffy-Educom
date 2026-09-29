import { describe, expect, it } from "vitest";
import {
  canGiveConsent,
  canManageEnrolments,
  canTeachEnrolments,
  canApplyForEnrolment,
  canTransitionApplication,
  canTransitionEnrolment,
  generateStudentIdNumber,
  isValidApplicationStatus,
  isValidEnrolmentStatus,
} from "./enrolment";

describe("application pipeline", () => {
  it("accepts the 9 spec statuses", () => {
    expect(isValidApplicationStatus("APPLIED")).toBe(true);
    expect(isValidApplicationStatus("ENROLLED")).toBe(true);
    expect(isValidApplicationStatus("GRADUATED")).toBe(false);
  });
  it("moves forward through review → interview → decision → enrolment", () => {
    expect(canTransitionApplication("APPLIED", "UNDER_REVIEW")).toBe(true);
    expect(canTransitionApplication("UNDER_REVIEW", "INTERVIEW_SET")).toBe(
      true
    );
    expect(canTransitionApplication("INTERVIEW_SET", "INTERVIEW_DONE")).toBe(
      true
    );
    expect(
      canTransitionApplication("INTERVIEW_DONE", "PAYMENT_PENDING")
    ).toBe(true);
    expect(canTransitionApplication("PAYMENT_PENDING", "ENROLLED")).toBe(
      true
    );
  });
  it("loops back for missing docs and blocks skips", () => {
    expect(canTransitionApplication("UNDER_REVIEW", "DOCS_MISSING")).toBe(
      true
    );
    expect(canTransitionApplication("DOCS_MISSING", "UNDER_REVIEW")).toBe(
      true
    );
    expect(canTransitionApplication("APPLIED", "ENROLLED")).toBe(false);
    expect(canTransitionApplication("ENROLLED", "APPLIED")).toBe(false);
  });
  it("reaches terminal states from any non-terminal step", () => {
    expect(canTransitionApplication("APPLIED", "REJECTED")).toBe(true);
    expect(canTransitionApplication("INTERVIEW_DONE", "WITHDRAWN")).toBe(
      true
    );
    expect(canTransitionApplication("ENROLLED", "REJECTED")).toBe(false);
  });
});

describe("enrolment wizard", () => {
  it("accepts the spec lifecycle statuses", () => {
    expect(isValidEnrolmentStatus("DRAFT")).toBe(true);
    expect(isValidEnrolmentStatus("CONSENT_GIVEN")).toBe(true);
    expect(isValidEnrolmentStatus("ACTIVE")).toBe(true);
    expect(isValidEnrolmentStatus("APPLIED")).toBe(false);
  });
  it("gates DRAFT → CONSENT_GIVEN → ACTIVE", () => {
    expect(canTransitionEnrolment("DRAFT", "CONSENT_GIVEN")).toBe(true);
    expect(canTransitionEnrolment("DRAFT", "ACTIVE")).toBe(false);
    expect(canTransitionEnrolment("CONSENT_GIVEN", "ACTIVE")).toBe(true);
    expect(canTransitionEnrolment("PENDING", "ACTIVE")).toBe(true);
  });
  it("suspends and resumes, graduates once", () => {
    expect(canTransitionEnrolment("ACTIVE", "SUSPENDED")).toBe(true);
    expect(canTransitionEnrolment("SUSPENDED", "ACTIVE")).toBe(true);
    expect(canTransitionEnrolment("ACTIVE", "GRADUATED")).toBe(true);
    expect(canTransitionEnrolment("GRADUATED", "ACTIVE")).toBe(false);
  });
  it("requires all three consents", () => {
    expect(
      canGiveConsent({
        consentEnrolment: true,
        consentPrivacy: true,
        consentMedia: true,
      })
    ).toBe(true);
    expect(
      canGiveConsent({
        consentEnrolment: true,
        consentPrivacy: true,
        consentMedia: false,
      })
    ).toBe(false);
  });
  it("generates unique-looking student IDs", () => {
    const a = generateStudentIdNumber(2026);
    const b = generateStudentIdNumber(2026);
    expect(a).toMatch(/^EDU-2026-[A-Z2-9]{6}$/);
    expect(a).not.toBe(b);
  });
});

describe("enrolment RBAC", () => {
  it("lets managers run the pipeline", () => {
    expect(canManageEnrolments("institution_admin")).toBe(true);
    expect(canManageEnrolments("hod")).toBe(true);
    expect(canManageEnrolments("teacher")).toBe(false);
    expect(canManageEnrolments("student")).toBe(false);
  });
  it("lets teachers view and students apply", () => {
    expect(canTeachEnrolments("teacher")).toBe(true);
    expect(canApplyForEnrolment("student")).toBe(true);
    expect(canApplyForEnrolment("parent")).toBe(false);
  });
});
