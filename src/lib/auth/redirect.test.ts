import { describe, expect, it } from "vitest";
import { authCallbackUrl, safeNextPath, volunteerNumber } from "./redirect";

describe("safeNextPath", () => {
  it("keeps same-site paths and strips the locale", () => {
    expect(safeNextPath("/add")).toBe("/add");
    expect(safeNextPath("/tr/add")).toBe("/add");
    expect(safeNextPath("/pt-BR")).toBe("/");
    expect(safeNextPath("/pt-BR/add")).toBe("/add");
    expect(safeNextPath("/fr")).toBe("/");
    expect(safeNextPath("/profile?tab=places")).toBe("/profile?tab=places");
  });

  it("rejects anything that could leave the site", () => {
    expect(safeNextPath("https://evil.example")).toBe("/");
    expect(safeNextPath("//evil.example/path")).toBe("/");
    expect(safeNextPath("/\\evil.example")).toBe("/");
    expect(safeNextPath(null)).toBe("/");
    expect(safeNextPath("")).toBe("/");
  });
});

describe("authCallbackUrl", () => {
  it("points to the localized callback and carries next", () => {
    expect(
      authCallbackUrl("http://localhost:3000", "pt-BR", "/pt-BR/add"),
    ).toBe("http://localhost:3000/pt-BR/auth/callback?next=%2Fadd");
    expect(authCallbackUrl("https://em-itabira.example", "fr", "/")).toBe(
      "https://em-itabira.example/fr/auth/callback",
    );
  });
});

describe("volunteerNumber", () => {
  it("is stable and four digits long", () => {
    expect(volunteerNumber("11111111-1111-4111-8111-111111111234")).toBe(
      "1234",
    );
    expect(volunteerNumber("aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeee7")).toBe(
      "0487",
    );
    expect(volunteerNumber("abcdef")).toBe("0000");
  });
});
