// Walls, doors, windows and lights. The shared scene items carry a marker; every client derives its own native LIGHT/WALL
// items from them (the host only accepts those two types as local items) and keeps them in sync with `diffLocalItems`.
export const LIGHT_KEY = "owldnd/light";
export const LOCAL_KEY = "owldnd/light/local"; // marks the local items this module created
export const DOOR_HANDLE_KEY = "owldnd/light/handle"; // on the local icon floating over a door: { doorId, open, scale }
export const Kind = Object.freeze({ WALL: "wall", DOOR: "door", WINDOW: "window", LIGHT: "light" });
export const LIGHT_PRESETS = Object.freeze({ torch: { bright: 20, dim: 40 }, lantern: { bright: 30, dim: 60 }, candle: { bright: 5, dim: 10 }, campfire: { bright: 40, dim: 80 } });

const SOFT_SHADOW_CELLS = 0.25; // the value tried in the spike: soft shadows around the source
const FALLOFF = 1;
const HANDLE_CELLS = 0.5; // the icon is half a cell wide...
const HANDLE_LIFT_CELLS = 0.5; // ...and floats half a cell above the middle of the door
const LINE_KINDS = [Kind.WALL, Kind.DOOR, Kind.WINDOW];
const STYLES = {
  [Kind.WALL]: { strokeColor: "#b3261e", strokeOpacity: 0.9, strokeWidth: 6, strokeDash: [] },
  [Kind.WINDOW]: { strokeColor: "#4aa3df", strokeOpacity: 0.9, strokeWidth: 6, strokeDash: [] },
  doorClosed: { strokeColor: "#8d5524", strokeOpacity: 0.95, strokeWidth: 8, strokeDash: [] },
  doorOpen: { strokeColor: "#3fa34d", strokeOpacity: 0.7, strokeWidth: 8, strokeDash: [18, 12] },
};

// The host only takes GUIDs as item ids for select, deselect and delete, so the local id is a GUID derived from the shared one:
// the same input always gives the same id, which is what keeps the sync idempotent. (cyrb128 hash, version 4 layout.)
function hash128(text) {
  let [h1, h2, h3, h4] = [1779033703, 3144134277, 1013904242, 2773480762];
  for (let i = 0; i < text.length; i++) {
    const k = text.charCodeAt(i);
    h1 = h2 ^ Math.imul(h1 ^ k, 597399067);
    h2 = h3 ^ Math.imul(h2 ^ k, 2869860233);
    h3 = h4 ^ Math.imul(h3 ^ k, 951274213);
    h4 = h1 ^ Math.imul(h4 ^ k, 2716044179);
  }
  h1 = Math.imul(h3 ^ (h1 >>> 18), 597399067);
  h2 = Math.imul(h4 ^ (h2 >>> 22), 2869860233);
  h3 = Math.imul(h1 ^ (h3 >>> 17), 951274213);
  h4 = Math.imul(h2 ^ (h4 >>> 19), 2716044179);
  return [h1 ^ h2 ^ h3 ^ h4, h2 ^ h1, h3 ^ h1, h4 ^ h1].map((part) => (part >>> 0).toString(16).padStart(8, "0")).join("");
}

export function localId(sharedId, part = "item") {
  const hex = hash128(`${part}:${sharedId}`);
  const variant = "89ab"[Number.parseInt(hex[16], 16) & 3];
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-4${hex.slice(13, 16)}-${variant}${hex.slice(17, 20)}-${hex.slice(20, 32)}`;
}

const isFiniteNumber = (value) => typeof value === "number" && Number.isFinite(value);
const validLight = ({ bright, dim }) => isFiniteNumber(bright) && isFiniteNumber(dim) && bright >= 0 && dim > 0 && bright <= dim;

// The marker of an item, normalised; null when there is none or it is invalid.
export function readMarker(item) {
  const raw = item.metadata?.[LIGHT_KEY];
  if (!raw || !Object.values(Kind).includes(raw.kind)) return null;
  if (raw.kind === Kind.LIGHT) return validLight(raw) ? { kind: raw.kind, bright: raw.bright, dim: raw.dim } : null;
  return raw.kind === Kind.DOOR ? { kind: raw.kind, open: raw.open === true } : { kind: raw.kind };
}

export const feetToScene = (feet, { dpi, feetPerCell }) => (feet / feetPerCell) * dpi;

// Line ends are relative to the item: scale first, then rotate, then move.
export function linePoints({ position, rotation = 0, scale, startPosition, endPosition }) {
  const radians = (rotation * Math.PI) / 180;
  const [cos, sin] = [Math.cos(radians), Math.sin(radians)];
  const place = ({ x, y }) => {
    const [sx, sy] = [x * scale.x, y * scale.y];
    return { x: position.x + sx * cos - sy * sin, y: position.y + sx * sin + sy * cos };
  };
  return [place(startPosition), place(endPosition)];
}

export const toggleDoor = (marker) => (marker.kind === Kind.DOOR ? { ...marker, open: !marker.open } : marker);

export function styleFor({ kind, open }) {
  if (kind !== Kind.DOOR) return STYLES[kind];
  return open ? STYLES.doorOpen : STYLES.doorClosed;
}

// The host keeps casting shadows from a WALL even with `blocking: false` (seen in a real room), so an open door or a window
// simply has no local wall: that is what lets the light through.
const blocksLight = ({ kind, open }) => kind === Kind.WALL || (kind === Kind.DOOR && !open);

// A character's light is its own vision (PRIMARY). A light on anything else (a campfire) is SECONDARY: it lights only what a token
// already sees, instead of revealing places far from every token.
const lightTypeFor = (item) => (item.layer === "CHARACTER" ? "PRIMARY" : "SECONDARY");

function describeShared(item, marker, grid) {
  const id = localId(item.id);
  if (marker.kind === Kind.LIGHT) {
    return { id, type: "LIGHT", lightType: lightTypeFor(item), position: item.position, attachedTo: item.id, sourceRadius: grid.dpi * SOFT_SHADOW_CELLS, attenuationRadius: feetToScene(marker.dim, grid), falloff: FALLOFF };
  }
  return { id, type: "WALL", points: linePoints(item), blocking: true, doubleSided: true };
}

function describeHandle(item, marker, grid) {
  const [from, to] = linePoints(item);
  const middle = { x: (from.x + to.x) / 2, y: (from.y + to.y) / 2 - grid.dpi * HANDLE_LIFT_CELLS };
  return { id: localId(item.id, "handle"), type: "HANDLE", doorId: item.id, open: marker.open, scale: HANDLE_CELLS, position: middle };
}

const fitsItem = (item, marker) => (LINE_KINDS.includes(marker.kind) ? item.type === "LINE" : true);

// The local items that should exist, plus the ids of items whose marker is unusable.
export function deriveLocalItems(sharedItems, grid, { doorHandles = false } = {}) {
  const items = [];
  const invalid = [];
  for (const item of sharedItems) {
    if (!item.metadata?.[LIGHT_KEY]) continue;
    const marker = readMarker(item);
    if (!marker || !fitsItem(item, marker)) invalid.push(item.id);
    else {
      if (marker.kind === Kind.LIGHT || blocksLight(marker)) items.push(describeShared(item, marker, grid));
      if (doorHandles && marker.kind === Kind.DOOR) items.push(describeHandle(item, marker, grid));
    }
  }
  return { items, invalid };
}

// The ids of the doors whose handle is among the selected local items (a click on a handle shows up as its selection).
export const pressedDoorIds = (localItems, selectedIds) =>
  localItems.filter((item) => selectedIds.includes(item.id) && item.metadata?.[DOOR_HANDLE_KEY]).map((item) => item.metadata[DOOR_HANDLE_KEY].doorId);

const LIGHT_FIELDS = ["id", "type", "lightType", "position", "attachedTo", "sourceRadius", "attenuationRadius", "falloff"];
const WALL_FIELDS = ["id", "type", "points", "blocking", "doubleSided"];
const HANDLE_FIELDS = ["id", "type", "doorId", "open", "scale", "position"];
const EFFECT_FIELDS = ["id", "type", "position", "attachedTo", "width", "height", "holes"];
const FIELDS = { LIGHT: LIGHT_FIELDS, WALL: WALL_FIELDS, HANDLE: HANDLE_FIELDS, EFFECT: EFFECT_FIELDS };

// A handle is a local IMAGE that carries what it stands for in its metadata; bring it to the descriptor shape to compare.
const describeLocal = (item) => (item.metadata?.[DOOR_HANDLE_KEY] ? { id: item.id, type: "HANDLE", position: item.position, ...item.metadata[DOOR_HANDLE_KEY] } : item);
const pick = (item) => Object.fromEntries(FIELDS[item.type].map((key) => [key, item[key]]));
const same = (a, b) => JSON.stringify(pick(describeLocal(a))) === JSON.stringify(pick(b));

// What to add, update and remove locally so that `current` matches `desired`. `current` holds only our own items (the caller filters
// by LOCAL_KEY), so anything not wanted is ours to remove.
export function diffLocalItems(current, desired) {
  const ours = new Map(current.map((item) => [item.id, item]));
  const wanted = new Set(desired.map((item) => item.id));
  return {
    add: desired.filter((item) => !ours.has(item.id)),
    update: desired.filter((item) => ours.has(item.id) && !same(ours.get(item.id), item)),
    remove: [...ours.keys()].filter((id) => !wanted.has(id)),
  };
}
