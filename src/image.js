// Rasterizes the price table SVG (built in Worker.js) to PNG
// with resvg-wasm, so every channel message can be followed
// by a downloadable image file of the same prices.

import { Resvg, initWasm } from "@resvg/resvg-wasm";
import wasm from "@resvg/resvg-wasm/index_bg.wasm";

import { buildPriceImageSvg } from "../Worker.js";
import {
  VAZIR_EXTRABOLD,
  VAZIR_BOLD,
  VAZIR_MEDIUM,
  VAZIR_REGULAR,
  DEJAVU_BOLD,
} from "./fonts.js";

let ready = null;

function base64ToBytes(base64) {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);

  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }

  return bytes;
}

const fontBuffers = [
  base64ToBytes(VAZIR_EXTRABOLD),
  base64ToBytes(VAZIR_BOLD),
  base64ToBytes(VAZIR_MEDIUM),
  base64ToBytes(VAZIR_REGULAR),
  base64ToBytes(DEJAVU_BOLD),
];

export async function renderPricePng(data, channel) {
  if (!ready) {
    ready = initWasm(wasm);
  }

  await ready;

  const svg = buildPriceImageSvg(data, channel);

  const resvg = new Resvg(svg, {
    font: {
      fontBuffers,
      defaultFontFamily: "Vazirmatn",
    },
  });

  return resvg.render().asPng();
}
