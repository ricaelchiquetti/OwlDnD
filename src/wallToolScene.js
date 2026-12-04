import OBR, { buildImage, buildLine } from "@owlbear-rodeo/sdk";
import { Kind, LIGHT_KEY, LIGHT_PRESETS, styleFor, readMarker, linePoints } from "./light.js";
import { rectangleDrag } from "./dragRect.js";
import { CAMPFIRE_NAME, isBrokenCampfire, cellCenter, planErase, rectangleSegments, circleSegments, snapPoint, snapToEnds, joinWall, nearestSegment, carveSegment, isLongEnough, segmentsOfKind, MIN_SEGMENT_CELLS, MIN_STUB_CELLS, PICK_TOLERANCE_CELLS, END_SNAP_CELLS } from "./wallTool.js";
import { assetUrl, absoluteAssetUrl } from "./assetUrl.js";
import { toggleDoors, toggleExplored, resetExplored } from "./lightScene.js";

const TOOL_ID = "owldnd/light-tool";
const JOIN_TOLERANCE_CELLS = 0.05; // ends this close count as touching
const PREVIEW_ID = "owldnd/light-preview";
// The host only takes http(s) URLs for icons, so they are files in public/ (a data: URI is refused as "not a valid uri").
const toolIcon = (name) => assetUrl(`tool-${name}.svg`);

const readGrid = async () => ({ dpi: await OBR.scene.grid.getDpi() });

export function lineItem(from, to, marker) {
  return buildLine().startPosition(from).endPosition(to).style(styleFor(marker)).layer("DRAWING").metadata({ [LIGHT_KEY]: marker }).build();
}

const showPreview = (from, to, marker) => OBR.scene.local.addItems([Object.assign(lineItem(from, to, marker), { id: PREVIEW_ID })]);
const movePreview = (from, to) => OBR.scene.local.updateItems((item) => item.id === PREVIEW_ID, (drafts) => drafts.forEach((draft) => Object.assign(draft, { startPosition: from, endPosition: to })));
const hidePreview = () => OBR.scene.local.deleteItems([PREVIEW_ID]);

// ---- Wall shapes: drag to draw a line, a rectangle or a circle ----

// Each shape turns the drag (start, end, grid) into wall segments; none means "too small".
const SHAPES = {
  line: (from, to, { dpi }) => (isLongEnough(from, to, dpi * MIN_SEGMENT_CELLS) ? [{ from, to }] : []),
  rectangle: (from, to, { dpi }) => rectangleSegments(from, to, dpi * MIN_SEGMENT_CELLS),
  circle: (center, edge, { dpi }) => circleSegments(center, edge, dpi),
};

const shapePreviewId = (index) => `${PREVIEW_ID}/${index}`;

// Joins every side with the walls it continues. The new sides go in first so a failure leaves an overlap, never a hole.
async function addWalls(segments, walls, tolerance) {
  let pending = walls;
  const absorbed = [];
  const items = segments.map((segment) => {
    const joined = joinWall(segment, pending, tolerance);
    pending = pending.filter(({ id }) => !joined.absorbed.includes(id));
    absorbed.push(...joined.absorbed);
    return lineItem(joined.wall.from, joined.wall.to, { kind: Kind.WALL });
  });
  await OBR.scene.items.addItems(items);
  if (absorbed.length) await OBR.scene.items.deleteItems(absorbed);
}

// A local preview of several wall pieces. Moves arrive faster than the host answers, so each redraw waits for the last one.
function createPreview() {
  let shownCount = 0;
  let queue = Promise.resolve();
  return (segments) => {
    queue = queue.then(async () => {
      const stale = Array.from({ length: shownCount }, (_, i) => shapePreviewId(i));
      if (stale.length) await OBR.scene.local.deleteItems(stale);
      shownCount = segments.length;
      await OBR.scene.local.addItems(segments.map(({ from, to }, i) => Object.assign(lineItem(from, to, { kind: Kind.WALL }), { id: shapePreviewId(i) })));
    });
    return queue;
  };
}

const fetchWalls = () => OBR.scene.items.getItems().then((items) => segmentsOfKind(items, Kind.WALL));

// The pointer snapped to the half cell and, unless Shift is held, to the ends of the walls in `walls`.
const snapped = (event, grid, walls) => {
  const point = snapPoint(event.pointerPosition, grid, event.shiftKey);
  return event.shiftKey ? point : snapToEnds(point, walls, grid.dpi * END_SNAP_CELLS);
};

function shapeMode(shapeOf) {
  let from = null;
  let grid = null; // read once per drag: it does not change while drawing
  let walls = []; // the walls that exist when the drag starts: their ends attract the pointer
  const redraw = createPreview();
  const snap = (event) => snapped(event, grid, walls);
  const stop = () => {
    from = null;
    return redraw([]);
  };
  return {
    onToolDragStart: async (_context, event) => {
      [grid, walls] = await Promise.all([readGrid(), fetchWalls()]);
      from = snap(event);
    },
    // Below the minimum there is no shape yet: the preview is a dot-sized line so the start stays visible.
    onToolDragMove: async (_context, event) => {
      if (!from) return;
      const to = snap(event);
      await redraw(shapeOf(from, to, grid).length ? shapeOf(from, to, grid) : [{ from, to: from }]);
    },
    onToolDragEnd: async (_context, event) => {
      const start = from;
      await stop();
      if (!start) return;
      const segments = shapeOf(start, snap(event), grid);
      if (segments.length) await addWalls(segments, walls, grid.dpi * JOIN_TOLERANCE_CELLS);
    },
    onToolDragCancel: stop,
  };
}

// ---- Door and window modes: drag along a wall to turn that stretch into a door/window ----

async function carve({ segment, t0, t1, kind }) {
  const { dpi } = await readGrid();
  const pieces = carveSegment(segment.from, segment.to, t0, t1, dpi * MIN_STUB_CELLS);
  const span = pieces.find((piece) => piece.role === "span");
  if (!isLongEnough(span.from, span.to, dpi * MIN_SEGMENT_CELLS)) return false;
  const items = pieces.map(({ from, to, role }) => lineItem(from, to, role === "span" ? { kind } : { kind: Kind.WALL }));
  // The new pieces go in first: if the old wall cannot be deleted we end up with an overlap, never with a hole.
  await OBR.scene.items.addItems(items);
  await OBR.scene.items.deleteItems([segment.id]);
  return true;
}

function openingMode(kind) {
  let drag = null;
  const pickWall = async (point) => {
    const [walls, { dpi }] = await Promise.all([OBR.scene.items.getItems(), readGrid()]);
    return nearestSegment(point, segmentsOfKind(walls, Kind.WALL), dpi * PICK_TOLERANCE_CELLS);
  };
  const alongWall = ({ segment, t }, point) => nearestSegment(point, [segment], Infinity).t ?? t;
  const pointAt = ({ segment }, t) => ({ x: segment.from.x + (segment.to.x - segment.from.x) * t, y: segment.from.y + (segment.to.y - segment.from.y) * t });

  return {
    onToolClick: async (_context, event) => {
      const [doors, { dpi }] = await Promise.all([OBR.scene.items.getItems(), readGrid()]);
      const hit = nearestSegment(event.pointerPosition, segmentsOfKind(doors, Kind.DOOR), dpi * PICK_TOLERANCE_CELLS);
      if (kind === Kind.DOOR && hit) await toggleDoors([{ id: hit.segment.id }]);
      return false;
    },
    onToolDragStart: async (_context, event) => {
      drag = await pickWall(event.pointerPosition);
      if (drag) await showPreview(pointAt(drag, drag.t), pointAt(drag, drag.t), { kind });
    },
    onToolDragMove: async (_context, event) => drag && movePreview(pointAt(drag, drag.t), pointAt(drag, alongWall(drag, event.pointerPosition))),
    onToolDragEnd: async (_context, event) => {
      const current = drag;
      drag = null;
      await hidePreview();
      if (!current) return OBR.notification.show("Drag along a wall to make a " + kind + ".", "WARNING");
      const t1 = alongWall(current, event.pointerPosition);
      await carve({ segment: current.segment, t0: current.t, t1, kind });
    },
    onToolDragCancel: async () => {
      drag = null;
      await hidePreview();
    },
  };
}

// ---- Erase mode: drag a rectangle; whatever it covers of walls, doors and windows goes, the outside of a cut line stays ----

const ERASE_COLOR = "#e5484d";
const BATCH_SIZE = 200;

const guarded = (run) => (...args) => run(...args).catch((error) => OBR.notification.show(`Erase: ${error.message}`, "ERROR"));

const lightLines = (items) =>
  items.filter((item) => item.type === "LINE" && readMarker(item)).map((item) => {
    const [from, to] = linePoints(item);
    return { id: item.id, from, to, marker: readMarker(item) };
  });

async function eraseArea(a, b) {
  const [items, { dpi }] = await Promise.all([OBR.scene.items.getItems(), readGrid()]);
  const rect = { x0: Math.min(a.x, b.x), y0: Math.min(a.y, b.y), x1: Math.max(a.x, b.x), y1: Math.max(a.y, b.y) };
  const { add, remove } = planErase(lightLines(items), rect, dpi * MIN_STUB_CELLS);
  // The pieces go in first: a failure leaves an overlap, never a hole.
  const pieces = add.map(({ from, to, marker }) => lineItem(from, to, marker));
  for (let i = 0; i < pieces.length; i += BATCH_SIZE) await OBR.scene.items.addItems(pieces.slice(i, i + BATCH_SIZE));
  for (let i = 0; i < remove.length; i += BATCH_SIZE) await OBR.scene.items.deleteItems(remove.slice(i, i + BATCH_SIZE));
}

const eraseMode = () => rectangleDrag({ color: ERASE_COLOR, guarded, onDone: eraseArea });

// ---- Light source mode: a click drops a campfire token that already casts light ----

const campfireUrl = () => absoluteAssetUrl("campfire.png");
const CAMPFIRE_PIXELS = 256; // campfire.png is square: the grid dpi below makes it fill exactly one cell
const campfireItem = (position) =>
  buildImage({ width: CAMPFIRE_PIXELS, height: CAMPFIRE_PIXELS, mime: "image/png", url: campfireUrl() }, { dpi: CAMPFIRE_PIXELS, offset: { x: CAMPFIRE_PIXELS / 2, y: CAMPFIRE_PIXELS / 2 } })
    .position(position).layer("PROP").name(CAMPFIRE_NAME).metadata({ [LIGHT_KEY]: { kind: Kind.LIGHT, ...LIGHT_PRESETS.campfire } }).build();

// One-off repair for campfires saved with the old path-only address.
export async function repairCampfires() {
  const broken = await OBR.scene.items.getItems(isBrokenCampfire);
  if (broken.length) await OBR.scene.items.updateItems(broken, (drafts) => drafts.forEach((draft) => { draft.image.url = campfireUrl(); }));
}

function lightSourceMode() {
  return {
    onToolClick: async (_context, event) => {
      await OBR.scene.items.addItems([campfireItem(cellCenter(event.pointerPosition, await readGrid(), event.shiftKey))]);
      return false;
    },
  };
}

// ---- the tool itself ----

// Walls first (line, rectangle, circle), then the openings cut into them. Built at registration: the modes need the shapes defined above.
const buildModes = () => [
  { id: "line", icon: "wall", label: "Line", mode: shapeMode(SHAPES.line) },
  { id: "rectangle", icon: "rectangle", label: "Rectangle", mode: shapeMode(SHAPES.rectangle) },
  { id: "circle", icon: "circle", label: "Circle", mode: shapeMode(SHAPES.circle) },
  { id: "erase", icon: "erase", label: "Erase area", mode: eraseMode() },
  { id: "source", icon: "source", label: "Light source (campfire)", mode: lightSourceMode() },
  { id: Kind.DOOR, icon: Kind.DOOR, label: "Door", mode: openingMode(Kind.DOOR) },
  { id: Kind.WINDOW, icon: Kind.WINDOW, label: "Window", mode: openingMode(Kind.WINDOW) },
];

const forThisTool = { activeTools: [TOOL_ID] };

// GM only: walls, doors and windows are edited by the GM; everybody else just sees the result.
export async function registerWallTool() {
  if ((await OBR.player.getRole()) !== "GM") return;
  await OBR.tool.create({
    id: TOOL_ID,
    icons: [{ icon: toolIcon("wall"), label: "Light and walls", filter: { roles: ["GM"] } }],
    defaultMode: "owldnd/mode-line",
  });
  const actionFilter = { activeTools: [TOOL_ID] };
  await OBR.tool.createAction({ id: "owldnd/explored-toggle", icons: [{ icon: toolIcon("explored"), label: "Explored on/off", filter: actionFilter }], onClick: () => toggleExplored() });
  await OBR.tool.createAction({ id: "owldnd/explored-reset", icons: [{ icon: toolIcon("explored-reset"), label: "Reset explored", filter: actionFilter }], onClick: () => resetExplored() });
  const repair = () => repairCampfires().catch((error) => console.error("[owldnd] campfire repair failed", error));
  if (await OBR.scene.isReady()) repair();
  OBR.scene.onReadyChange((ready) => ready && repair());
  buildModes().forEach(({ id, icon, label, mode }) =>
    OBR.tool.createMode({ id: `owldnd/mode-${id}`, icons: [{ icon: toolIcon(icon), label, filter: forThisTool }], ...mode }),
  );
}
