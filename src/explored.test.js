import { describe, it, expect } from "vitest";
import { EXPLORED_KEY, MAX_POINTS, isExplorer, rememberVisits, exploredDescriptors } from "./explored.js";
import { LIGHT_KEY, Kind, feetToScene } from "./light.js";

const GRID = { dpi: 100, feetPerCell: 5 };
const token = (over = {}) => ({ id: "t", layer: "CHARACTER", position: { x: 0, y: 0 }, metadata: { [LIGHT_KEY]: { kind: Kind.LIGHT, bright: 20, dim: 40 } }, ...over });

describe("isExplorer (CA-X1)", () => {
  it("accepts a character token that carries a light", () => expect(isExplorer(token())).toBe(true));
  it("rejects monsters (tokens with their own hit points)", () => expect(isExplorer(token({ metadata: { [LIGHT_KEY]: { kind: Kind.LIGHT, bright: 20, dim: 40 }, "owldnd/hp": { current: 5, temp: 0 } } }))).toBe(false));
  it("rejects a light on a prop, a token without light and a wall marker", () => {
    expect(isExplorer(token({ layer: "PROP" }))).toBe(false);
    expect(isExplorer(token({ metadata: {} }))).toBe(false);
    expect(isExplorer(token({ metadata: { [LIGHT_KEY]: { kind: Kind.WALL } } }))).toBe(false);
  });
});

describe("rememberVisits (CA-X3)", () => {
  const visit = (x, y, r = 40) => ({ x, y, r });
  it("stores a first visit, rounded", () => expect(rememberVisits([], [visit(10.4, 20.6)], GRID)).toEqual({ points: [{ x: 10, y: 21, r: 40 }], full: false }));
  it("ignores a visit close to a point of the same radius", () => {
    const { points } = rememberVisits([{ x: 0, y: 0, r: 40 }], [visit(50, 0)], GRID);
    expect(points).toHaveLength(1);
  });
  it("adds a visit farther than half the radius", () => {
    const half = feetToScene(40, GRID) / 2;
    expect(rememberVisits([{ x: 0, y: 0, r: 40 }], [visit(half + 5, 0)], GRID).points).toHaveLength(2);
  });
  it("adds a visit with a bigger radius even when close", () => {
    expect(rememberVisits([{ x: 0, y: 0, r: 10 }], [visit(5, 0, 40)], GRID).points).toHaveLength(2);
  });
  it("stops at the limit and says so", () => {
    const points = Array.from({ length: MAX_POINTS }, (_, i) => ({ x: i * 10000, y: 0, r: 5 }));
    expect(rememberVisits(points, [visit(-99999, 0)], GRID)).toEqual({ points, full: true });
  });
  it("dedupes visits within the same call", () => {
    expect(rememberVisits([], [visit(0, 0), visit(10, 0)], GRID).points).toHaveLength(1);
  });
});

describe("exploredDescriptors (CA-X4)", () => {
  const points = [{ x: 100, y: 200, r: 40 }];
  it("makes an auxiliary light per point, sized in scene pixels, with a stable id", () => {
    const [light] = exploredDescriptors(points, GRID);
    expect(light).toMatchObject({ type: "LIGHT", lightType: "AUXILIARY", position: { x: 100, y: 200 }, attenuationRadius: 800 });
    expect(exploredDescriptors(points, GRID)[0].id).toBe(light.id);
    expect(light.attachedTo).toBeUndefined();
  });
  it("has distinct ids for distinct points", () => {
    const ids = exploredDescriptors([...points, { x: 300, y: 200, r: 40 }], GRID).map((l) => l.id);
    expect(new Set(ids).size).toBe(2);
  });
});

it("EXPLORED_KEY is namespaced", () => expect(EXPLORED_KEY).toBe("owldnd/explored"));
