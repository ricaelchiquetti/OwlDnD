// SDK layer of "doors and windows by similarity" (logic in doorMatch.js). Lives inside the doors tool: the sample is dragged on the map,
// every similar patch becomes a door (or window) the size of its rectangle.
import OBR from "@owlbear-rodeo/sdk";
import { corners, outline, rectangleDrag } from "./dragRect.js";
import { Kind } from "./light.js";
import { segmentsOfKind, MIN_SEGMENT_CELLS, MIN_STUB_CELLS, PICK_TOLERANCE_CELLS } from "./wallTool.js";
import { lineItem } from "./wallToolScene.js";
import { greyOf, crop, doorLine, planDoors } from "./doorMatch.js";
import { findMatches } from "./doorMatchCv.js";
import { loadOpenCv } from "./opencv.js";
import { LIMITS } from "./doorsPanel.js";

const PREVIEW_KEY = "owldnd/door-preview";
const MAX_PREVIEW_HITS = 500;
const SAMPLE_COLOR = "#3498db";
const HIT_COLOR = "#2ecc71";

const rectItem = (points, color) => outline(points, color, { [PREVIEW_KEY]: true });

// `host` brings what this file shares with doorsScene: readableMap, pixelOf, withBusy, say, publish.
export function createDoorFinder(host) {
  const state = { kind: Kind.DOOR, similarity: LIMITS.similarity.initial, sample: null, hits: [], excluded: [], searched: false };

  // `corners` are the hit's rectangle in analysed pixels, already turned by the angle it was found at.
  const sceneCorners = (map, { corners: points }) => points.map(({ x, y }) => map.toScene({ x: x / map.pixels.scale, y: y / map.pixels.scale }));
  const visibleHits = () => state.hits.filter((hit) => !state.excluded.some((p) => p.x >= hit.x && p.x <= hit.x + hit.w && p.y >= hit.y && p.y <= hit.y + hit.h));

  async function clearPreview() {
    const old = await OBR.scene.local.getItems((item) => Boolean(item.metadata[PREVIEW_KEY]));
    if (old.length) await OBR.scene.local.deleteItems(old.map((item) => item.id));
  }

  async function drawHits() {
    await clearPreview();
    const { map, rect } = state.sample ?? {};
    if (!map) return;
    const items = [rectItem(rect, SAMPLE_COLOR), ...visibleHits().slice(0, MAX_PREVIEW_HITS).map((hit) => rectItem(sceneCorners(map, hit), HIT_COLOR))];
    await OBR.scene.local.addItems(items);
  }

  async function takeSample(from, to) {
    const map = await host.readableMap(from);
    const [a, b] = [host.pixelOf(map, from), host.pixelOf(map, to)];
    const grey = greyOf(map.pixels);
    const [x0, y0] = [Math.min(a.x, b.x), Math.min(a.y, b.y)];
    const [w, h] = [Math.min(Math.abs(a.x - b.x), grey.width - x0), Math.min(Math.abs(a.y - b.y), grey.height - y0)];
    if (w < 4 || h < 4) return host.say({ key: "color.sampleSmall", error: true });
    Object.assign(state, { sample: { map, grey, template: crop(grey, x0, y0, w, h), rect: corners(from, to) }, hits: [], excluded: [], searched: false });
    await drawHits();
    await host.say({ key: "color.sampleReady" });
  }

  const search = () => {
    if (!state.sample) return host.say({ key: "color.noSample", error: true });
    return host.withBusy(async () => {
      const { grey, template } = state.sample;
      state.hits = findMatches(await loadOpenCv(), grey, template, { threshold: state.similarity });
      state.excluded = [];
      state.searched = true;
      await drawHits();
      host.clearMessage();
    });
  };

  // Click inside a green rectangle drops it; true when something was dropped.
  async function removeHitAt(point) {
    if (!state.sample) return false;
    const pixel = host.pixelOf(state.sample.map, point);
    const target = visibleHits().find((hit) => pixel.x >= hit.x && pixel.x <= hit.x + hit.w && pixel.y >= hit.y && pixel.y <= hit.y + hit.h);
    if (!target) return false;
    state.excluded = [...state.excluded, { x: pixel.x, y: pixel.y }];
    await drawHits();
    await host.publish();
    return true;
  }

  const BATCH = 200;
  const inBatches = async (items, send) => {
    for (let i = 0; i < items.length; i += BATCH) await send(items.slice(i, i + BATCH));
  };

  // One read, then writes in batches: a request per door made Owlbear answer "too many requests".
  async function create() {
    const hits = visibleHits();
    if (!hits.length) return host.say({ key: "color.noSample", error: true });
    const dpi = await OBR.scene.grid.getDpi();
    let plan;
    await host.withBusy(async () => {
      const walls = segmentsOfKind(await OBR.scene.items.getItems(), Kind.WALL);
      const lines = hits.map((hit) => doorLine(sceneCorners(state.sample.map, hit)));
      plan = planDoors(lines, walls, { kind: state.kind, minLength: dpi * MIN_SEGMENT_CELLS, minStub: dpi * MIN_STUB_CELLS, tolerance: dpi * PICK_TOLERANCE_CELLS });
      // The new pieces go in first: if the old walls cannot be deleted we end up with an overlap, never with a hole.
      await inBatches(plan.add.map(({ from, to, kind }) => lineItem(from, to, { kind })), (items) => OBR.scene.items.addItems(items));
      await inBatches(plan.remove, (ids) => OBR.scene.items.deleteItems(ids));
      state.hits = [];
      state.excluded = [];
      await drawHits();
    });
    await host.say({ key: "color.doorsCreated", n: hits.length - plan.skipped, skipped: plan.skipped });
  }

  const sampleMode = (guarded) => rectangleDrag({ color: SAMPLE_COLOR, metadata: { [PREVIEW_KEY]: true }, guarded, onStart: clearPreview, onDone: takeSample });

  return {
    sampleMode,
    search,
    create,
    removeHitAt,
    setKind: (kind) => Object.assign(state, { kind }),
    // Changing the similarity after a search redoes it, as the panel promises.
    setSimilarity: (value) => {
      state.similarity = value;
      return state.searched ? search() : host.publish();
    },
    restore: () => {
      state.excluded = [];
      return drawHits();
    },
    reset: async () => {
      Object.assign(state, { sample: null, hits: [], excluded: [], searched: false });
      await clearPreview();
    },
    snapshot: () => ({ doorKind: state.kind, similarity: state.similarity, hasSample: Boolean(state.sample), doorCount: visibleHits().length }),
  };
}
