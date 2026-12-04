import OBR, { buildImage, buildLight, buildWall } from "@owlbear-rodeo/sdk";
import { absoluteAssetUrl } from "./assetUrl.js";
import { createLightService } from "./lightService.js";
import { LIGHT_KEY, LOCAL_KEY, DOOR_HANDLE_KEY, Kind, LIGHT_PRESETS, readMarker, toggleDoor, styleFor, pressedDoorIds } from "./light.js";

const FALLBACK_FEET_PER_CELL = 5;
// Door icons are PNG: the host decodes item images with createImageBitmap, which refuses SVG ("source image could not be decoded").
const HANDLE_IMAGE_SIZE = 96; // px of the files; drawn at descriptor.scale of a grid cell
const isGm = async () => (await OBR.player.getRole()) === "GM";

// ---- this client's native items (the SDK side of the service) ----

async function readGrid() {
  const [dpi, { parsed }] = await Promise.all([OBR.scene.grid.getDpi(), OBR.scene.grid.getScale()]);
  const feet = /^(ft|feet|')/i.test(parsed.unit) && parsed.multiplier > 0;
  return { dpi, feetPerCell: feet ? parsed.multiplier : FALLBACK_FEET_PER_CELL };
}

const handleUrl = (open) => absoluteAssetUrl(open ? "door-open.png" : "door-closed.png");

function buildHandle({ id, doorId, open, scale, position }) {
  const image = { url: handleUrl(open), width: HANDLE_IMAGE_SIZE, height: HANDLE_IMAGE_SIZE, mime: "image/png" };
  const half = HANDLE_IMAGE_SIZE / 2;
  return buildImage(image, { dpi: HANDLE_IMAGE_SIZE, offset: { x: half, y: half } })
    .id(id).position(position).scale({ x: scale, y: scale }).layer("ATTACHMENT").name("Door").metadata({ [LOCAL_KEY]: true, [DOOR_HANDLE_KEY]: { doorId, open, scale } }).build();
}

function buildNative(descriptor) {
  if (descriptor.type === "HANDLE") return buildHandle(descriptor);
  const base = descriptor.type === "LIGHT"
    ? buildLight().position(descriptor.position).attachedTo(descriptor.attachedTo).lightType(descriptor.lightType).sourceRadius(descriptor.sourceRadius).attenuationRadius(descriptor.attenuationRadius).falloff(descriptor.falloff)
    : buildWall().points(descriptor.points).blocking(descriptor.blocking).doubleSided(descriptor.doubleSided);
  return base.id(descriptor.id).metadata({ [LOCAL_KEY]: true }).build();
}

// Only the fields that can change: the id and the type stay as they were created.
function applyDescriptor(draft, descriptor) {
  const { id: _id, type, ...fields } = descriptor;
  if (type !== "HANDLE") return Object.assign(draft, fields);
  draft.position = fields.position;
  draft.image.url = handleUrl(fields.open);
  draft.metadata[DOOR_HANDLE_KEY] = { doorId: fields.doorId, open: fields.open, scale: fields.scale };
}

const localApi = {
  add: (descriptors) => OBR.scene.local.addItems(descriptors.map(buildNative)),
  remove: (ids) => OBR.scene.local.deleteItems(ids),
  update: (descriptors) => {
    const byId = new Map(descriptors.map((d) => [d.id, d]));
    return OBR.scene.local.updateItems((item) => byId.has(item.id), (drafts) => drafts.forEach((draft) => applyDescriptor(draft, byId.get(draft.id))));
  },
};

const lightService = createLightService({
  readShared: () => OBR.scene.items.getItems(),
  readLocal: () => OBR.scene.local.getItems((item) => Boolean(item.metadata?.[LOCAL_KEY])),
  getGrid: readGrid,
  canEdit: isGm,
  local: localApi,
  warn: (ids) => OBR.notification.show(`Light: ${ids.length} item(s) with an invalid marker were ignored.`, "WARNING"),
});

// Owlbear has no click events on scene items: a click on a door icon shows up as that icon being selected (see hpOverlay.js).
// The GM's click opens or closes the door, then the selection is cleared so the same icon can be clicked again.
async function handleDoorClick() {
  const selection = (await OBR.player.getSelection()) ?? [];
  if (!selection.length) return;
  const selected = await OBR.scene.local.getItems((item) => selection.includes(item.id) && Boolean(item.metadata?.[DOOR_HANDLE_KEY]));
  const doors = pressedDoorIds(selected, selection);
  if (!doors.length) return;
  await OBR.player.deselect(selection);
  await toggleDoors(doors.map((id) => ({ id })));
}

// Every client, GM or player, mirrors the shared markers; only the GM's door icons react to clicks.
export function watchLight() {
  isGm().then((gm) => gm && OBR.player.onChange(() => handleDoorClick().catch((error) => console.error("[light] door click failed", error))));
  const sync = () => lightService.sync();
  OBR.scene.items.onChange(sync);
  OBR.scene.grid.onChange(sync);
  OBR.scene.onReadyChange((ready) => ready && sync());
  OBR.scene.isReady().then((ready) => ready && sync());
}

// ---- what the GM does to the shared items ----

const mark = (draft, marker) => {
  draft.metadata[LIGHT_KEY] = marker;
  if (draft.type === "LINE") draft.style = { ...draft.style, ...styleFor(marker) };
};

export const markItems = (items, kind, extra = {}) =>
  OBR.scene.items.updateItems(items.map((item) => item.id), (drafts) => drafts.forEach((draft) => mark(draft, { kind, ...extra })));

export const markLight = (items, presetName) => markItems(items, Kind.LIGHT, LIGHT_PRESETS[presetName]);

export const unmarkItems = (items) => OBR.scene.items.updateItems(items.map((item) => item.id), (drafts) => drafts.forEach((draft) => delete draft.metadata[LIGHT_KEY]));

export const toggleDoors = (items) =>
  OBR.scene.items.updateItems(items.map((item) => item.id), (drafts) => drafts.forEach((draft) => {
    const marker = readMarker(draft);
    if (marker?.kind === Kind.DOOR) mark(draft, toggleDoor(marker));
  }));
