// Worker entry point: the core logic in Worker.js plus the
// PNG price-image renderer.

import worker, { setImageRenderer } from "../Worker.js";
import { renderPricePng } from "./image.js";

setImageRenderer(renderPricePng);

export default worker;
