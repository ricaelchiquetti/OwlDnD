// SDK layer of the doors tool (GM only): drag a sample over one door or window on the map, find the similar ones, create them (logic in doorMatch.js).
import OBR from "@owlbear-rodeo/sdk";
import { mapTransform } from "./mapTransform.js";
import { createDoorFinder } from "./doorFinder.js";
import { assetUrl } from "./assetUrl.js";
import { closePanels, savedSpot, showPanel } from "./colorPanelFrame.js";
import { STATE_CHANNEL, COMMAND_CHANNEL, REQUEST_CHANNEL, normalizeCommand } from "./doorsPanel.js";

const TOOL_ID = "owldnd/color-tool";
const MAX_SIDE = 2048; // the map is analysed at most this big
const PAINT_DELAY_MS = 60;

const state = { mode: "door", message: null, busy: false };
const pixelCache = new Map();

// Nothing here uses OBR notifications (they cover the panel): the panel shows `message` = { key, n?, skipped?, text?, error? }.
const publish = () => OBR.broadcast.sendMessage(STATE_CHANNEL, { ...doors.snapshot(), mode: state.mode, message: state.message, busy: state.busy }, { destination: "LOCAL" });

// The work below blocks this page, so tell the panel first and give it a moment to paint the spinner before we start.
async function withBusy(work) {
  state.busy = true;
  await publish();
  await new Promise((resolve) => setTimeout(resolve, PAINT_DELAY_MS));
  try {
    await work();
  } finally {
    state.busy = false;
    await publish();
  }
}

const say = (message) => {
  state.message = message;
  return publish();
};

async function loadPixels(url) {
  if (pixelCache.has(url)) return pixelCache.get(url);
  const image = new Image();
  image.crossOrigin = "anonymous";
  image.src = url;
  await image.decode();
  const scale = Math.min(1, MAX_SIDE / Math.max(image.naturalWidth, image.naturalHeight));
  const [width, height] = [Math.round(image.naturalWidth * scale), Math.round(image.naturalHeight * scale)];
  const context = new OffscreenCanvas(width, height).getContext("2d", { willReadFrequently: true });
  context.imageSmoothingQuality = "high"; // the default aliases thin lines when the map is shrunk
  context.drawImage(image, 0, 0, width, height);
  const pixels = { data: context.getImageData(0, 0, width, height).data, width, height, scale };
  pixelCache.set(url, pixels);
  return pixels;
}

async function mapUnder(point) {
  const [maps, sceneDpi] = await Promise.all([OBR.scene.items.getItems((item) => item.layer === "MAP" && item.type === "IMAGE"), OBR.scene.grid.getDpi()]);
  return maps.reverse().map((item) => ({ item, ...mapTransform(item, sceneDpi) })).find(({ item, toImage }) => {
    const { x, y } = toImage(point);
    return x >= 0 && y >= 0 && x < item.image.width && y < item.image.height;
  });
}

class MapError extends Error {
  constructor(key, options) {
    super(key, options);
    this.key = key;
  }
}

async function readableMap(point) {
  const hit = await mapUnder(point);
  if (!hit) throw new MapError("color.noMap");
  try {
    return { ...hit, pixels: await loadPixels(hit.item.image.url) };
  } catch (error) {
    console.error("[doors] cannot read the map pixels", error);
    throw new MapError("color.unreadable", { cause: error });
  }
}

const pixelOf = ({ pixels, toImage }, point) => {
  const image = toImage(point);
  return { x: Math.min(pixels.width - 1, Math.floor(image.x * pixels.scale)), y: Math.min(pixels.height - 1, Math.floor(image.y * pixels.scale)) };
};
const doors = createDoorFinder({ readableMap, pixelOf, withBusy, say, publish, clearMessage: () => (state.message = null) });

const COMMANDS = {
  mode: ({ mode }) => OBR.tool.activateMode(TOOL_ID, `${TOOL_ID}/${mode}`),
  set: ({ value }) => doors.setSimilarity(value), // similarity is the only settable value
  doorKind: ({ kind }) => {
    doors.setKind(kind);
    return publish();
  },
  search: doors.search,
  createDoors: doors.create,
  restore: async () => {
    await doors.restore();
    await publish();
  },
  clear: async () => {
    await doors.reset();
    await say(null);
  },
};

const guarded = (run) => async (...args) => {
  try {
    await run(...args);
  } catch (error) {
    console.error("[doors]", error);
    await say(error instanceof MapError ? { key: error.key, error: true } : { key: "color.error", text: error.message, error: true });
  }
};

const openPanel = async () => {
  await closePanels();
  await showPanel("a", savedSpot());
};

// A click drops the green rectangle under it, if any. Returning false keeps the tool's own click handling out of the way.
const removeHit = async (_context, event) => {
  await guarded(() => doors.removeHitAt(event.pointerPosition))();
  return false;
};

export async function registerDoorsTool() {
  if ((await OBR.player.getRole()) !== "GM") return;
  const icon = assetUrl("tool-door.svg");
  const forTool = { activeTools: [TOOL_ID] };
  await OBR.tool.create({ id: TOOL_ID, icons: [{ icon, label: "Doors and windows", filter: { roles: ["GM"] } }], defaultMode: `${TOOL_ID}/door` });
  await OBR.tool.createMode({ id: `${TOOL_ID}/door`, icons: [{ icon, label: "Select door sample", filter: forTool }], ...doors.sampleMode(guarded) });
  await OBR.tool.createMode({ id: `${TOOL_ID}/remove`, icons: [{ icon: icon, label: "Remove a false hit", filter: forTool }], onToolClick: removeHit });

  OBR.broadcast.onMessage(COMMAND_CHANNEL, ({ data }) => {
    const command = normalizeCommand(data);
    if (command) guarded(COMMANDS[command.type])(command);
  });
  OBR.broadcast.onMessage(REQUEST_CHANNEL, () => publish());
  OBR.tool.onToolModeChange((modeId) => {
    state.mode = modeId.endsWith("/remove") ? "remove" : "door";
    publish();
  });
  OBR.tool.onToolChange(async (toolId) => {
    if (toolId === TOOL_ID) return openPanel();
    await closePanels();
    await doors.reset();
    await publish();
  });
}
