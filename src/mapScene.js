import OBR, { buildImage, buildSceneUpload } from "@owlbear-rodeo/sdk";
import { mapDpi, mapMime } from "./maps.js";

const FALLBACK_DPI = 150;

// Puts the map in the middle of what the GM is looking at. The image's top-left corner is its origin, so shift by half its on-screen size.
async function viewportCenter(widthInScene, heightInScene) {
  const [position, scale, viewWidth, viewHeight] = await Promise.all([OBR.viewport.getPosition(), OBR.viewport.getScale(), OBR.viewport.getWidth(), OBR.viewport.getHeight()]);
  return { x: (viewWidth / 2 - position.x) / scale - widthInScene / 2, y: (viewHeight / 2 - position.y) / scale - heightInScene / 2 };
}

function buildMapImage(map, position) {
  const dpi = mapDpi(map) ?? FALLBACK_DPI;
  return buildImage(
    { url: map.url, width: map.width, height: map.height, mime: mapMime(map.url) },
    { dpi, offset: { x: map.grid?.offsetX ?? 0, y: map.grid?.offsetY ?? 0 } },
  )
    .name(map.title)
    .layer("MAP")
    .position(position)
    .build();
}

// Returns true when the map was scaled to its grid; false when it went in unscaled (hex or no grid).
export async function addMapToScene(map) {
  const dpi = mapDpi(map);
  const sceneDpi = await OBR.scene.grid.getDpi();
  const scale = sceneDpi / (dpi ?? FALLBACK_DPI);
  const position = await viewportCenter(map.width * scale, map.height * scale);
  await OBR.scene.items.addItems([buildMapImage(map, position)]);
  return dpi !== null;
}

// A new scene in the GM's library (the open scene is untouched) with the map at the origin; the scene's own grid does the scaling.
export async function createSceneFromMap(map) {
  const scene = buildSceneUpload().name(map.title).gridType("SQUARE").items([buildMapImage(map, { x: 0, y: 0 })]).build();
  await OBR.assets.uploadScenes([scene]);
  return mapDpi(map) !== null;
}
