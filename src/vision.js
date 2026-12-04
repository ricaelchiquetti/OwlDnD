// A character's own sight: a primary light only its owner sees (see spec-luz-dinamica.md, adendo "visão do personagem").
import { SHEET_TOKEN_KEY, Kind as JournalKind } from "./journal.js";
import { MAX_HOLES } from "./greyEffect.js";
import { Kind, feetToScene, localId, readMarker } from "./light.js";

export const VISION_KEY = "owldnd/vision"; // room metadata: { [sheetId]: { ft, type } }
export const VisionType = Object.freeze({ NORMAL: "normal", DARKVISION: "darkvision", BLINDSIGHT: "blindsight", TREMORSENSE: "tremorsense", TRUESIGHT: "truesight" });
export const NORMAL_FT = 5; // table convention: the rules give a human no range in the dark
export const DEFAULT_VISION = Object.freeze({ ft: NORMAL_FT, type: VisionType.NORMAL });
const SENSE_RANGES = Object.freeze({ [VisionType.DARKVISION]: 60, [VisionType.BLINDSIGHT]: 10, [VisionType.TREMORSENSE]: 10, [VisionType.TRUESIGHT]: 120 }); // the usual ft of each sense

// The range a sheet starts with when it picks this type.
export const rangeFor = (type) => SENSE_RANGES[type] ?? NORMAL_FT;
export const MAX_VISION_FT = 500;
export { MAX_HOLES };
const SOFT_SHADOW_CELLS = 0.25;
const FALLOFF = 1;

export function sanitizeVision(raw) {
  const ft = typeof raw?.ft === "number" && Number.isFinite(raw.ft) ? Math.min(MAX_VISION_FT, Math.max(0, Math.round(raw.ft))) : null;
  const type = Object.values(VisionType).includes(raw?.type) ? raw.type : null;
  if (ft === null || type === null) return { ...DEFAULT_VISION };
  return type === VisionType.NORMAL ? { ft: NORMAL_FT, type } : { ft, type };
}

// The map with this sheet's vision set, or null when it already holds it.
export function withVision(map, sheetId, sheet) {
  const vision = sanitizeVision(sheet?.vision);
  const current = map?.[sheetId];
  if (current && current.ft === vision.ft && current.type === vision.type) return null;
  return { ...map, [sheetId]: vision };
}

const ownedVisions = ({ tokens, journal, visionMap, userId, isGm }) => {
  const owned = new Set(journal.filter((entry) => entry.kind === JournalKind.CHARACTER && (isGm || entry.owner === userId)).map((entry) => entry.id));
  return tokens
    .filter((token) => token.layer === "CHARACTER" && owned.has(token.metadata?.[SHEET_TOKEN_KEY]))
    .map((token) => ({ token, vision: sanitizeVision(visionMap?.[token.metadata[SHEET_TOKEN_KEY]] ?? DEFAULT_VISION) }))
    .filter(({ vision }) => vision.ft > 0);
};

// One light per token of a character the user owns (the GM: of every player's character). Everything is local to this client, so
// nobody else sees it.
export function visionDescriptors({ tokens, journal, visionMap, userId, isGm = false, grid }) {
  return ownedVisions({ tokens, journal, visionMap, userId, isGm }).map(({ token, vision }) => ({
    id: localId(token.id, "vision"), type: "LIGHT", lightType: "PRIMARY", position: token.position, attachedTo: token.id,
    sourceRadius: grid.dpi * SOFT_SHADOW_CELLS, attenuationRadius: feetToScene(vision.ft, grid), falloff: FALLOFF,
  }));
}

// The marked lights of the scene (torches, lanterns, campfires), in feet.
export const lightSources = (items) =>
  items.map((item) => ({ item, marker: readMarker(item) })).filter(({ marker }) => marker?.kind === Kind.LIGHT)
    .map(({ item, marker }) => ({ x: item.position.x, y: item.position.y, bright: marker.bright, dim: marker.dim }));

// Where a real light reaches into the disc, relative to the disc's corner: the grey leaves these places coloured.
function holesIn(center, discRadius, corner, lights, grid) {
  return lights
    .map((light) => ({ light, radius: feetToScene(light.dim, grid), gap: Math.hypot(light.x - center.x, light.y - center.y) }))
    .filter(({ radius, gap }) => gap < discRadius + radius)
    .sort((a, b) => a.gap - b.gap)
    .slice(0, MAX_HOLES)
    .map(({ light, radius }) => ({ x: light.x - corner.x, y: light.y - corner.y, radius }));
}

// Darkvision shows darkness as shades of grey: a grey disc over the whole range, only on the owner's client (not the GM's).
// `lights` (see lightSources) cut coloured holes in it.
export function greyEffects({ tokens, journal, visionMap, userId, isGm = false, grid, lights = [] }) {
  if (isGm) return [];
  return ownedVisions({ tokens, journal, visionMap, userId, isGm })
    .filter(({ vision }) => vision.type === VisionType.DARKVISION)
    .map(({ token, vision }) => {
      const radius = feetToScene(vision.ft, grid);
      const corner = { x: token.position.x - radius, y: token.position.y - radius };
      return { id: localId(token.id, "grey"), type: "EFFECT", attachedTo: token.id, width: 2 * radius, height: 2 * radius, position: corner, holes: holesIn(token.position, radius, corner, lights, grid) };
    });
}
