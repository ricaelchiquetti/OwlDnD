import { describe, it, expect } from "vitest";
import { LIGHT_KEY, DOOR_HANDLE_KEY,  pressedDoorIds, Kind, LIGHT_PRESETS, readMarker, feetToScene, linePoints, toggleDoor, styleFor, deriveLocalItems, diffLocalItems, localId } from "./light.js";

const GRID = { dpi: 150, feetPerCell: 5 };
const line = (id, marker, over = {}) => ({
  id,
  type: "LINE",
  position: { x: 0, y: 0 },
  rotation: 0,
  scale: { x: 1, y: 1 },
  startPosition: { x: 0, y: 0 },
  endPosition: { x: 300, y: 0 },
  metadata: { [LIGHT_KEY]: marker },
  ...over,
});
const lamp = (id, marker, over = {}) => ({ id, type: "IMAGE", position: { x: 100, y: 200 }, metadata: { [LIGHT_KEY]: marker }, ...over });

describe("readMarker (CA8)", () => {
  it("defaults a door to closed", () => {
    expect(readMarker(line("a", { kind: Kind.DOOR }))).toEqual({ kind: Kind.DOOR, open: false });
  });
  it("ignores a floor left over from an older marker", () => {
    expect(readMarker(line("a", { kind: Kind.WALL, floor: 3 }))).toEqual({ kind: Kind.WALL });
  });
  it("returns null when there is no marker", () => expect(readMarker({ id: "x", metadata: {} })).toBeNull());
  it.each([[{ kind: "tree" }], [{}], [{ kind: 5 }]])("rejects %j", (marker) => {
    expect(readMarker(line("a", marker))).toBeNull();
  });
  it.each([[{ bright: -1, dim: 10 }], [{ bright: "x", dim: 10 }], [{ bright: 5, dim: 0 }], [{ bright: 30, dim: 10 }], [{}]])("rejects the light %j", (light) => {
    expect(readMarker(lamp("a", { kind: Kind.LIGHT, ...light }))).toBeNull();
  });
  it("accepts a light", () => {
    expect(readMarker(lamp("a", { kind: Kind.LIGHT, ...LIGHT_PRESETS.torch }))).toEqual({ kind: Kind.LIGHT, bright: 20, dim: 40 });
  });
});

describe("feetToScene (CA4)", () => {
  it("converts feet to pixels through the grid", () => expect(feetToScene(40, GRID)).toBe(1200));
  it("follows a different feet-per-cell scale", () => expect(feetToScene(10, { dpi: 100, feetPerCell: 10 })).toBe(100));
});

describe("linePoints", () => {
  it("adds the item position", () => {
    const item = line("a", {}, { position: { x: 50, y: 20 } });
    expect(linePoints(item)).toEqual([{ x: 50, y: 20 }, { x: 350, y: 20 }]);
  });
  it("applies scale", () => {
    const item = line("a", {}, { scale: { x: 2, y: 2 } });
    expect(linePoints(item)[1]).toEqual({ x: 600, y: 0 });
  });
  it("applies rotation in degrees", () => {
    const [, end] = linePoints(line("a", {}, { rotation: 90 }));
    expect(end.x).toBeCloseTo(0);
    expect(end.y).toBeCloseTo(300);
  });
});

describe("toggleDoor (CA2)", () => {
  it("flips a door", () => {
    expect(toggleDoor({ kind: Kind.DOOR, open: false }).open).toBe(true);
    expect(toggleDoor({ kind: Kind.DOOR, open: true }).open).toBe(false);
  });
  it("leaves anything else alone", () => {
    const wall = { kind: Kind.WALL };
    expect(toggleDoor(wall)).toEqual(wall);
  });
});

describe("styleFor", () => {
  it("draws open and closed doors differently", () => {
    expect(styleFor({ kind: Kind.DOOR, open: true }).strokeColor).not.toBe(styleFor({ kind: Kind.DOOR, open: false }).strokeColor);
  });
  it("draws walls, doors and windows differently", () => {
    const colors = [Kind.WALL, Kind.DOOR, Kind.WINDOW].map((kind) => styleFor({ kind, open: false }).strokeColor);
    expect(new Set(colors).size).toBe(3);
  });
});

describe("deriveLocalItems", () => {
  it("CA1 a wall blocks light", () => {
    const { items } = deriveLocalItems([line("w", { kind: Kind.WALL })], GRID);
    expect(items).toEqual([{ id: localId("w"), type: "WALL", points: [{ x: 0, y: 0 }, { x: 300, y: 0 }], blocking: true, doubleSided: true }]);
  });
  it("CA2 a closed door blocks like a wall", () => {
    expect(deriveLocalItems([line("d", { kind: Kind.DOOR, open: false })], GRID).items.map((i) => i.blocking)).toEqual([true]);
  });
  it("CA2 an open door creates no wall at all, so the light passes", () => {
    expect(deriveLocalItems([line("d", { kind: Kind.DOOR, open: true })], GRID)).toEqual({ items: [], invalid: [] });
  });
  it("CA3 a window creates no wall at all, so the light passes", () => {
    expect(deriveLocalItems([line("j", { kind: Kind.WINDOW })], GRID)).toEqual({ items: [], invalid: [] });
  });
  it("CA4 a light on a prop becomes a secondary light attached to its item, sized in scene pixels", () => {
    const { items } = deriveLocalItems([lamp("t", { kind: Kind.LIGHT, ...LIGHT_PRESETS.torch })], GRID);
    expect(items).toEqual([
      { id: localId("t"), type: "LIGHT", lightType: "SECONDARY", position: { x: 100, y: 200 }, attachedTo: "t", sourceRadius: 37.5, attenuationRadius: 1200, falloff: 1 },
    ]);
  });
  it("CA4b a light carried by a character token is primary: it is that player's own vision", () => {
    const { items } = deriveLocalItems([lamp("p", { kind: Kind.LIGHT, ...LIGHT_PRESETS.torch }, { layer: "CHARACTER" })], GRID);
    expect(items[0].lightType).toBe("PRIMARY");
  });
  it("CA8 invalid markers are reported and never stop the others", () => {
    const shared = [line("bad", { kind: "tree" }), line("ok", { kind: Kind.WALL })];
    const { items, invalid } = deriveLocalItems(shared, GRID);
    expect(items.map((i) => i.id)).toEqual([localId("ok")]);
    expect(invalid).toEqual(["bad"]);
  });
  it("a wall marker on something that is not a line is reported", () => {
    const { items, invalid } = deriveLocalItems([lamp("x", { kind: Kind.WALL })], GRID);
    expect(items).toEqual([]);
    expect(invalid).toEqual(["x"]);
  });
  it("ignores items without a marker", () => {
    expect(deriveLocalItems([{ id: "p", type: "IMAGE", metadata: {} }], GRID)).toEqual({ items: [], invalid: [] });
  });
});

describe("diffLocalItems (CA6)", () => {
  const wall = (id, blocking = true) => ({ id: localId(id), type: "WALL", points: [{ x: 0, y: 0 }, { x: 10, y: 0 }], blocking, doubleSided: true });

  it("is idempotent: same state, nothing to do", () => {
    expect(diffLocalItems([wall("a")], [wall("a")])).toEqual({ add: [], update: [], remove: [] });
  });
  it("adds what is missing", () => expect(diffLocalItems([], [wall("a")]).add).toEqual([wall("a")]));
  it("removes what no longer has a shared item", () => expect(diffLocalItems([wall("a")], []).remove).toEqual([localId("a")]));
  it("updates what changed, for example a door that opened", () => {
    expect(diffLocalItems([wall("a", true)], [wall("a", false)]).update).toEqual([wall("a", false)]);
  });
});

describe("localId", () => {
  const GUID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
  it("is a valid GUID (the host refuses anything else for select, deselect and delete)", () => expect(localId("abc")).toMatch(GUID));
  it("is the same every time", () => expect(localId("abc")).toBe(localId("abc")));
  it("differs per shared item and per part", () => {
    expect(localId("abc")).not.toBe(localId("abd"));
    expect(localId("abc")).not.toBe(localId("abc", "handle"));
  });
});

describe("door handles (GM only)", () => {
  const door = (open) => line("d", { kind: Kind.DOOR, open });
  const handle = (open) => ({ id: localId("d", "handle"), type: "HANDLE", doorId: "d", open, scale: 0.5, position: { x: 150, y: -75 } });

  it("a closed door gets a handle above its middle, next to its wall", () => {
    const { items } = deriveLocalItems([door(false)], GRID, { doorHandles: true });
    expect(items.map((i) => i.type)).toEqual(["WALL", "HANDLE"]);
    expect(items[1]).toEqual(handle(false));
  });
  it("an open door keeps its handle but has no wall", () => {
    expect(deriveLocalItems([door(true)], GRID, { doorHandles: true }).items).toEqual([handle(true)]);
  });
  it("without the option there are no handles", () => {
    expect(deriveLocalItems([door(false)], GRID).items.map((i) => i.type)).toEqual(["WALL"]);
  });
  it("walls and windows get no handle", () => {
    const shared = [line("w", { kind: Kind.WALL }), line("j", { kind: Kind.WINDOW })];
    expect(deriveLocalItems(shared, GRID, { doorHandles: true }).items.map((i) => i.type)).toEqual(["WALL"]);
  });
});

describe("pressedDoorIds", () => {
  const local = (id, doorId) => ({ id, metadata: doorId ? { [DOOR_HANDLE_KEY]: { doorId, open: false, scale: 0.5 } } : {} });
  it("returns the doors whose handle is selected", () => {
    expect(pressedDoorIds([local("h1", "d1"), local("h2", "d2")], ["h2"])).toEqual(["d2"]);
  });
  it("ignores selected items that are not handles", () => expect(pressedDoorIds([local("w", null)], ["w"])).toEqual([]));
  it("returns nothing when no handle is selected", () => expect(pressedDoorIds([local("h1", "d1")], [])).toEqual([]));
});

describe("diffLocalItems with handles", () => {
  const desired = (open) => ({ id: localId("d", "handle"), type: "HANDLE", doorId: "d", open, scale: 0.5, position: { x: 150, y: -75 } });
  const current = (open) => ({ id: localId("d", "handle"), type: "IMAGE", position: { x: 150, y: -75 }, metadata: { [DOOR_HANDLE_KEY]: { doorId: "d", open, scale: 0.5 } } });
  it("leaves an unchanged handle alone", () => expect(diffLocalItems([current(false)], [desired(false)])).toEqual({ add: [], update: [], remove: [] }));
  it("updates the handle when the door opens", () => expect(diffLocalItems([current(false)], [desired(true)]).update).toEqual([desired(true)]));
  it("removes the handle when the door is gone", () => expect(diffLocalItems([current(false)], []).remove).toEqual([localId("d", "handle")]));
});
