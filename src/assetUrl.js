// Absolute URL under the deploy base (GitHub Pages serves the app from /<repo>/, not from the root).
export const assetUrl = (path) => import.meta.env.BASE_URL + path;

// Item images are fetched by the Owlbear app itself, so the URL must be absolute (a path alone would resolve against owlbear.rodeo).
export const absoluteAssetUrl = (path) => new URL(assetUrl(path), location.origin).href;
