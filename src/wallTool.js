import { LIGHT_KEY, readMarker, linePoints } from "./light.js";

export const MIN_SEGMENT_CELLS = 0.25; // shorter drags create nothing (just accidental clicks)
export const MIN_STUB_CELLS = 0.1; // a wall leftover shorter than this joins the door instead of staying as a sliver
export const PICK_TOLERANCE_CELLS = 0.3; // how close the pointer must be to a wall to pick it

const distance = (a, b) => Math.hypot(b.x - a.x, b.y - a.y);
const along = (from, to, t) => ({ x: from.x + (to.x - from.x) * t, y: from.y + (to.y - from.y) * t });

export const SNAP_CELLS = 0.5; // walls snap to half cells
export const END_SNAP_CELLS = 0.3; // a wall end this close to another wall's end sticks to it
const MAX_JOIN_SINE = 0.05; // about 3 degrees: walls turned less than this still count as one line

// Half-cell point nearest to the given one; Shift (`free`) keeps the point where it is.
export function snapPoint({ x, y }, { dpi }, free) {
  const step = dpi * SNAP_CELLS;
  return free ? { x, y } : { x: Math.round(x / step) * step, y: Math.round(y / step) * step };
}

// Middle of the grid cell under the point; Shift (`free`) keeps the point where it is.
export const cellCenter = ({ x, y }, { dpi }, free) => (free ? { x, y } : { x: (Math.floor(x / dpi) + 0.5) * dpi, y: (Math.floor(y / dpi) + 0.5) * dpi });

export const CAMPFIRE_NAME = "Campfire";

// Campfires made before the image address was absolute point at a path owlbear.rodeo cannot serve: the host fails to decode them on every load.
export const isBrokenCampfire = (item) => item.type === "IMAGE" && item.name === CAMPFIRE_NAME && !/^https?:\/\//.test(item.image?.url ?? "");

// Ends of existing walls attract the point, so neighbouring walls leave no gap.
export function snapToEnds(point, segments, tolerance) {
  const ends = segments.flatMap(({ from, to }) => [from, to]);
  const nearest = ends.map((end) => ({ end, gap: distance(point, end) })).filter(({ gap }) => gap <= tolerance).sort((a, b) => a.gap - b.gap)[0];
  return nearest ? { ...nearest.end } : point;
}

// A wall continues `other` when they share an end and the far ends lie on one line, on opposite sides of the joint.
function continuation(wall, other, tolerance) {
  for (const [joint, farWall] of [[wall.from, wall.to], [wall.to, wall.from]]) {
    for (const [otherJoint, farOther] of [[other.from, other.to], [other.to, other.from]]) {
      if (distance(joint, otherJoint) > tolerance) continue;
      const [u, v] = [{ x: joint.x - farWall.x, y: joint.y - farWall.y }, { x: farOther.x - joint.x, y: farOther.y - joint.y }];
      const [lu, lv] = [Math.hypot(u.x, u.y), Math.hypot(v.x, v.y)];
      if (!lu || !lv) continue;
      const sine = Math.abs(u.x * v.y - u.y * v.x) / (lu * lv);
      if (sine <= MAX_JOIN_SINE && u.x * v.x + u.y * v.y > 0) return { from: farWall, to: farOther };
    }
  }
  return null;
}

// Swallows every wall that continues this one in a straight line; returns the single resulting wall and the ids it absorbed.
export function joinWall(wall, others, tolerance) {
  let current = { from: wall.from, to: wall.to };
  const absorbed = [];
  let pending = others;
  for (let merged = true; merged; ) {
    merged = false;
    for (const other of pending) {
      const next = continuation(current, other, tolerance);
      if (!next) continue;
      current = next;
      absorbed.push(other.id);
      pending = pending.filter((candidate) => candidate !== other);
      merged = true;
      break;
    }
  }
  return { wall: current, absorbed };
}

const MIN_CIRCLE_SIDES = 12;
const MAX_CIRCLE_SIDES = 48;
const CIRCLE_SIDE_CELLS = 0.5; // arc length of one side

// Consecutive vertices, closed back to the first one.
const closedLoop = (points) => points.map((from, i) => ({ from, to: points[(i + 1) % points.length] }));

// Four axis-aligned sides between two opposite corners; nothing if either side is shorter than `minLength`.
export function rectangleSegments(a, b, minLength) {
  if (Math.abs(b.x - a.x) < minLength || Math.abs(b.y - a.y) < minLength) return [];
  return closedLoop([a, { x: b.x, y: a.y }, b, { x: a.x, y: b.y }]);
}

// A polygon approximating the circle; the first vertex is `edge`. The radius must be at least the minimum segment.
export function circleSegments(center, edge, dpi) {
  const radius = distance(center, edge);
  if (radius < dpi * MIN_SEGMENT_CELLS) return [];
  const sides = Math.min(MAX_CIRCLE_SIDES, Math.max(MIN_CIRCLE_SIDES, Math.ceil((2 * Math.PI * radius) / (dpi * CIRCLE_SIDE_CELLS))));
  const start = Math.atan2(edge.y - center.y, edge.x - center.x);
  const vertices = Array.from({ length: sides }, (_, i) => {
    const angle = start + (2 * Math.PI * i) / sides;
    return i === 0 ? edge : { x: center.x + radius * Math.cos(angle), y: center.y + radius * Math.sin(angle) };
  });
  return closedLoop(vertices);
}

// Liang-Barsky: the part of the segment inside the rectangle, as [t0, t1] along it, or null when there is none.
function insideRange(from, to, { x0, y0, x1, y1 }) {
  let [t0, t1] = [0, 1];
  const [dx, dy] = [to.x - from.x, to.y - from.y];
  for (const [p, q] of [[-dx, from.x - x0], [dx, x1 - from.x], [-dy, from.y - y0], [dy, y1 - from.y]]) {
    if (p === 0) {
      if (q < 0) return null;
      continue;
    }
    const t = q / p;
    if (p < 0) t0 = Math.max(t0, t);
    else t1 = Math.min(t1, t);
  }
  return t1 > t0 ? [t0, t1] : null;
}

// What is left of a segment after the rectangle erased its middle: up to two outside pieces (none if fully covered).
// Null when the rectangle does not touch it. A piece shorter than `minLength` is dropped.
export function clipSegment(from, to, rect, minLength) {
  const range = insideRange(from, to, rect);
  if (!range) return null;
  const length = distance(from, to);
  const [t0, t1] = range;
  const pieces = [
    { from, to: along(from, to, t0), size: t0 * length },
    { from: along(from, to, t1), to, size: (1 - t1) * length },
  ];
  return { pieces: pieces.filter(({ size }) => size > 0 && size >= minLength).map(({ from: a, to: b }) => ({ from: a, to: b })) };
}

// The area eraser as data: `add` are the surviving pieces (with the marker of their line), `remove` the ids of every touched line.
export function planErase(segments, rect, minLength) {
  const plan = { add: [], remove: [] };
  for (const { id, from, to, marker } of segments) {
    const clipped = clipSegment(from, to, rect, minLength);
    if (!clipped) continue;
    plan.remove.push(id);
    plan.add.push(...clipped.pieces.map((piece) => ({ ...piece, marker })));
  }
  return plan;
}

export const isLongEnough = (from, to, minLength) => distance(from, to) >= minLength;

// The line items of one kind, as plain segments.
export function segmentsOfKind(items, kind) {
  return items
    .filter((item) => item.type === "LINE" && item.metadata?.[LIGHT_KEY])
    .map((item) => ({ item, marker: readMarker(item) }))
    .filter(({ marker }) => marker?.kind === kind)
    .map(({ item }) => {
      const [from, to] = linePoints(item);
      return { id: item.id, from, to };
    });
}

function projectOnto({ from, to }, point) {
  const [dx, dy] = [to.x - from.x, to.y - from.y];
  const lengthSquared = dx * dx + dy * dy;
  const t = lengthSquared === 0 ? 0 : ((point.x - from.x) * dx + (point.y - from.y) * dy) / lengthSquared;
  return Math.min(1, Math.max(0, t));
}

// The segment closest to the point (within the tolerance) and where along it the point falls, 0 to 1.
export function nearestSegment(point, segments, tolerance) {
  const hits = segments.map((segment) => {
    const t = projectOnto(segment, point);
    return { segment, t, distance: distance(point, along(segment.from, segment.to, t)) };
  });
  const closest = hits.filter((hit) => hit.distance <= tolerance).sort((a, b) => a.distance - b.distance)[0];
  return closest ? { segment: closest.segment, t: closest.t } : null;
}

// Cuts [t0, t1] out of a wall: up to three pieces (rest, span, rest). A leftover shorter than `minLength` joins the span.
export function carveSegment(from, to, t0, t1, minLength = 0) {
  const length = distance(from, to);
  let [start, end] = [Math.min(t0, t1), Math.max(t0, t1)];
  if (start * length < minLength || start <= 0) start = 0;
  if ((1 - end) * length < minLength || end >= 1) end = 1;
  const [a, b] = [along(from, to, start), along(from, to, end)];
  return [
    start > 0 && { from, to: a, role: "rest" },
    { from: a, to: b, role: "span" },
    end < 1 && { from: b, to, role: "rest" },
  ].filter(Boolean);
}
