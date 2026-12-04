import { describe, it, expect } from "vitest";
import { LIMITS, normalizeCommand } from "./doorsPanel.js";

describe("normalizeCommand", () => {
  it.each(["clear", "restore", "search", "createDoors"])("accepts the plain command %s", (type) => {
    expect(normalizeCommand({ type })).toEqual({ type });
  });
  it("accepts the door and remove modes only", () => {
    expect(normalizeCommand({ type: "mode", mode: "door" })).toEqual({ type: "mode", mode: "door" });
    expect(normalizeCommand({ type: "mode", mode: "remove" })).toEqual({ type: "mode", mode: "remove" });
    expect(normalizeCommand({ type: "mode", mode: "pick" })).toBeNull();
  });
  it("accepts the two kinds only", () => {
    expect(normalizeCommand({ type: "doorKind", kind: "window" })).toEqual({ type: "doorKind", kind: "window" });
    expect(normalizeCommand({ type: "doorKind", kind: "wall" })).toBeNull();
  });
  it("keeps similarity inside its range with clean decimals", () => {
    expect(normalizeCommand({ type: "set", key: "similarity", value: 0.82 }).value).toBe(0.82);
    expect(normalizeCommand({ type: "set", key: "similarity", value: 5 }).value).toBe(LIMITS.similarity.max);
    expect(normalizeCommand({ type: "set", key: "similarity", value: 0.1 }).value).toBe(LIMITS.similarity.min);
  });
  it("rejects wall commands, unknown keys, non-numeric values and junk", () => {
    expect(normalizeCommand({ type: "auto" })).toBeNull();
    expect(normalizeCommand({ type: "set", key: "tolerance", value: 7 })).toBeNull();
    expect(normalizeCommand({ type: "set", key: "similarity", value: "0.8" })).toBeNull();
    expect(normalizeCommand({ type: "set", key: "similarity", value: NaN })).toBeNull();
    expect(normalizeCommand(null)).toBeNull();
    expect(normalizeCommand("clear")).toBeNull();
  });
});
