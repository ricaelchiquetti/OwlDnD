import { describe, it, expect } from "vitest";
import { mapTransform } from "./mapTransform.js";

const item = { position: { x: 100, y: 50 }, scale: { x: 2, y: 2 }, rotation: 90, grid: { dpi: 150, offset: { x: 10, y: 20 } } };

describe("mapTransform", () => {
  it("maps the grid offset pixel to the item position", () => {
    expect(mapTransform(item, 150).toScene({ x: 10, y: 20 })).toEqual({ x: 100, y: 50 });
  });
  it("applies scale and rotation", () => {
    const { x, y } = mapTransform(item, 150).toScene({ x: 11, y: 20 });
    expect(x).toBeCloseTo(100);
    expect(y).toBeCloseTo(52);
  });
  it("round-trips toScene and toImage", () => {
    const { toScene, toImage } = mapTransform(item, 300);
    const back = toImage(toScene({ x: 37, y: 91 }));
    expect(back.x).toBeCloseTo(37);
    expect(back.y).toBeCloseTo(91);
  });
});
