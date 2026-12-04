// Find copies of a sample (a door or window) in a map image with OpenCV: matchTemplate at 24 angles (every 15°), normal and mirrored.
// `cv` is injected (the lazy loader in opencv.js in the app, a plain require in the tests). Images are { data: Float32Array (grey), width, height }.
import { withMats } from "./cvMats.js";

const ANGLE_STEP = 15; // degrees
const ANGLES = 24;
const MIN_SAMPLE = 4; // px
const MAX_HITS = 400;
const EPSILON = 1e-9;

function matOf(cv, own, { data, width, height }) {
  const mat = own(new cv.Mat(height, width, cv.CV_8UC1));
  mat.data.set(Uint8Array.from(data, Math.round));
  return mat;
}

// The sample turned clockwise by `angle` degrees inside a box that fits it; `mask` marks the pixels that come from the sample.
function rotated(cv, own, base, angle) {
  const [w, h, radians] = [base.cols, base.rows, (angle * Math.PI) / 180];
  const newWidth = Math.ceil(Math.abs(w * Math.cos(radians)) + Math.abs(h * Math.sin(radians)) - EPSILON);
  const newHeight = Math.ceil(Math.abs(w * Math.sin(radians)) + Math.abs(h * Math.cos(radians)) - EPSILON);
  const matrix = own(cv.getRotationMatrix2D(new cv.Point((w - 1) / 2, (h - 1) / 2), -angle, 1)); // OpenCV turns counter-clockwise
  matrix.doublePtr(0, 2)[0] += (newWidth - w) / 2;
  matrix.doublePtr(1, 2)[0] += (newHeight - h) / 2;
  const [image, mask, ones] = [own(new cv.Mat()), own(new cv.Mat()), own(cv.Mat.ones(h, w, cv.CV_8U))];
  const size = new cv.Size(newWidth, newHeight);
  cv.warpAffine(base, image, matrix, size, cv.INTER_LINEAR, cv.BORDER_CONSTANT, new cv.Scalar(0));
  cv.warpAffine(ones, mask, matrix, size, cv.INTER_NEAREST, cv.BORDER_CONSTANT, new cv.Scalar(0));
  cv.threshold(mask, mask, 0, 255, cv.THRESH_BINARY);
  return { image, mask };
}

// Local maxima above the threshold (a flat plateau of high scores must not become thousands of hits).
function peaks(result, threshold, angle, box) {
  const [{ cols, rows }, data, found] = [result, result.data32F, []];
  const score = (x, y) => (x < 0 || y < 0 || x >= cols || y >= rows ? -Infinity : 1 - data[y * cols + x]);
  for (let y = 0; y < rows; y++) {
    for (let x = 0; x < cols; x++) {
      const value = score(x, y);
      if (value < threshold) continue;
      if (value >= score(x - 1, y) && value >= score(x + 1, y) && value >= score(x, y - 1) && value >= score(x, y + 1)) found.push({ score: value, angle, x, y, ...box });
    }
  }
  return found;
}

function matchAngle(cv, image, base, angle, threshold) {
  return withMats((own) => {
    const { image: template, mask } = rotated(cv, own, base, angle);
    const result = own(new cv.Mat());
    cv.matchTemplate(image, template, result, cv.TM_SQDIFF_NORMED, mask);
    return peaks(result, threshold, angle, { w: template.cols, h: template.rows });
  });
}

function suppress(hits) {
  const kept = [];
  for (const hit of hits.sort((a, b) => b.score - a.score)) {
    const overlaps = kept.some((k) => Math.abs(k.x + k.w / 2 - hit.x - hit.w / 2) < Math.max(k.w, hit.w) / 2 && Math.abs(k.y + k.h / 2 - hit.y - hit.h / 2) < Math.max(k.h, hit.h) / 2);
    if (!overlaps) kept.push(hit);
    if (kept.length >= MAX_HITS) break;
  }
  return kept;
}

// The sample's rectangle turned by the angle it was found at, around the centre of the found box.
function cornersOf({ x, y, w, h, angle }, sample) {
  const [cx, cy, cos, sin] = [x + w / 2, y + h / 2, Math.cos((angle * Math.PI) / 180), Math.sin((angle * Math.PI) / 180)];
  return [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([u, v]) => {
    const [dx, dy] = [(u * sample.width) / 2, (v * sample.height) / 2];
    return { x: cx + dx * cos - dy * sin, y: cy + dx * sin + dy * cos };
  });
}

export function findMatches(cv, grey, template, { threshold }) {
  if (template.width < MIN_SAMPLE || template.height < MIN_SAMPLE) return [];
  return withMats((own) => {
    const [image, sample] = [matOf(cv, own, grey), matOf(cv, own, template)];
    const hits = [];
    for (const mirrored of [false, true]) {
      const base = own(new cv.Mat());
      if (mirrored) cv.flip(sample, base, 1);
      else sample.copyTo(base);
      for (let k = 0; k < ANGLES; k++) hits.push(...matchAngle(cv, image, base, k * ANGLE_STEP, threshold));
    }
    return suppress(hits).map((hit) => ({ x: hit.x, y: hit.y, w: hit.w, h: hit.h, score: hit.score, corners: cornersOf(hit, template) }));
  });
}
