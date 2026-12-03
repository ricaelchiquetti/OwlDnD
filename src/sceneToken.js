import OBR, { buildImage } from "@owlbear-rodeo/sdk";
import { SHEET_TOKEN_KEY } from "./journal.js";
import { mapMime } from "./maps.js";
import { tokenPlan, staggerOffset } from "./tokenPlan.js";

// `code` maps to a translated message (scene.<code>) in the caller.
export class SceneTokenError extends Error {
  constructor(code) {
    super(code);
    this.code = code;
  }
}

const loadImageSize = (url) => new Promise((resolve, reject) => {
  const image = new Image();
  image.onload = () => resolve({ width: image.naturalWidth, height: image.naturalHeight });
  image.onerror = () => reject(new SceneTokenError("imageFailed"));
  image.src = url;
});

async function viewportCenter() {
  const [position, scale, width, height] = await Promise.all([OBR.viewport.getPosition(), OBR.viewport.getScale(), OBR.viewport.getWidth(), OBR.viewport.getHeight()]);
  return { x: (width / 2 - position.x) / scale, y: (height / 2 - position.y) / scale };
}

// Odd sizes sit on a cell centre, even sizes on a grid corner; then the image's top-left is half its size back, plus the stagger.
async function topLeftPosition(cells, sceneDpi, alreadyThere) {
  const size = cells * sceneDpi;
  const centre = await OBR.scene.grid.snapPosition(await viewportCenter(), 1, cells % 2 === 0, cells % 2 === 1);
  const { x, y } = staggerOffset(alreadyThere, sceneDpi);
  return { x: centre.x - size / 2 + x, y: centre.y - size / 2 + y };
}

// Adds a ready token (image, name, size, link to the sheet) in the middle of the user's view, always visible to the players.
export async function addTokenToScene(entry, sheet) {
  if (!(await OBR.scene.isReady())) throw new SceneTokenError("noScene");
  if (!entry.image) throw new SceneTokenError("noImage");
  const { name, cells, metadata } = tokenPlan(entry, sheet);
  const [size, sceneDpi, linked] = await Promise.all([
    loadImageSize(entry.image), OBR.scene.grid.getDpi(), OBR.scene.items.getItems((item) => item.metadata[SHEET_TOKEN_KEY] === entry.id),
  ]);
  const token = buildImage(
    { url: entry.image, width: size.width, height: size.height, mime: mapMime(entry.image) },
    { dpi: size.width / cells, offset: { x: size.width / 2, y: size.height / 2 } },
  )
    .name(name)
    .layer("CHARACTER")
    .metadata(metadata)
    .position(await topLeftPosition(cells, sceneDpi, linked.length))
    .build();
  await OBR.scene.items.addItems([token]);
}
