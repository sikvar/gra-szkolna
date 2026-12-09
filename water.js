// Hand-drawn water tank: a stack of frames that crossfade as the level rises.
// Frames are numbered 0 (empty) to 9 (full). Add a file img/water-N.jpg and list N
// here as soon as it is drawn; the levels in between blend into the nearest frames.
const WATER_FRAMES = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9];

function createWaterTank(container) {
  const top = WATER_FRAMES[WATER_FRAMES.length - 1];
  const images = WATER_FRAMES.map((n) => {
    const img = document.createElement("img");
    img.src = `img/water-${n}.jpg`;
    img.alt = "";
    container.appendChild(img);
    return img;
  });

  // level is 0..1; instant skips the fade (used to restore the last known level)
  function set(level, instant = false) {
    const position = Math.min(Math.max(level, 0), 1) * top;
    let upper = WATER_FRAMES.findIndex((n) => n >= position);
    if (upper === -1) upper = WATER_FRAMES.length - 1;
    const lower = Math.max(upper - 1, 0);
    const span = WATER_FRAMES[upper] - WATER_FRAMES[lower];
    const mix = span === 0 ? 1 : (position - WATER_FRAMES[lower]) / span;

    container.classList.toggle("instant", instant);
    images.forEach((img, i) => {
      // the lower frame stays solid underneath while the upper one fades in
      img.style.opacity = i === upper ? mix : i === lower ? 1 : 0;
    });
    if (instant) container.offsetHeight; // apply before the fade is turned back on
    if (instant) container.classList.remove("instant");
  }

  set(0, true);
  return { set };
}
