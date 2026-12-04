import { QgsMapRendererJob } from "./QgsMapRendererJob";

/**
 * Intermediate base class adding functionality that allows client to query the rendered image
 *
 * {@link https://api.qgis.org/api/classQgsMapRendererQImageJob.html}
 */
export interface QgsMapRendererQImageJob extends QgsMapRendererJob {
  /**
   * Returns the (preview or final) rendered image as RGBA pixels
   * @returns A copy of the rendered image, ready for `new ImageData(pixels, width, height)`.
   */
  renderedImage(): Uint8ClampedArray<ArrayBuffer>;
}
