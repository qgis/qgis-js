import { QgisApi } from "qgis-js";

import type { QgsRectangle } from "qgis-js";

function isValid(rect: QgsRectangle): boolean {
  const { xMinimum, yMinimum, xMaximum, yMaximum } = rect;
  return (
    [xMinimum, yMinimum, xMaximum, yMaximum].every(Number.isFinite) &&
    xMinimum < xMaximum &&
    yMinimum < yMaximum
  );
}

/**
 * The extent to show a project at: its default view extent, else its full
 * extent; `null` if neither is a valid rectangle (e.g. an inverted layer
 * extent stored in the project file).
 */
export function projectExtent(api: QgisApi): QgsRectangle | null {
  const defaultView = api.defaultViewExtent();
  if (defaultView && isValid(defaultView)) return defaultView;
  const full = api.fullExtent();
  return isValid(full) ? full : null;
}
