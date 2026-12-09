import sharp from "sharp";
import { readFileSync } from "node:fs";

const svg = readFileSync("/home/z/my-project/public/icon.svg");

for (const size of [192, 512]) {
  const out = `/home/z/my-project/public/icon-${size}.png`;
  await sharp(svg, { density: 300 })
    .resize(size, size)
    .png()
    .toFile(out);
  console.log("wrote", out);
}
// Small favicon raster for older browsers.
await sharp(svg, { density: 300 }).resize(64, 64).png().toFile("/home/z/my-project/public/icon-64.png");
console.log("wrote /home/z/my-project/public/icon-64.png");
