import { QgisApi } from "qgis-js";

import type { QgsRectangle } from "qgis-js";

import { projectExtent } from "./extent";

const mapScaleFactor = 1.5;
const mapMoveFactor = 0.1;

export function jsDemo(
  canvas: HTMLCanvasElement,
  api: QgisApi,
): { update: () => void; render: () => void } {
  let lastExtent: QgsRectangle | null = null;

  // ensure pixel perfect rendering
  // see https://web.dev/articles/device-pixel-content-box
  const observer = new ResizeObserver((entries) => {
    const entry = entries.find((e) => e.target === canvas);
    const size = entry?.devicePixelContentBoxSize?.[0];
    if (size) {
      canvas.width = size.inlineSize;
      canvas.height = size.blockSize;
    }
    renderMap();
  });
  try {
    observer.observe(canvas, { box: "device-pixel-content-box" });
  } catch {
    observer.observe(canvas); // Safari: content-box only
  }

  async function renderMap() {
    var devicePixelRatio = window.devicePixelRatio || 1;
    var cssRect = canvas.getBoundingClientRect();
    const imageWidth = cssRect.width * devicePixelRatio;
    const imageHeight = cssRect.height * devicePixelRatio;

    if (imageWidth && imageHeight && lastExtent) {
      const image = await api.renderImage(
        api.srid(),
        lastExtent,
        imageWidth,
        imageHeight,
        window.devicePixelRatio,
      );

      const context = canvas.getContext("2d");
      canvas.width = imageWidth;
      canvas.height = imageHeight;
      context!.scale(devicePixelRatio, devicePixelRatio);
      context!.putImageData(image, 0, 0);
    }
  }

  document.getElementById("zoomin")!.onclick = function () {
    lastExtent?.scale(1 / mapScaleFactor);
    renderMap();
  };
  document.getElementById("zoomout")!.onclick = function () {
    lastExtent?.scale(mapScaleFactor);
    renderMap();
  };
  document.getElementById("panleft")!.onclick = function () {
    lastExtent?.move(
      (lastExtent!.xMaximum - lastExtent!.xMinimum) * mapMoveFactor,
      0,
    );
    renderMap();
  };
  document.getElementById("panright")!.onclick = function () {
    lastExtent?.move(
      -(lastExtent!.xMaximum - lastExtent!.xMinimum) * mapMoveFactor,
      0,
    );
    renderMap();
  };
  document.getElementById("panup")!.onclick = function () {
    lastExtent?.move(
      0,
      -(lastExtent!.yMaximum - lastExtent!.yMinimum) * mapMoveFactor,
    );
    renderMap();
  };
  document.getElementById("pandown")!.onclick = function () {
    lastExtent?.move(
      0,
      (lastExtent!.yMaximum - lastExtent!.yMinimum) * mapMoveFactor,
    );
    renderMap();
  };

  function onStart() {
    lastExtent = projectExtent(api);
    renderMap();
  }

  onStart();

  return {
    update: () => {
      onStart();
    },
    render: () => {
      renderMap();
    },
  };
}
