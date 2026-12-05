import type { QgsLayerTreeModelLegendNode } from "./QgsLayerTreeModelLegendNode";
import type { QgsLayerTreeNode } from "./QgsLayerTreeNode";
import type { QgsMapLayer } from "./QgsMapLayer";

export interface QgsLayerTreeLayer extends QgsLayerTreeNode {
  layerId(): string;
  layer(): QgsMapLayer | null;
  legendNodes(): QgsLayerTreeModelLegendNode[];
  /**
   * Renders the legend of this layer as a PNG image, see `QgisApi.renderLegend`.
   *
   * @returns A promise of a base64 data URL, or an empty string if the legend is empty.
   */
  renderLegend(dpi: number): Promise<string>;
}
