import { describe, it, expect } from "vitest";
import { cellCenter, isBrokenCampfire, clipSegment, planErase, rectangleSegments, circleSegments, snapPoint, snapToEnds, joinWall, nearestSegment, carveSegment, isLongEnough, segmentsOfKind } from "./wallTool.js";
import { LIGHT_KEY, Kind } from "./light.js";

const GRID = { dpi: 100 };
const A = { x: 0, y: 0 };
const B = { x: 400, y: 0 };

describe("snapPoint (CA1)", () => {
  it("moves to the nearest half cell (CA-A1)", () => expect(snapPoint({ x: 130, y: 260 }, GRID, false)).toEqual({ x: 150, y: 250 }));
  it("keeps the point when drawing free (Shift)", () => expect(snapPoint({ x: 130, y: 260 }, GRID, true)).toEqual({ x: 130, y: 260 }));
});

describe("isLongEnough (CA2)", () => {
  it("accepts a segment of at least the minimum", () => expect(isLongEnough(A, { x: 50, y: 0 }, 50)).toBe(true));
  it("rejects a shorter one", () => expect(isLongEnough(A, { x: 49, y: 0 }, 50)).toBe(false));
  it("measures diagonals", () => expect(isLongEnough(A, { x: 30, y: 40 }, 50)).toBe(true));
});

describe("segmentsOfKind", () => {
  const line = (id, marker, over = {}) => ({
    id, type: "LINE", position: { x: 0, y: 0 }, rotation: 0, scale: { x: 1, y: 1 }, startPosition: A, endPosition: B, metadata: { [LIGHT_KEY]: marker }, ...over,
  });
  it("returns only the lines of that kind", () => {
    const items = [line("w1", { kind: Kind.WALL }), line("d1", { kind: Kind.DOOR }), { id: "x", type: "IMAGE", metadata: {} }];
    expect(segmentsOfKind(items, Kind.WALL)).toEqual([{ id: "w1", from: A, to: B }]);
  });
  it("ignores markers that are invalid", () => {
    expect(segmentsOfKind([line("bad", { kind: "tree" })], Kind.WALL)).toEqual([]);
  });
});

describe("nearestSegment (CA3, CA6)", () => {
  const segments = [{ id: "a", from: A, to: B }, { id: "b", from: { x: 0, y: 300 }, to: { x: 400, y: 300 } }];
  it("finds the segment under the pointer and where along it", () => {
    const hit = nearestSegment({ x: 100, y: 10 }, segments, 20);
    expect(hit.segment.id).toBe("a");
    expect(hit.t).toBeCloseTo(0.25);
  });
  it("picks the closer of two", () => expect(nearestSegment({ x: 100, y: 280 }, segments, 40).segment.id).toBe("b"));
  it("returns null when nothing is within the tolerance", () => expect(nearestSegment({ x: 100, y: 150 }, segments, 20)).toBeNull());
  it("clamps t at the ends", () => {
    expect(nearestSegment({ x: -5, y: 0 }, segments, 20).t).toBe(0);
    expect(nearestSegment({ x: 410, y: 0 }, segments, 20).t).toBe(1);
  });
  it("returns null without segments", () => expect(nearestSegment({ x: 0, y: 0 }, [], 20)).toBeNull());
});

describe("carveSegment (CA3, CA4)", () => {
  const roles = (pieces) => pieces.map((p) => p.role);
  it("splits a wall into rest, span, rest", () => {
    const pieces = carveSegment(A, B, 0.25, 0.5);
    expect(roles(pieces)).toEqual(["rest", "span", "rest"]);
    expect(pieces[0]).toMatchObject({ from: A, to: { x: 100, y: 0 } });
    expect(pieces[1]).toMatchObject({ from: { x: 100, y: 0 }, to: { x: 200, y: 0 } });
    expect(pieces[2]).toMatchObject({ from: { x: 200, y: 0 }, to: B });
  });
  it("accepts the ends in either order", () => expect(carveSegment(A, B, 0.5, 0.25)).toEqual(carveSegment(A, B, 0.25, 0.5)));
  it("leaves 2 pieces when the span starts at the end", () => expect(roles(carveSegment(A, B, 0, 0.5))).toEqual(["span", "rest"]));
  it("leaves 2 pieces when the span ends at the other end", () => expect(roles(carveSegment(A, B, 0.5, 1))).toEqual(["rest", "span"]));
  it("turns the whole wall into the span", () => expect(roles(carveSegment(A, B, 0, 1))).toEqual(["span"]));
  it("absorbs a leftover shorter than the minimum into the span", () => {
    const pieces = carveSegment(A, B, 0.05, 0.5, 50);
    expect(roles(pieces)).toEqual(["span", "rest"]);
    expect(pieces[0].from).toEqual(A);
  });
  it("never produces a zero-length piece", () => {
    carveSegment(A, B, 0.2, 0.7).forEach(({ from, to }) => expect(isLongEnough(from, to, 1)).toBe(true));
  });
});

const seg = (id, from, to) => ({ id, from, to });

describe("snapToEnds (CA-A2)", () => {
  const walls = [seg("a", { x: 0, y: 0 }, { x: 100, y: 0 })];
  it("jumps to a wall end within the tolerance", () => expect(snapToEnds({ x: 104, y: 3 }, walls, 10)).toEqual({ x: 100, y: 0 }));
  it("keeps the point when no end is near", () => expect(snapToEnds({ x: 50, y: 3 }, walls, 10)).toEqual({ x: 50, y: 3 }));
});

describe("joinWall (CA-A3, CA-A4)", () => {
  it("merges a wall with one that continues it in a line", () => {
    const result = joinWall(seg("new", { x: 100, y: 0 }, { x: 200, y: 0 }), [seg("a", { x: 0, y: 0 }, { x: 100, y: 0 })], 2);
    expect([result.wall.from.x, result.wall.to.x].sort((x, y) => x - y)).toEqual([0, 200]);
    expect(result.absorbed).toEqual(["a"]);
  });
  it("merges three lines into one, on either end", () => {
    const others = [seg("a", { x: 0, y: 0 }, { x: 100, y: 0 }), seg("c", { x: 300, y: 0 }, { x: 200, y: 0 })];
    const result = joinWall(seg("b", { x: 100, y: 0 }, { x: 200, y: 0 }), others, 2);
    expect(result.absorbed.sort()).toEqual(["a", "c"]);
    expect([result.wall.from.x, result.wall.to.x].sort((x, y) => x - y)).toEqual([0, 300]);
  });
  it("does not merge a corner", () => {
    const result = joinWall(seg("new", { x: 100, y: 0 }, { x: 100, y: 100 }), [seg("a", { x: 0, y: 0 }, { x: 100, y: 0 })], 2);
    expect(result.absorbed).toEqual([]);
  });
  it("does not merge walls that only touch back over each other or do not touch", () => {
    expect(joinWall(seg("new", { x: 100, y: 0 }, { x: 50, y: 0 }), [seg("a", { x: 0, y: 0 }, { x: 100, y: 0 })], 2).absorbed).toEqual([]);
    expect(joinWall(seg("new", { x: 150, y: 0 }, { x: 200, y: 0 }), [seg("a", { x: 0, y: 0 }, { x: 100, y: 0 })], 2).absorbed).toEqual([]);
  });
});

describe("rectangleSegments (CA-F2)", () => {
  it("makes four closed sides from two opposite corners", () => {
    const sides = rectangleSegments({ x: 0, y: 0 }, { x: 200, y: 100 }, 25);
    expect(sides).toHaveLength(4);
    sides.forEach((side, i) => expect(side.to).toEqual(sides[(i + 1) % 4].from));
    expect(sides[0].from).toEqual({ x: 0, y: 0 });
  });
  it("works dragging up and to the left", () => {
    expect(rectangleSegments({ x: 200, y: 100 }, { x: 0, y: 0 }, 25)).toHaveLength(4);
  });
  it("makes nothing when a side is shorter than the minimum", () => {
    expect(rectangleSegments({ x: 0, y: 0 }, { x: 200, y: 10 }, 25)).toEqual([]);
  });
});

describe("circleSegments (CA-F3)", () => {
  const center = { x: 0, y: 0 };
  it("makes a closed polygon whose vertices sit on the radius, the first one at the pointer", () => {
    const sides = circleSegments(center, { x: 100, y: 0 }, 100);
    expect(sides[0].from).toEqual({ x: 100, y: 0 });
    sides.forEach((side, i) => {
      expect(Math.hypot(side.from.x, side.from.y)).toBeCloseTo(100);
      expect(side.to).toEqual(sides[(i + 1) % sides.length].from);
    });
  });
  it("uses at least 12 and at most 48 sides", () => {
    expect(circleSegments(center, { x: 30, y: 0 }, 100)).toHaveLength(12);
    expect(circleSegments(center, { x: 5000, y: 0 }, 100)).toHaveLength(48);
  });
  it("makes nothing when the radius is under the minimum", () => {
    expect(circleSegments(center, { x: 10, y: 0 }, 100)).toEqual([]);
  });
});

describe("clipSegment (CA-E2, CA-E3)", () => {
  const rect = { x0: 40, y0: -10, x1: 60, y1: 10 };
  const line = (x0, x1) => [{ x: x0, y: 0 }, { x: x1, y: 0 }];
  it("keeps the outside of a line crossed by the rectangle", () => {
    expect(clipSegment(...line(0, 100), rect, 5).pieces).toEqual([{ from: { x: 0, y: 0 }, to: { x: 40, y: 0 } }, { from: { x: 60, y: 0 }, to: { x: 100, y: 0 } }]);
  });
  it("keeps one piece when the rectangle covers an end", () => {
    expect(clipSegment(...line(0, 50), rect, 5).pieces).toEqual([{ from: { x: 0, y: 0 }, to: { x: 40, y: 0 } }]);
  });
  it("deletes a line entirely inside", () => expect(clipSegment(...line(45, 55), rect, 5).pieces).toEqual([]));
  it("leaves lines outside or only touching the edge alone", () => {
    expect(clipSegment(...line(0, 30), rect, 5)).toBeNull();
    expect(clipSegment({ x: 40, y: 10 }, { x: 40, y: 50 }, rect, 5)).toBeNull();
  });
  it("works on diagonals and vertical lines", () => {
    const [piece] = clipSegment({ x: 50, y: -50 }, { x: 50, y: 0 }, rect, 5).pieces;
    expect(piece).toEqual({ from: { x: 50, y: -50 }, to: { x: 50, y: -10 } });
  });
  it("drops a leftover shorter than the minimum", () => {
    expect(clipSegment(...line(38, 100), rect, 5).pieces).toEqual([{ from: { x: 60, y: 0 }, to: { x: 100, y: 0 } }]);
  });
});

describe("planErase (CA-E3, CA-E4)", () => {
  const rect = { x0: 40, y0: -10, x1: 60, y1: 10 };
  const marker = { kind: "door", open: true };
  it("adds the pieces with the same marker and removes only the touched lines", () => {
    const segments = [{ id: "cut", from: { x: 0, y: 0 }, to: { x: 100, y: 0 }, marker }, { id: "far", from: { x: 0, y: 50 }, to: { x: 100, y: 50 }, marker }];
    const plan = planErase(segments, rect, 5);
    expect(plan.remove).toEqual(["cut"]);
    expect(plan.add).toHaveLength(2);
    plan.add.forEach((piece) => expect(piece.marker).toEqual(marker));
  });
});

describe("cellCenter (CA-L1)", () => {
  it("returns the middle of the cell under the point", () => expect(cellCenter({ x: 130, y: 260 }, GRID)).toEqual({ x: 150, y: 250 }));
  it("keeps the point when free (Shift)", () => expect(cellCenter({ x: 130, y: 260 }, GRID, true)).toEqual({ x: 130, y: 260 }));
});

describe("isBrokenCampfire", () => {
  const campfire = (url) => ({ type: "IMAGE", name: "Campfire", image: { url } });
  it("flags a campfire whose image address is only a path (created by an old build)", () => expect(isBrokenCampfire(campfire("/OwlDnD/campfire.png"))).toBe(true));
  it("accepts a full address", () => expect(isBrokenCampfire(campfire("http://localhost:5173/OwlDnD/campfire.png"))).toBe(false));
  it("ignores other items", () => expect(isBrokenCampfire({ type: "IMAGE", name: "Goblin", image: { url: "/x.png" } })).toBe(false));
});
