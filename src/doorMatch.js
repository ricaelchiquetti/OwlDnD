// Helpers around the door search: the grey image the matcher works on, the sample crop, and turning a hit into a door on a wall.
import { carveSegment, isLongEnough } from "./wallTool.js";
const MAX_PARALLEL_ANGLE = 0.26; // rad (~15°): a wall under a door must run along it

export const greyOf = ({ data, width, height }) => {
  const out = new Float32Array(width * height);
  for (let i = 0; i < out.length; i++) out[i] = 0.299 * data[i * 4] + 0.587 * data[i * 4 + 1] + 0.114 * data[i * 4 + 2];
  return { data: out, width, height };
};

export const crop = (image, x0, y0, width, height) => {
  const out = new Float32Array(width * height);
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) out[y * width + x] = image.data[(y0 + y) * image.width + x0 + x];
  return { data: out, width, height };
};

// ---- from a hit to a door ----

const distance = (a, b) => Math.hypot(b.x - a.x, b.y - a.y);

// The door is the longer side of the rectangle, through its centre. `corners` are the 4 rectangle corners in order.
export function doorLine(corners) {
  const [a, b, c, d] = corners;
  const [first, second] = [[a, b, d, c], [b, c, a, d]]; // [start, end, start of the opposite side, end of it]
  const [from1, to1, from2, to2] = distance(a, b) >= distance(b, c) ? first : second;
  const mid = (p, q) => ({ x: (p.x + q.x) / 2, y: (p.y + q.y) / 2 });
  return { from: mid(from1, from2), to: mid(to1, to2) };
}

function projection(point, { from, to }) {
  const [dx, dy] = [to.x - from.x, to.y - from.y];
  const lengthSquared = dx * dx + dy * dy;
  const t = ((point.x - from.x) * dx + (point.y - from.y) * dy) / lengthSquared;
  return { t, away: Math.abs((point.x - from.x) * dy - (point.y - from.y) * dx) / Math.sqrt(lengthSquared) };
}

// A wall (almost parallel and within `tolerance` of the door's middle) that the door sits on, and the stretch [t0, t1] of it that the door covers.
export function nearestWallFor(line, walls, tolerance) {
  const doorAngle = Math.atan2(line.to.y - line.from.y, line.to.x - line.from.x);
  const middle = { x: (line.from.x + line.to.x) / 2, y: (line.from.y + line.to.y) / 2 };
  let best = null;
  for (const wall of walls) {
    const turn = Math.abs(Math.atan2(wall.to.y - wall.from.y, wall.to.x - wall.from.x) - doorAngle) % Math.PI;
    if (Math.min(turn, Math.PI - turn) > MAX_PARALLEL_ANGLE) continue;
    const { away } = projection(middle, wall);
    if (away > tolerance || (best && away >= best.away)) continue;
    const [start, end] = [projection(line.from, wall).t, projection(line.to, wall).t].sort((p, q) => p - q);
    const [t0, t1] = [Math.max(0, start), Math.min(1, end)];
    if (t1 > t0) best = { segment: wall, t0, t1, away };
  }
  return best && { segment: best.segment, t0: best.t0, t1: best.t1 };
}

// ---- many doors at once ----

// Turns door lines into what must change in the scene, all computed in memory: pieces to add and wall ids to remove, so the caller needs
// a handful of requests however many doors there are (Owlbear refuses a request storm). A wall already cut by a door is cut again from its pieces.
export function planDoors(lines, walls, { kind, minLength, minStub, tolerance }) {
  const add = [];
  const remove = [];
  let skipped = 0;
  let standing = walls.map((wall) => ({ ...wall, piece: null })); // piece = the entry in `add` that stands for a not-yet-created wall
  for (const line of lines) {
    if (!isLongEnough(line.from, line.to, minLength)) {
      skipped += 1;
      continue;
    }
    const under = nearestWallFor(line, standing, tolerance);
    if (!under) {
      add.push({ from: line.from, to: line.to, kind });
      continue;
    }
    const { segment } = under;
    if ((under.t1 - under.t0) * Math.hypot(segment.to.x - segment.from.x, segment.to.y - segment.from.y) < minLength) {
      skipped += 1; // the door hangs mostly off the wall's end
      continue;
    }
    const pieces = carveSegment(segment.from, segment.to, under.t0, under.t1, minStub);
    standing = standing.filter((wall) => wall !== segment);
    if (segment.piece) add.splice(add.indexOf(segment.piece), 1);
    else remove.push(segment.id);
    for (const { from, to, role } of pieces) {
      const piece = { from, to, kind: role === "span" ? kind : "wall" };
      add.push(piece);
      if (role === "rest") standing.push({ from, to, piece });
    }
  }
  return { add, remove, skipped };
}
