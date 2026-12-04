import { describe, it, expect } from "vitest";
import { greyOf, crop, doorLine, nearestWallFor } from "./doorMatch.js";

describe("image helpers", () => {
  it("greyOf weighs the channels like luminance", () => {
    const grey = greyOf({ data: Uint8ClampedArray.from([255, 0, 0, 255, 0, 255, 0, 255]), width: 2, height: 1 });
    expect(grey.data[0]).toBeCloseTo(76.245, 2);
    expect(grey.data[1]).toBeCloseTo(149.685, 2);
  });
  it("crop takes a window", () => {
    const piece = crop({ data: Float32Array.from([1, 2, 3, 4, 5, 6, 7, 8, 9]), width: 3, height: 3 }, 1, 1, 2, 2);
    expect(Array.from(piece.data)).toEqual([5, 6, 8, 9]);
  });
});

describe("doorLine (CA29)", () => {
  it("runs along the longer side through the centre, with that length", () => {
    const line = doorLine([{ x: 0, y: 0 }, { x: 100, y: 0 }, { x: 100, y: 20 }, { x: 0, y: 20 }]);
    expect(line).toEqual({ from: { x: 0, y: 10 }, to: { x: 100, y: 10 } });
  });
  it("follows a vertical rectangle", () => {
    const line = doorLine([{ x: 0, y: 0 }, { x: 20, y: 0 }, { x: 20, y: 100 }, { x: 0, y: 100 }]);
    expect(line).toEqual({ from: { x: 10, y: 0 }, to: { x: 10, y: 100 } });
  });
});

describe("nearestWallFor (CA29)", () => {
  const door = { from: { x: 40, y: 10 }, to: { x: 60, y: 10 } };
  const wall = { id: "w", from: { x: 0, y: 10 }, to: { x: 100, y: 10 } };
  it("finds a parallel wall under the door and the stretch it covers", () => {
    const hit = nearestWallFor(door, [wall], 5);
    expect(hit.segment).toBe(wall);
    expect(hit.t0).toBeCloseTo(0.4);
    expect(hit.t1).toBeCloseTo(0.6);
  });
  it("ignores a wall that is far, or not parallel", () => {
    expect(nearestWallFor(door, [{ ...wall, from: { x: 0, y: 40 }, to: { x: 100, y: 40 } }], 5)).toBeNull();
    expect(nearestWallFor(door, [{ id: "v", from: { x: 50, y: -40 }, to: { x: 50, y: 60 } }], 5)).toBeNull();
  });
  it("clamps the stretch to the wall", () => {
    const hit = nearestWallFor({ from: { x: 90, y: 10 }, to: { x: 120, y: 10 } }, [wall], 5);
    expect(hit.t1).toBe(1);
  });
});


import { planDoors } from "./doorMatch.js";

describe("planDoors (CA45: few requests)", () => {
  const options = { kind: "door", minLength: 20, minStub: 5, tolerance: 8 };
  const line = (x0, x1, y = 0) => ({ from: { x: x0, y }, to: { x: x1, y } });
  const wall = { id: "w1", from: { x: 0, y: 0 }, to: { x: 300, y: 0 } };
  const ofKind = (plan, kind) => plan.add.filter((piece) => piece.kind === kind);

  it("a door with no wall under it is added on its own", () => {
    const plan = planDoors([line(40, 100)], [], options);
    expect(plan).toEqual({ add: [{ from: { x: 40, y: 0 }, to: { x: 100, y: 0 }, kind: "door" }], remove: [], skipped: 0 });
  });
  it("a door on a wall replaces it with rest, door, rest", () => {
    const plan = planDoors([line(100, 160)], [wall], options);
    expect(plan.remove).toEqual(["w1"]);
    expect(ofKind(plan, "door")).toHaveLength(1);
    expect(ofKind(plan, "wall")).toHaveLength(2);
  });
  it("two doors on the same wall remove it once and leave three wall pieces", () => {
    const plan = planDoors([line(50, 90), line(200, 250)], [wall], options);
    expect(plan.remove).toEqual(["w1"]);
    expect(ofKind(plan, "door")).toHaveLength(2);
    expect(ofKind(plan, "wall")).toHaveLength(3);
    expect(plan.skipped).toBe(0);
  });
  it("a door covering the whole wall leaves no wall pieces", () => {
    const plan = planDoors([line(0, 300)], [wall], options);
    expect(plan.remove).toEqual(["w1"]);
    expect(ofKind(plan, "wall")).toHaveLength(0);
  });
  it("skips a door that is too short", () => {
    const plan = planDoors([line(40, 50)], [], options);
    expect(plan.add).toEqual([]);
    expect(plan.skipped).toBe(1);
  });
  it("skips a door that hangs mostly off the end of the wall", () => {
    const plan = planDoors([line(290, 350)], [wall], options);
    expect(plan).toEqual({ add: [], remove: [], skipped: 1 });
  });
  it("uses the window kind when asked", () => {
    expect(planDoors([line(40, 100)], [], { ...options, kind: "window" }).add[0].kind).toBe("window");
  });
});
