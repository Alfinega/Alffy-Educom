import { describe, expect, it } from "vitest";
import {
  canEnrolInCourse,
  canManageCourses,
  canTransitionCourse,
  canTransitionCourseEnrolment,
  isValidCourseEnrolmentStatus,
  isValidCourseStatus,
  slugify,
} from "./catalog";

describe("course lifecycle", () => {
  it("accepts DRAFT/PUBLISHED/ARCHIVED", () => {
    expect(isValidCourseStatus("PUBLISHED")).toBe(true);
    expect(isValidCourseStatus("ENROLLED")).toBe(false);
  });
  it("publishes, unpublishes and archives", () => {
    expect(canTransitionCourse("DRAFT", "PUBLISHED")).toBe(true);
    expect(canTransitionCourse("PUBLISHED", "DRAFT")).toBe(true);
    expect(canTransitionCourse("PUBLISHED", "ARCHIVED")).toBe(true);
    expect(canTransitionCourse("ARCHIVED", "PUBLISHED")).toBe(false);
  });
  it("moves course enrolments one way", () => {
    expect(isValidCourseEnrolmentStatus("ENROLLED")).toBe(true);
    expect(canTransitionCourseEnrolment("ENROLLED", "COMPLETED")).toBe(true);
    expect(canTransitionCourseEnrolment("ENROLLED", "WITHDRAWN")).toBe(true);
    expect(canTransitionCourseEnrolment("COMPLETED", "ENROLLED")).toBe(false);
  });
  it("slugifies program names", () => {
    expect(slugify("Primary Science 101!")).toBe("primary-science-101");
  });
});

describe("catalog RBAC", () => {
  it("lets staff manage and students enrol", () => {
    expect(canManageCourses("teacher")).toBe(true);
    expect(canManageCourses("student")).toBe(false);
    expect(canEnrolInCourse("student")).toBe(true);
    expect(canEnrolInCourse("parent")).toBe(false);
  });
});
