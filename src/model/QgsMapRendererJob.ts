/**
 * Abstract base class for map rendering implementations
 *
 * {@link https://api.qgis.org/api/classQgsMapRendererJob.html}
 */
export interface QgsMapRendererJob {
  /**
   * Triggers cancellation of the rendering job without blocking.
   *
   * @deprecated Same as {@link QgsMapRendererJob.cancelWithoutBlocking}: blocking the main
   * thread until the job has terminated could deadlock network requests of the render threads.
   */
  cancel(): void;

  /**
   * Triggers cancellation of the rendering job without blocking.
   */
  cancelWithoutBlocking(): void;

  /**
   * Tell whether the rendering job is currently running in background.
   * @returns True if the job is active, false otherwise.
   */
  isActive(): boolean;

  /**
   * Returns the total time it took to finish the job (in milliseconds)
   * @returns The rendering time in milliseconds.
   */
  renderingTime(): number;

  /**
   * Registers a callback function to be called when the map rendering job is finished.
   * @param callback The callback function to be called.
   */
  finished(callback: () => void): void;
}
