// Every Mat created inside `work` is freed when it ends, also when it throws: OpenCV memory is not garbage collected.
export function withMats(work) {
  const mats = [];
  const own = (mat) => (mats.push(mat), mat);
  try {
    return work(own);
  } finally {
    mats.forEach((mat) => mat.delete());
  }
}
