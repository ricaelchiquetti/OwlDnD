// OpenCV.js is a ~15 MB file of its own: it is only fetched the first time something needs it, and a failed load is not cached.
let loading = null;

export function loadOpenCv() {
  loading ??= import("@techstark/opencv-js").then(async (module) => {
    let cv = module.default ?? module;
    if (cv instanceof Promise) return cv;
    if (!cv.Mat) await new Promise((resolve) => (cv.onRuntimeInitialized = resolve));
    return cv;
  });
  loading.catch(() => (loading = null));
  return loading;
}
