export interface QgsLayerTreeModelLegendNode {
  isValid(): boolean;
  label(): string;
  /**
   * Renders the symbol of this legend entry as a PNG image of `size` × `size` pixels. For WMS
   * layers it downloads the legend graphic of the server (GetLegendGraphic), which keeps its own
   * size.
   *
   * @returns A promise of a base64 data URL, or an empty string if there is no symbol.
   */
  symbolImage(size: number): Promise<string>;
}
