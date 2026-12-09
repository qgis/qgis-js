import { getQgisApiProxy } from "./QgisApiAdapter";

import { threadPoolSize } from "./runtime";
import type {
  QgisRuntime,
  QgisRuntimeConfig,
  QgisRuntimeModule,
} from "./runtime";

import type { EmscriptenRuntimeModule } from "./emscripten";

/**
 * Emscripten module configuration
 */
interface QtAppConfig {}

/**
 * Interface for a Emscripten module that creates a Qt app instance.
 */
interface QtRuntimeFactory {
  createQtAppInstance(config: QtAppConfig): Promise<QgisRuntimeModule>;
}

/**
 * Loads the QtRuntimeFactory Emscripten module with the given prefix.
 *
 * @param mainScriptPath - The import path of the main script
 * @returns A promise that resolves with the QtRuntimeFactory module.
 */
function loadModule(mainScriptPath: string): Promise<QtRuntimeFactory> {
  return new Promise(async (resolve, reject) => {
    try {
      // resolve the path against the document, because a dynamic import would resolve it
      // against this module instead (which would break a relative "prefix", since this
      // module usually does not live in the same directory as the document)
      const mainScriptUrl = new URL(
        mainScriptPath,
        typeof document !== "undefined" ? document.baseURI : import.meta.url,
      ).href;

      // the magic comments prevent bundlers from processing the runtime
      // (importing it with an eval-based hack would be blocked by a strict CSP, see #65)
      const createQtAppInstance = (
        await import(/* @vite-ignore */ /* webpackIgnore: true */ mainScriptUrl)
      ).default;
      resolve({
        createQtAppInstance,
      });
    } catch (error) {
      reject(error);
    }
  });
}

function megabytes(bytes: number): string {
  return `${(bytes / 1048576).toFixed(2)} MB`;
}

/**
 * Formats a download progress, without the total if it is unknown (0) or exceeded (a compressed
 * response streams more bytes than its Content-Length).
 */
function progress(loaded: number, total: number): string {
  return total > 0 && loaded <= total
    ? `${megabytes(loaded)} of ${megabytes(total)}`
    : megabytes(loaded);
}

// Emscripten reports the download of the data file in bytes as "Downloading data... (loaded/total)"
const DATA_DOWNLOAD_STATUS = /^Downloading data\.\.\. \((\d+)\/(\d+)\)$/;

/**
 * Formats a status of the Emscripten runtime like the status of this loader.
 */
function emscriptenStatus(status: string): string {
  const match = DATA_DOWNLOAD_STATUS.exec(status);
  return match
    ? `Downloading data... (${progress(Number(match[1]), Number(match[2]))})`
    : status;
}

/**
 * Downloads and compiles the wasm module, reporting the download progress.
 *
 * Emscripten would download it with instantiateStreaming, which gives no progress. The body is
 * split into two streams, so that the module is still compiled while it is downloading.
 *
 * @param url - The URL of the wasm module
 * @param onProgress - Called with the downloaded bytes and the Content-Length (0 if unknown)
 * @returns A promise that resolves with the compiled module
 */
async function compileWasm(
  url: string,
  onProgress: (loaded: number, total: number) => void,
): Promise<WebAssembly.Module> {
  const response = await fetch(url, { credentials: "same-origin" });
  if (!response.ok) {
    throw new Error(`${response.status} ${response.statusText} (${url})`);
  }
  if (!response.body) return WebAssembly.compileStreaming(response);

  const [progressBody, compileBody] = response.body.tee();
  const compiled = WebAssembly.compileStreaming(
    new Response(compileBody, {
      headers: { "Content-Type": "application/wasm" },
    }),
  );
  // the error surfaces below, this just keeps it from being reported as unhandled meanwhile
  compiled.catch(() => {});

  // the size on the wire, which is less than the streamed bytes if the response is compressed
  const total = Number(response.headers.get("Content-Length")) || 0;
  const reader = progressBody.getReader();
  let loaded = 0;
  for (
    let chunk = await reader.read();
    !chunk.done;
    chunk = await reader.read()
  ) {
    loaded += chunk.value.byteLength;
    onProgress(loaded, total);
  }
  return compiled;
}

/**
 * Load and initialize a new qgis-js runtime.
 *
 * @param config The {@link QgisRuntimeConfig} that will be taken into account during loading and initialization.
 * @returns A promise that resolves to a {@link QgisRuntime}.
 */
export async function qgis(
  config: QgisRuntimeConfig = {},
): Promise<QgisRuntime> {
  return new Promise(async (resolve, reject) => {
    let prefix: string | undefined = undefined;
    if (config.prefix) {
      prefix = config.prefix;
    } else {
      const url = import.meta.url;
      if (/.*\/src\/loader\.[ts|js]\?*[^/]*$/.test(url)) {
        console.warn(
          [
            `qgis-js loader is running in development mode and no "prefix" seems to be configured.`,
            ` - Consider adding the QgisRuntimePlugin when bundling with Vite.`,
            ` - For more information see: https://github.com/qgis/qgis-js/blob/main/docs/bundling.md`,
          ].join("\n"),
        );
        if (typeof window !== "undefined") {
          prefix = new URL("assets/wasm", window.location.href).pathname;
        }
      } else {
        prefix = new URL(/* @vite-ignore */ "assets/wasm", import.meta.url)
          .href;
      }
    }

    if (!prefix) {
      prefix = "assets/wasm";
    } else {
      prefix = prefix.replace(/\/$/, ""); // ensure no trailing slash
    }

    if (typeof WebAssembly === "undefined" || !("Suspending" in WebAssembly)) {
      reject(
        new Error(
          `qgis-js needs WebAssembly JavaScript Promise Integration (JSPI), supported since Chrome/Edge 137, Firefox 153 and Safari 27`,
        ),
      );
      return;
    }

    let qtRuntimeFactory: QtRuntimeFactory | undefined = undefined;
    try {
      const mainScriptPath = `${prefix}/qgis-js.js`;
      qtRuntimeFactory = await loadModule(mainScriptPath);
    } catch (error) {
      reject(
        new Error(`Unable to load the qgis-js.js script`, { cause: error }),
      );
      return;
    }

    const { createQtAppInstance } = qtRuntimeFactory!;

    let wasmModule: WebAssembly.Module | undefined = undefined;
    try {
      let lastStatus = "";
      wasmModule = await compileWasm(
        `${prefix}/qgis-js.wasm`,
        (loaded, total) => {
          const status = `Downloading runtime... (${progress(loaded, total)})`;
          if (status !== lastStatus) {
            lastStatus = status;
            config.onStatus?.(status);
          }
        },
      );
    } catch (error) {
      reject(
        new Error(`Unable to download the qgis-js runtime`, { cause: error }),
      );
      return;
    }

    let canvas: HTMLDivElement | undefined = undefined;
    if (typeof document !== "undefined") {
      canvas = document?.querySelector("#screen") as HTMLDivElement;
    }

    let runtime: QgisRuntimeModule | undefined = undefined;
    let ready = false;

    try {
      runtime = await createQtAppInstance({
        locateFile: (path: string) => `${prefix}/` + path,
        instantiateWasm: (
          imports: WebAssembly.Imports,
          onInstantiated: (
            instance: WebAssembly.Instance,
            module: WebAssembly.Module,
          ) => void,
        ) => {
          WebAssembly.instantiate(wasmModule!, imports).then(
            (instance) => onInstantiated(instance, wasmModule!),
            (error) =>
              reject(
                new Error(`Unable to instantiate the qgis-js runtime`, {
                  cause: error,
                }),
              ),
          );
          return {};
        },
        noInitialRun: true,
        preRun: [
          function (module: any) {
            module.qtContainerElements = canvas ? [canvas] : [];
            module.qtFontDpi = 96;
            module.qgisJsMaxThreads = threadPoolSize();
            module.qgisJsOnReady = () => {
              ready = true;
              resolve({
                api: getQgisApiProxy(runtime!),
                module: runtime as EmscriptenRuntimeModule,
                fs: runtime!.FS,
              });
            };
          },
        ],
        ...(config.onStatus
          ? {
              setStatus: (status: string) =>
                config.onStatus!(emscriptenStatus(status)),
            }
          : {}),
      });
    } catch (error) {
      reject(
        new Error(`Unable to instantiate the qgis-js runtime`, {
          cause: error,
        }),
      );
      return;
    }

    config.onStatus?.("Starting QGIS...");

    // main() runs the Qt event loop and only settles when the runtime exits or crashes,
    // the runtime is ready as soon as main() calls qgisJsOnReady
    const onExit = (error: Error) => {
      if (ready) {
        console.error(error);
      } else {
        reject(error);
      }
    };
    Promise.resolve(runtime!.callMain()).then(
      (code) => onExit(new Error(`qgis-js exited with code ${code}`)),
      (error) => onExit(new Error(`qgis-js runtime crashed`, { cause: error })),
    );
  });
}
