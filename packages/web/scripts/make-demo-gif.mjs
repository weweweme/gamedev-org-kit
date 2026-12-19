// Turns the frames from e2e/readme-images.e2e.ts into docs/images/demo.gif (8 fps, 800 px wide).
import { execFileSync } from "node:child_process";
import { rmSync } from "node:fs";
import { join } from "node:path";

const images = join(import.meta.dirname, "..", "..", "..", "docs", "images");
const frames = join(images, ".frames");
const palette = join(frames, "palette.png");
const input = ["-framerate", "8", "-i", join(frames, "%04d.jpg")];
const scale = "scale=800:-1:flags=lanczos";
execFileSync("ffmpeg", [
  "-y",
  "-loglevel",
  "error",
  ...input,
  "-vf",
  `${scale},palettegen=max_colors=128`,
  palette,
]);
execFileSync("ffmpeg", [
  "-y",
  "-loglevel",
  "error",
  ...input,
  "-i",
  palette,
  "-lavfi",
  `${scale}[x];[x][1:v]paletteuse=dither=bayer:bayer_scale=4`,
  join(images, "demo.gif"),
]);
rmSync(frames, { recursive: true, force: true });
console.log("wrote docs/images/demo.gif");
