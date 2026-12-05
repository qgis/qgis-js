import {
  QgisModelConstructors,
  QgsMapRendererParallelJob,
  QgsRectangle,
  QgsLayerTreeGroup,
  QgsVectorLayer,
} from "./QgisModel";

import type { IdentifyMode, IdentifyResult } from "./QgisIdentify";

export interface LayerDefinitionResult {
  success: boolean;
  errorMessage: string;
}

/**
 * Common QGIS API which exposes the {@link QgisModelConstructors} and methods that can be accessed from both the public {@link QgisApi} and the {@link InternalQgisApi}.
 */
export interface CommonQgisApi extends QgisModelConstructors {
  /**
   * Loads a QGIS project file.
   *
   * Loading runs in the Qt event loop, so that layers which fetch data over the network
   * while loading (e.g. WMS capabilities) can wait for it. Await the result before using
   * the project.
   *
   * @param filename - The path to the QGIS project file.
   * @returns A promise that resolves to true if the project was loaded successfully, false otherwise.
   */
  loadProject(filename: string): Promise<boolean>;

  /**
   * Drops all layers, layouts and variables from the current project,
   * leaving an empty project ready to be populated from JS — useful when
   * building a project dynamically with `QgsVectorLayer.createMemoryLayer`
   * and `addMapLayer`.
   */
  clearProject(): void;

  /**
   * Register a layer (typically created by
   * `QgsVectorLayer.createMemoryLayer`) with the current project. The
   * project takes ownership of the underlying QGIS layer — do NOT call
   * `addMapLayer` twice with the same wrapper.
   *
   * @returns true if the layer was added.
   */
  addMapLayer(layer: QgsVectorLayer): boolean;

  /**
   * Loads a QGIS Layer Definition (.qlr) file into the project.
   *
   * Like {@link CommonQgisApi.loadProject}, loading runs in the Qt event loop.
   *
   * @param path - Path to the .qlr file on the virtual filesystem.
   * @param targetGroup - Optional target group to load into. Defaults to the root group.
   * @returns A promise of the result, indicating success or failure with an error message.
   */
  loadLayerDefinition(
    path: string,
    targetGroup?: QgsLayerTreeGroup,
  ): Promise<LayerDefinitionResult>;

  /**
   * Returns the full extent of the loaded project.
   *
   * @returns The full extent of the loaded project.
   */
  fullExtent(layerIds?: string[]): QgsRectangle;

  /**
   * Returns the default view extent of the loaded project, the initial map extent
   * stored in the project file, transformed to the CRS of the project.
   *
   * @returns The default view extent, or `null` if the project has none.
   */
  defaultViewExtent(): QgsRectangle | null;

  /**
   * Returns the SRID of the loaded project.
   *
   * @returns The SRID of the loaded project.
   */
  srid(): string;

  /**
   * Transforms a rectangle from one SRID to another.
   *
   * @param rect - The rectangle to transform.
   * @param inputSrid - The SRID of the input rectangle.
   * @param outputSrid - The SRID of the output rectangle.
   * @returns The transformed rectangle.
   */
  transformRectangle(
    rect: QgsRectangle,
    inputSrid: string,
    outputSrid: string,
  ): QgsRectangle;

  /**
   * Gets the current map theme of the current project.
   *
   * @returns The name of the current map theme. An empty string if no map theme is set.
   */
  getMapTheme(): string;

  /**
   * Sets a map theme of the current project.
   *
   * @param
   * @returns true if the map theme was loaded successfully, false otherwise.
   */
  setMapTheme(mapTheme: string): boolean;

  /**
   * Returns the global expression variables.
   *
   * These are system-level variables such as `qgis_version`, `qgis_locale`,
   * `qgis_os_name`, `qgis_platform`, etc.
   *
   * @returns A record of variable names to their string values.
   */
  globalVariables(): Record<string, string>;

  /**
   * Returns the project expression variables.
   *
   * These are project-level variables such as `project_crs`, `project_title`,
   * `project_filename`, `layer_ids`, `project_area_units`, etc.
   * Only available after a project has been loaded.
   *
   * @returns A record of variable names to their string values.
   */
  projectVariables(): Record<string, string>;

  /**
   * Sets global expression variables.
   *
   * Custom variables that will be available in all expression contexts.
   * Note: This replaces all custom global variables.
   *
   * @param variables - A record of variable names to their string values.
   */
  setGlobalVariables(variables: Record<string, string>): void;

  /**
   * Sets project expression variables.
   *
   * Custom variables that will be available in the project's expression contexts.
   * Note: This replaces all custom project variables.
   *
   * @param variables - A record of variable names to their string values.
   */
  setProjectVariables(variables: Record<string, string>): void;

  /**
   * Returns the root of the project's layer tree.
   *
   * @returns The root layer tree node.
   */
  layerTreeRoot(): QgsLayerTreeGroup;

  /**
   * Renders the full project legend as a PNG image.
   *
   * Like {@link CommonQgisApi.loadProject}, rendering runs in the Qt event loop, so that
   * legend graphics of WMS layers (GetLegendGraphic) can be downloaded.
   *
   * @param dpi - The DPI for rendering the legend.
   * @param layerIds - Optional IDs of the layers to include. Defaults to the whole layer tree.
   * @returns A promise of a base64 data URL of the legend PNG, or an empty string if the legend is empty.
   */
  renderLegend(dpi: number, layerIds?: string[]): Promise<string>;

  /**
   * Identifies vector features intersecting a rectangle, walking visible
   * layers in top-down render order. Mirrors the core of QGIS's
   * `QgsMapToolIdentify::identifyVectorLayer` without the GUI dependency.
   *
   * The rect is interpreted in `rectSrid`; per-layer queries reproject it
   * into each layer's CRS. Returned feature geometries are in `rectSrid`.
   *
   * Uses `setFilterRect` plus exact geometry intersection
   * (`Qgis::FeatureRequestFlag::ExactIntersect`). When the data provider
   * supports a spatial index, the rectangle hint lets it skip a full-layer
   * scan; providers without an index will fall back to scanning.
   *
   * @param rect - The hit-box rectangle.
   * @param rectSrid - SRID of the rectangle (e.g. the map's project CRS).
   * @param mode - See {@link IdentifyMode}.
   */
  identify(
    rect: QgsRectangle,
    rectSrid: string,
    mode: IdentifyMode,
  ): IdentifyResult[];
}

/**
 * The QgisApiAdapter provides convenience methods in addition to the CommonQgisApi.
 */
export interface QgisApiAdapter {
  /**
   * Renders an image of the loaded project.
   *
   * @param srid - The SRID of the image.
   * @param extent - The extent of the image.
   * @param width - The width of the image.
   * @param height - The height of the image.
   * @param pixelRatio - The optional pixel ratio of the image which defaults to 1.
   * @returns The rendered tile as an ImageData object.
   */
  renderImage(
    srid: string,
    extent: QgsRectangle,
    width: number,
    height: number,
    pixelRatio?: number,
    layerIds?: string[],
  ): Promise<ImageData>;

  /**
   * Renders a tile of the loaded project in the XYZ scheme (EPSG:3857).
   *
   * @param x - The x coordinate of the tile.
   * @param y - The y coordinate of the tile.
   * @param z - The z coordinate of the tile.
   * @param tileSize - The optional size of the tile which defaults to 256.
   * @param pixelRatio - The optional pixel ratio of the tile which defaults to 1.
   * @param extentBufferFactor - The optional extent buffer factor of the tile which defaults to 0.
   * @param layerIds - Optional array of layer IDs to render. If omitted, renders all visible layers.
   * @returns The rendered tile as an ImageData object.
   */
  renderXYZTile(
    x: number,
    y: number,
    z: number,
    tileSize?: number,
    pixelRatio?: number,
    extentBufferFactor?: number,
    layerIds?: string[],
  ): Promise<ImageData>;

  /**
   * Renders an image of the loaded project and provides a QgsMapRendererParallelJob object to monitor the rendering progress and to retrieve preview images.
   *
   * @param srid - The SRID of the image.
   * @param extent - The extent of the image.
   * @param width - The width of the image.
   * @param height - The height of the image.
   * @param pixelRatio - The optional pixel ratio of the image which defaults to 1.
   * @returns A QgsMapRendererParallelJob object that can be used to monitor the rendering progress and to retrieve preview images.
   * The job is deleted once its `finished` callbacks have returned: afterwards `isActive()` returns false,
   * `cancel()` does nothing, `renderingTime()` returns the final time, and `renderedImage()` and `finished()` throw.
   */
  renderJob(
    srid: string,
    extent: QgsRectangle,
    width: number,
    height: number,
    pixelRatio: number,
    layerIds?: string[],
  ): QgsMapRendererParallelJob;

  /**
   * Returns the map themes of the loaded project.
   *
   * @returns The map themes of the loaded project.
   */
  mapThemes(): readonly string[];
}

/**
 * Interface representing the public QgisApi.
 */
export interface QgisApi extends CommonQgisApi, QgisApiAdapter {}

/**
 * The internal Qgis API which can be accessed from the QgisRuntimeModule
 *
 * This interface is not a stable API and may change at any time. Use the public {@link QgisApi} instead.
 */
export interface InternalQgisApi extends CommonQgisApi {
  renderImage(
    srid: string,
    extent: QgsRectangle,
    width: number,
    height: number,
    pixelRatio: number,
    callback: (tileData: Uint8Array) => void,
    layerIds?: string[],
  ): void;
  renderXYZTile(
    x: number,
    y: number,
    z: number,
    tileSize: number,
    pixelRatio: number,
    extentBuffer: number,
    callback: (tileData: Uint8Array) => void,
    layerIds?: string[],
  ): number;
  renderJob(
    srid: string,
    extent: QgsRectangle,
    width: number,
    height: number,
    pixelRatio: number,
    layerIds?: string[],
  ): InternalQgsMapRendererParallelJob;
  mapThemes(): any;
}

export interface InternalQgsMapRendererParallelJob extends QgsMapRendererParallelJob {
  destroyed(callback: () => void): void;
}
