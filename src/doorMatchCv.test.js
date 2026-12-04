import { describe, it, expect, beforeAll } from "vitest";
import { createRequire } from "node:module";
import { findMatches } from "./doorMatchCv.js";

// The package exports a promise, which Vitest's dynamic import cannot await; plain require works in Node.
const loadCv = () => createRequire(import.meta.url)("@techstark/opencv-js");
let cv;
beforeAll(async () => {
  cv = await loadCv();
}, 60000);

// deterministic pseudo-random numbers, so the tests are repeatable
const random = (seed) => () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 2 ** 32);
const textured = (width, height, seed, base = 128, amplitude = 2) => {
  const next = random(seed);
  return { data: Float32Array.from({ length: width * height }, () => base + (next() - 0.5) * amplitude * 2), width, height };
};
// a smooth, asymmetric picture: like a drawn door it survives resampling at odd angles
const smooth = (w, h) => ({ data: Float32Array.from({ length: w * h }, (_, i) => 60 + 120 * Math.sin(((i % w) / w) * 5) * Math.cos((Math.floor(i / w) / h) * 4 + 1) + (i % 7) * 6), width: w, height: h });
const rotate90 = ({ data, width, height }) => {
  const out = new Float32Array(data.length);
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) out[x * height + (height - 1 - y)] = data[y * width + x];
  return { data: out, width: height, height: width };
};
const mirror = ({ data, width, height }) => {
  const out = new Float32Array(data.length);
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) out[y * width + (width - 1 - x)] = data[y * width + x];
  return { data: out, width, height };
};
// bilinear rotation, clockwise on screen, with a mask of the pixels that come from the original
const rotateBy = ({ data, width, height }, angle) => {
  const [cos, sin] = [Math.cos(angle), Math.sin(angle)];
  const [nw, nh] = [Math.ceil(Math.abs(width * cos) + Math.abs(height * sin) - 1e-9), Math.ceil(Math.abs(width * sin) + Math.abs(height * cos) - 1e-9)];
  const [out, mask] = [new Float32Array(nw * nh), new Uint8Array(nw * nh)];
  for (let y = 0; y < nh; y++) {
    for (let x = 0; x < nw; x++) {
      const [dx, dy] = [x - (nw - 1) / 2, y - (nh - 1) / 2];
      const [sx, sy] = [dx * cos + dy * sin + (width - 1) / 2, -dx * sin + dy * cos + (height - 1) / 2];
      if (sx < 0 || sy < 0 || sx > width - 1 || sy > height - 1) continue;
      const [x0, y0] = [Math.min(width - 2, Math.floor(sx)), Math.min(height - 2, Math.floor(sy))];
      const [fx, fy] = [sx - x0, sy - y0];
      const top = data[y0 * width + x0] * (1 - fx) + data[y0 * width + x0 + 1] * fx;
      const bottom = data[(y0 + 1) * width + x0] * (1 - fx) + data[(y0 + 1) * width + x0 + 1] * fx;
      out[y * nw + x] = top * (1 - fy) + bottom * fy;
      mask[y * nw + x] = 1;
    }
  }
  return { data: out, width: nw, height: nh, mask };
};
const paste = (image, piece, x0, y0) => {
  for (let y = 0; y < piece.height; y++) for (let x = 0; x < piece.width; x++) if (!piece.mask || piece.mask[y * piece.width + x]) image.data[(y0 + y) * image.width + x0 + x] = piece.data[y * piece.width + x];
};
const pasteCentered = (image, piece, cx, cy) => paste(image, piece, Math.round(cx - piece.width / 2), Math.round(cy - piece.height / 2));
const at = (hits, cx, cy) => hits.find((hit) => Math.abs(hit.x + hit.w / 2 - cx) <= 3 && Math.abs(hit.y + hit.h / 2 - cy) <= 3);
const longSideAngle = (corners) => {
  const [a, b, , d] = corners;
  const [e1, e2] = [{ x: b.x - a.x, y: b.y - a.y }, { x: d.x - a.x, y: d.y - a.y }];
  const long = Math.hypot(e1.x, e1.y) >= Math.hypot(e2.x, e2.y) ? e1 : e2;
  return ((((Math.atan2(long.y, long.x) * 180) / Math.PI) % 180) + 180) % 180;
};
const options = { threshold: 0.8 };

describe("findMatches with OpenCV (CA27, CA28, CA37, CA41)", () => {
  it("finds exact copies, also turned and mirrored", () => {
    const door = smooth(24, 10);
    const map = textured(120, 120, 1);
    paste(map, door, 5, 5);
    paste(map, rotate90(door), 60, 10);
    paste(map, rotate90(rotate90(door)), 10, 70);
    paste(map, mirror(door), 70, 80);
    const hits = findMatches(cv, map, door, options);
    expect(hits).toHaveLength(4);
    [[17, 10], [65, 22], [22, 75], [82, 85]].forEach(([cx, cy]) => expect(at(hits, cx, cy)).toBeTruthy());
  });
  it("finds nothing where the sample does not occur", () => {
    expect(findMatches(cv, textured(100, 100, 2), smooth(24, 10), options)).toEqual([]);
  });
  it("tolerates light noise", () => {
    const door = smooth(24, 10);
    const map = textured(100, 100, 3);
    paste(map, { ...door, data: door.data.map((v, i) => v + ((i * 7) % 5) - 2) }, 30, 30);
    expect(at(findMatches(cv, map, door, options), 42, 35)).toBeTruthy();
  });
  it("reports each place once", () => {
    const door = smooth(24, 10);
    const map = textured(100, 100, 4);
    paste(map, door, 30, 30);
    expect(findMatches(cv, map, door, options)).toHaveLength(1);
  });
  it("finds copies turned 30 and 45 degrees and reports their direction", () => {
    const door = smooth(30, 10);
    const map = textured(160, 160, 5);
    pasteCentered(map, rotateBy(door, (30 * Math.PI) / 180), 40, 45);
    pasteCentered(map, rotateBy(door, (45 * Math.PI) / 180), 110, 105);
    const hits = findMatches(cv, map, door, options);
    expect(at(hits, 40, 45)).toBeTruthy();
    expect(at(hits, 110, 105)).toBeTruthy();
    expect(Math.abs(longSideAngle(at(hits, 40, 45).corners) - 30)).toBeLessThanOrEqual(2);
    expect(Math.abs(longSideAngle(at(hits, 110, 105).corners) - 45)).toBeLessThanOrEqual(2);
  });
  it("gives a straight hit its rectangle as corners", () => {
    const door = smooth(24, 10);
    const map = textured(80, 80, 6);
    paste(map, door, 20, 30);
    const [hit] = findMatches(cv, map, door, options);
    expect(hit.corners).toHaveLength(4);
    expect(Math.min(...hit.corners.map((p) => p.x))).toBeCloseTo(20, 0);
    expect(Math.min(...hit.corners.map((p) => p.y))).toBeCloseTo(30, 0);
  });
  it("returns nothing for a sample that is too small", () => {
    expect(findMatches(cv, textured(50, 50, 7), { data: new Float32Array(9), width: 3, height: 3 }, options)).toEqual([]);
  });
});

describe("memory (CA42)", () => {
  it("frees the Mats it creates even when OpenCV throws", () => {
    const created = [];
    const tracked = new Proxy(cv, {
      get(target, key) {
        if (key === "Mat") return new Proxy(target.Mat, { construct: (Mat, args) => (created.push(Reflect.construct(Mat, args)), created.at(-1)) });
        if (key === "matchTemplate") return () => { throw new Error("boom"); };
        return target[key];
      },
    });
    expect(() => findMatches(tracked, textured(60, 60, 8), smooth(20, 8), options)).toThrow("boom");
    expect(created.length).toBeGreaterThan(0);
    expect(created.every((mat) => mat.isDeleted())).toBe(true);
  });
});
