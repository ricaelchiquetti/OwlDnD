// "Explored": where the players' tokens have been is remembered as dim local lights (see spec-luz-dinamica.md, adendo "Explorado").
import { Kind, readMarker, feetToScene, localId } from "./light.js";
import { HP_TOKEN_KEY } from "./tokenHp.js";

export const EXPLORED_KEY = "owldnd/explored"; // scene metadata: { enabled, points: [{ x, y, r }] }, r in feet
export const MAX_POINTS = 300; // keeps the scene metadata small and the number of local lights bearable
const COVERED_SHARE = 0.5; // a visit closer than this share of a remembered radius adds nothing
const SOFT_SHADOW_CELLS = 0.25;
const FALLOFF = 1;

// Players' characters carrying one of our lights. Monsters and NPCs from the app have their own hit points on the token.
export const isExplorer = (item) => item.layer === "CHARACTER" && readMarker(item)?.kind === Kind.LIGHT && !item.metadata?.[HP_TOKEN_KEY];

const isCovered = (points, { x, y, r }, grid) =>
  points.some((p) => p.r >= r && Math.hypot(p.x - x, p.y - y) < feetToScene(p.r, grid) * COVERED_SHARE);

// Adds each visit ({ x, y, r }) that is not already covered. `full` is true when a visit was dropped because of the limit.
export function rememberVisits(points, visits, grid) {
  let current = points;
  let full = false;
  for (const visit of visits) {
    const rounded = { x: Math.round(visit.x), y: Math.round(visit.y), r: Math.round(visit.r) };
    if (isCovered(current, rounded, grid)) continue;
    if (current.length >= MAX_POINTS) full = true;
    else current = [...current, rounded];
  }
  return { points: current, full };
}

export const exploredDescriptors = (points, grid) =>
  points.map(({ x, y, r }) => ({
    id: localId(`${x},${y},${r}`, "explored"), type: "LIGHT", lightType: "AUXILIARY", position: { x, y },
    sourceRadius: grid.dpi * SOFT_SHADOW_CELLS, attenuationRadius: feetToScene(r, grid), falloff: FALLOFF,
  }));
