import type { QgsLayerTreeNode } from "./QgsLayerTreeNode";
import type { QgsLayerTreeLayer } from "./QgsLayerTreeLayer";

export interface QgsLayerTreeGroup extends QgsLayerTreeNode {
  isMutuallyExclusive: boolean;

  findLayers(): QgsLayerTreeLayer[];
  findGroup(name: string): QgsLayerTreeGroup | null;
  findLayer(layerId: string): QgsLayerTreeLayer | null;
  /**
   * Renders the legend of this group as a PNG image, see `QgisApi.renderLegend`.
   *
   * @returns A promise of a base64 data URL, or an empty string if the legend is empty.
   */
  renderLegend(dpi: number): Promise<string>;
}
