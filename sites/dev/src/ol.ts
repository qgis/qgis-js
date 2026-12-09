import { QgisApi } from "qgis-js";

import {
  QgisJobDataSource,
  QgisCanvasDataSource,
  QgisXYZDataSource,
} from "@qgis-js/ol";

import { projectExtent } from "./extent";

import Map from "ol/Map.js";
import View from "ol/View.js";

import WebGLTileLayer from "ol/layer/WebGLTile.js";
import ImageLayer from "ol/layer/Image";

import XYZ from "ol/source/XYZ.js";

import Projection from "ol/proj/Projection.js";

import {
  ScaleLine,
  FullScreen,
  defaults as defaultControls,
} from "ol/control.js";

// @ts-ignore
import("ol/ol.css");

const animationDuration = 500;

const useBaseMap = true;

// the demos recreate their map for each project, the old one has to release its target and its WebGL contexts
function disposeMap(map: Map | undefined) {
  if (!map) return;
  map.getAllLayers().forEach((layer) => layer.dispose());
  map.dispose();
}

export function olDemoXYZ(
  target: HTMLDivElement,
  api: QgisApi,
): { init: () => void; update: () => void; render: () => void } {
  let view: View | undefined = undefined;
  let map: Map | undefined = undefined;
  let layer: WebGLTileLayer | undefined = undefined;
  let source: QgisXYZDataSource | undefined = undefined;

  const getBbox = () => {
    const initialSrid = api.srid();
    const initialExtent = projectExtent(api);
    return !initialExtent || initialSrid === "EPSG:3857"
      ? initialExtent
      : api.transformRectangle(initialExtent, initialSrid, "EPSG:3857");
  };

  const init = () => {
    disposeMap(map);
    target.classList.remove("spinner");

    const center = getBbox()?.center();

    view = new View({
      center: center ? [center.x, center.y] : [0, 0],
      zoom: center ? 10 : 2,
    });

    source = new QgisXYZDataSource(api, {
      debug: false,
      extentBufferFactor: () => {
        const input = document.getElementById(
          "extentBufferFactor",
        ) as HTMLInputElement;
        return input.valueAsNumber;
      },
    });

    ((layer = new WebGLTileLayer({
      source,
    })),
      (map = new Map({
        target,
        view,
        controls: defaultControls().extend([new ScaleLine(), new FullScreen()]),
        layers: [
          layer,
          new WebGLTileLayer({
            visible: useBaseMap,
            source: new XYZ({
              url: `https://tile.openstreetmap.org/{z}/{x}/{y}.png`,
            }),
            style: {
              saturation: ["var", "saturation"],
              variables: {
                saturation: -0.75,
              },
            },
          }),
        ].reverse(),
      })));

    map.on("loadstart", function () {
      target.classList.add("spinner");
    });
    map.on("loadend", function () {
      target.classList.remove("spinner");
    });

    map.once("precompose", function (_event) {
      // fit the view to the extent of the data once the map gets actually rendered
      update();
    });
  };

  const update = () => {
    const bbox = getBbox();
    if (bbox) {
      view!.fit([bbox.xMinimum, bbox.yMinimum, bbox.xMaximum, bbox.yMaximum], {
        duration: animationDuration,
      });
    }
    setTimeout(() => {
      render();
    }, 0);
  };

  const render = () => {
    source?.clear();
    layer?.getRenderer()?.clearCache();
    layer?.changed();
  };

  const xyzBaseMapCheckbox = document.getElementById(
    "xyzBaseMap",
  ) as HTMLInputElement | null;
  if (xyzBaseMapCheckbox) {
    xyzBaseMapCheckbox.addEventListener("change", () => {
      if (map)
        map.getLayers().getArray()[0].setVisible(xyzBaseMapCheckbox.checked);
    });
  }

  init();

  return {
    init,
    update,
    render,
  };
}

export function olDemoCanvas(
  target: HTMLDivElement,
  api: QgisApi,
): { init: () => void; update: () => void; render: () => void } {
  let map: Map | undefined = undefined;
  let source: QgisCanvasDataSource | undefined = undefined;

  const init = () => {
    disposeMap(map);
    target.classList.remove("spinner");

    const projection = new Projection({
      code: api.srid(),
      // TODO map unit of QgsCoordinateReferenceSystem to ol unit
      // https://api.qgis.org/api/classQgsCoordinateReferenceSystem.html#ad57c8a9222c27173c7234ca270306128
      // https://openlayers.org/en/latest/apidoc/module-ol_proj_Units.html
      units: "m",
    });

    const bbox = projectExtent(api);
    const center = bbox?.center();

    const view = new View({
      projection,
      center: center ? [center.x, center.y] : [0, 0],
      zoom: center ? 10 : 2,
    });

    source = new QgisCanvasDataSource(api, {
      projection,
    });

    map = new Map({
      target,
      view,
      controls: defaultControls().extend([new ScaleLine(), new FullScreen()]),
      layers: [new ImageLayer({ source })],
    });

    map.on("loadstart", function () {
      target.classList.add("spinner");
    });
    map.on("loadend", function () {
      target.classList.remove("spinner");
    });

    map.once("precompose", function (_event) {
      if (!bbox) return;
      view.fit([bbox.xMinimum, bbox.yMinimum, bbox.xMaximum, bbox.yMaximum], {
        duration: animationDuration,
      });
    });
  };

  // recreate the entire map on each update to get new projections working
  const update = () => {
    init();
  };

  // render the view again, the map keeps the last image until the new one is ready
  const render = () => {
    source?.refresh();
  };

  init();

  return {
    init,
    update,
    render,
  };
}

export function olPreview(
  target: HTMLDivElement,
  api: QgisApi,
): { init: () => void; update: () => void; render: () => void } {
  let map: Map | undefined = undefined;
  let source: QgisJobDataSource | undefined = undefined;

  const inputPreview = document.getElementById(
    "previewRendering",
  ) as HTMLInputElement;
  const inputTimeout = document.getElementById(
    "previewTimeout",
  ) as HTMLInputElement;
  const inputOverlay = document.getElementById(
    "previewOverlay",
  ) as HTMLInputElement;

  const showSpinner = () => target.classList.add("spinner");
  const hideSpinner = () => target.classList.remove("spinner");

  const init = () => {
    // the jobs of the previous source must neither keep rendering nor report into the new map
    source?.killPendingJobs();
    disposeMap(map);
    source?.dispose();
    hideSpinner();

    const projection = new Projection({
      code: api.srid(),
      // TODO map unit of QgsCoordinateReferenceSystem to ol unit
      // https://api.qgis.org/api/classQgsCoordinateReferenceSystem.html#ad57c8a9222c27173c7234ca270306128
      // https://openlayers.org/en/latest/apidoc/module-ol_proj_Units.html
      units: "m",
    });

    const bbox = projectExtent(api);
    const center = bbox?.center();

    const view = new View({
      projection,
      center: center ? [center.x, center.y] : [0, 0],
      zoom: center ? 10 : 2,
    });

    source = new QgisJobDataSource(api, {
      preview: inputPreview?.checked,
      previewTimeout: inputTimeout?.valueAsNumber,
      previewOverlay: inputOverlay?.checked,
      projection,
    });
    source.addEventListener("jobstart", showSpinner);
    source.addEventListener("jobend", hideSpinner);

    map = new Map({
      target,
      view,
      controls: defaultControls().extend([new ScaleLine(), new FullScreen()]),
      layers: [new ImageLayer({ source })],
    });

    map.once("precompose", function (_event) {
      if (!bbox) return;
      view.fit([bbox.xMinimum, bbox.yMinimum, bbox.xMaximum, bbox.yMaximum], {
        duration: animationDuration,
      });
    });
  };

  // recreate the entire map on each update to get new projections working
  const update = () => {
    init();
  };

  inputPreview?.addEventListener("change", () => update());
  inputTimeout?.addEventListener("change", () => update());
  inputOverlay?.addEventListener("change", () => update());

  // render the view again, the last complete image stays as preview overlay until the job is done
  const render = () => {
    source?.refresh();
  };

  init();

  return {
    init,
    update,
    render,
  };
}
