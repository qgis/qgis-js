import {
  InternalQgisApi,
  QgisApi,
  QgisApiAdapter,
} from "../../../src/api/QgisApi";
import { QgsRectangle } from "../../../src/api/QgisModel";

import { threadPoolSize } from "./runtime";

import pLimit from "p-limit";
import type { LimitFunction } from "p-limit";

// tileData is a view into the wasm heap, which is freed after the callback: copy it right away.
// slice() of a view of the same type copies the memory in one go instead of converting each element
function copyPixels(tileData: Uint8Array): Uint8ClampedArray<ArrayBuffer> {
  return new Uint8ClampedArray(
    tileData.buffer,
    tileData.byteOffset,
    tileData.length,
  ).slice();
}

export class QgisApiAdapterImplementation implements QgisApiAdapter {
  private readonly _api: InternalQgisApi;
  private readonly _threadPoolSize: number;
  private readonly _limit: LimitFunction;

  constructor(api: InternalQgisApi) {
    this._api = api;
    this._threadPoolSize = threadPoolSize();
    this._limit = pLimit(this._threadPoolSize);
  }

  protected runLimited<T>(fn: () => Promise<T>): Promise<T> {
    return this._limit(fn);
  }

  renderImage(
    srid: string,
    extent: QgsRectangle,
    width: number,
    height: number,
    pixelRatio: number = window?.devicePixelRatio || 1,
    layerIds?: string[],
  ): Promise<ImageData> {
    return this.runLimited(() => {
      return new Promise((resolve) => {
        this._api.renderImage(
          srid,
          extent,
          width,
          height,
          pixelRatio,
          (tileData) => {
            const imageData = new ImageData(
              copyPixels(tileData),
              width,
              height,
            );
            resolve(imageData);
          },
          layerIds,
        );
      });
    });
  }
  renderXYZTile(
    x: number,
    y: number,
    z: number,
    tileSize: number = 256,
    pixelRatio: number = window?.devicePixelRatio || 1,
    extentBuffer: number = 0,
    layerIds?: string[],
  ): Promise<ImageData> {
    return this.runLimited(() => {
      return new Promise((resolve) => {
        this._api.renderXYZTile(
          x,
          y,
          z,
          tileSize,
          pixelRatio,
          extentBuffer,
          (tileData) => {
            const imageData = new ImageData(
              copyPixels(tileData),
              tileSize,
              tileSize,
            );
            resolve(imageData);
          },
          layerIds,
        );
      });
    });
  }

  mapThemes(): readonly string[] {
    const mapLayersRaw = this._api.mapThemes();
    const result = new Array<string>(mapLayersRaw.size());
    for (let i = 0; i < mapLayersRaw.size(); i++) {
      result[i] = mapLayersRaw.get(i);
    }
    return result;
  }
}

export function getQgisApiProxy(api: InternalQgisApi): QgisApi {
  const adapter = new QgisApiAdapterImplementation(api);

  return new Proxy<QgisApi>(
    // @ts-ignore
    {},
    {
      has(_target, property) {
        return property in adapter || property in api;
      },
      get(_target, property) {
        if (property in adapter) {
          // @ts-ignore
          return adapter[property];
        } else if (property in api) {
          // @ts-ignore
          return api[property];
        }
      },
    },
  );
}
