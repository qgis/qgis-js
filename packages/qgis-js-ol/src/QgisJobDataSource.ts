import type { QgisApi } from "qgis-js";

import ImageSource, { Options } from "ol/source/Image";
import type BaseEvent from "ol/events/Event";
import ImageWrapper from "ol/Image";
import { getWidth, getHeight, getCenter, containsExtent } from "ol/extent";
import {
  create as createTransform,
  compose as composeTransform,
} from "ol/transform";

export interface QgisJobDataSourceOptions extends Options {
  /**
   * Optional array of layer IDs to render. If omitted, renders all visible layers.
   */
  layerIds?: string[];

  /**
   * Specifies whether to enable preview mode.
   * (default: true)
   */
  preview?: boolean;

  /**
   * Specifies the minimum time to wait before rendering the next preview (in milliseconds).
   * (default: 200)
   */
  previewTimeout?: number;

  /**
   * A preview blocks the main thread (compose, copy, putImageData): wait at least this many times
   * as long as the last preview took before rendering the next one, so that large previews don't
   * take more than about a fifth of the main thread. Set to 0 to always wait `previewTimeout`.
   * (default: 4)
   */
  previewCostFactor?: number;

  /**
   * Specifies whether to enable overlay of the last fully rendered image on top of the previews.
   * (default: true)
   */
  previewOverlay?: boolean;
}

/**
 * Fires `jobstart` when it starts a render job and `jobend` once none of its jobs is running anymore.
 */
export class QgisJobDataSource extends ImageSource {
  protected api: QgisApi;
  protected layerIds: string[] | undefined;

  protected preview: boolean;
  protected previewTimeout: number;
  protected previewCostFactor: number;
  protected previewOverlay: boolean;

  private lastImage: ImageWrapper | null = null;

  private jobs: { cancel: () => void }[] = [];

  constructor(api: QgisApi, options: QgisJobDataSourceOptions = {}) {
    super({
      loader: (extent, resolution, requestPixelRatio) => {
        return new Promise(async (resolve) => {
          this.dispatchEvent("jobstart");

          this.killPendingJobs();

          const pixelRatio = requestPixelRatio || window?.devicePixelRatio || 1;
          const imageResolution = resolution / pixelRatio;
          const width = Math.round(getWidth(extent) / imageResolution);
          const height = Math.round(getHeight(extent) / imageResolution);

          const canvas = document.createElement("canvas");

          canvas.width = width;
          canvas.height = height;
          const ctx = canvas.getContext("2d");

          const job = api.renderJob(
            this.getProjection()?.getCode() || "EPSG:3857",
            new api.QgsRectangle(extent[0], extent[1], extent[2], extent[3]),
            width,
            height,
            pixelRatio,
            this.layerIds,
          );
          // the job is deleted once its finished callbacks have run, so it must not be used afterwards
          let done = false;
          // set when a newer job replaces this one
          let superseded = false;
          const pending = {
            cancel: () => {
              superseded = true;
              if (!done && job.isActive()) job.cancelWithoutBlocking();
            },
          };
          this.jobs.push(pending);

          const putRenderedImage = () => {
            const data = job.renderedImage();
            if (data.length !== width * height * 4) return;
            ctx!.putImageData(new ImageData(data, width, height), 0, 0);
          };

          if (this.preview) {
            const schedulePreivew = () => {
              requestAnimationFrame(() => {
                if (!done && !superseded && job.isActive()) {
                  const previewStart = performance.now();

                  // if the preview will be entirely overlaid (e.g. on zooming in), we can skip preview rendering
                  const skipPreviewRendering =
                    this.previewOverlay &&
                    this.lastImage &&
                    containsExtent(this.lastImage.getExtent(), extent);

                  if (!skipPreviewRendering) {
                    putRenderedImage();
                  }

                  if (this.previewOverlay && this.lastImage) {
                    const lastImageToDraw = this.lastImage.getImage();
                    if (lastImageToDraw) {
                      const imageExtent = this.lastImage.getExtent();
                      const imageResolution = this.lastImage.getResolution();
                      const [imageResolutionX, imageResolutionY] =
                        Array.isArray(imageResolution)
                          ? imageResolution
                          : [imageResolution, imageResolution];
                      const imagePixelRatio = this.lastImage.getPixelRatio();

                      const viewCenter = getCenter(extent);

                      const scaleX =
                        (pixelRatio * imageResolutionX) /
                        (resolution * imagePixelRatio);
                      const scaleY =
                        (pixelRatio * imageResolutionY) /
                        (resolution * imagePixelRatio);

                      const tempTransform = createTransform();
                      const transform = composeTransform(
                        tempTransform,
                        width / 2,
                        height / 2,
                        scaleX,
                        scaleY,
                        0,
                        (imagePixelRatio * (imageExtent[0] - viewCenter[0])) /
                          imageResolutionX,
                        (imagePixelRatio * (viewCenter[1] - imageExtent[3])) /
                          imageResolutionY,
                      );

                      const dw = lastImageToDraw.width * transform[0];
                      const dh = lastImageToDraw.height * transform[3];

                      const dx = transform[4];
                      const dy = transform[5];

                      ctx!.drawImage(
                        lastImageToDraw,
                        0,
                        0,
                        +lastImageToDraw.width,
                        +lastImageToDraw.height,
                        dx,
                        dy,
                        dw,
                        dh,
                      );
                    }
                  }

                  this.changed();

                  resolve(canvas); // will have no effect if the canvas is already resolved

                  // schedule the next preview if necessary and the job is still active
                  if (!skipPreviewRendering && !done && job.isActive()) {
                    const previewCost = performance.now() - previewStart;
                    setTimeout(
                      schedulePreivew,
                      Math.max(
                        this.previewTimeout,
                        previewCost * this.previewCostFactor,
                      ),
                    );
                  }
                }
              });
            };
            schedulePreivew();
          }

          job.finished(() => {
            done = true;

            // remove the job from the list of pending jobs
            this.jobs = this.jobs.filter((j) => j !== pending);

            // keep the (partial) image of a replaced job out of the view
            if (superseded) {
              resolve(canvas);
              this.dispatchJobEnd();
              return;
            }

            putRenderedImage();

            // store the current canvas to reuse it in upcoming previews
            if (this.preview && this.previewOverlay) {
              this.lastImage = this.image;
            }

            this.changed();

            resolve(canvas); // will have no effect if the canvas is already resolved

            this.dispatchJobEnd();
          });
        });
      },
      ...options,
    });

    this.api = api;
    this.layerIds = options.layerIds;
    this.preview =
      typeof options.preview !== "undefined" ? options.preview : true;
    this.previewTimeout =
      typeof options.previewTimeout !== "undefined"
        ? options.previewTimeout
        : 200;
    this.previewCostFactor =
      typeof options.previewCostFactor !== "undefined"
        ? options.previewCostFactor
        : 4;
    this.previewOverlay =
      typeof options.previewOverlay !== "undefined"
        ? options.previewOverlay
        : true;
  }

  /**
   * Cancels the running job and drops the cached image, so that the next frame starts a new job.
   * The last complete image is kept as preview overlay.
   */
  override refresh() {
    this.killPendingJobs();
    this.image = null;
    super.refresh();
  }

  // OL keeps listening to an image that a newer one replaced: once the old image has loaded, the
  // source would no longer count as loading (and the map would fire loadend) while the new one
  // still loads
  protected override handleImageChange(event: BaseEvent) {
    if (event.target !== this.image) return;
    super.handleImageChange(event);
  }

  private dispatchJobEnd() {
    // a replaced job can finish while the job that replaced it is still running
    if (this.jobs.length === 0) this.dispatchEvent("jobend");
  }

  public killPendingJobs() {
    const jobs = this.jobs;
    this.jobs = [];
    for (const job of jobs) job.cancel();
  }
}
