import { join, resolve, dirname } from "path";
import { existsSync, readdirSync, readFileSync, statSync } from "fs";
import { fileURLToPath } from "url";

import { CrossOriginIsolationResponseHeaders } from "./CrossOriginIsolationPlugin.ts";
import { ContentSecurityPolicyResponseHeaders } from "./ContentSecurityPolicyPlugin.ts";

import type { Plugin, ResolvedConfig } from "vite";

const __dirname = dirname(fileURLToPath(import.meta.url));

const RUNTIME_JS = "js";
const RUNTIME_WASM = "wasm";
const RUNTIME_WASM_MAP = "wasm.map";
const RUNTIME_WASM_DEBUG = "wasm.debug.wasm";
const RUNTIME_DATA = "data";

const RUNTIME_ENDINGS = [
  RUNTIME_JS,
  RUNTIME_WASM_MAP,
  RUNTIME_WASM_DEBUG,
  RUNTIME_WASM,
  RUNTIME_DATA,
];

// the build types in the order the runtimes are listed
const RUNTIME_ORDER = ["release", "dev", "debug"];

export const BASE_DIR = "wasm";
export const MANIFEST_FILE = "runtimes.json";

export interface QgisRuntimeOptions {
  /** The base name of the runtime files (e.g. "qgis-js" for qgis-js.js, qgis-js.wasm, ...) */
  name: string;
  /** The build directory of a single runtime, served at "<assetsDir>/wasm/" */
  outputDir?: string;
  /**
   * A directory with one build directory per runtime (e.g. "build/wasm" with "build/wasm/dev"):
   * every compiled runtime is served at "<assetsDir>/wasm/<runtime>/" and listed in
   * "<assetsDir>/wasm/runtimes.json"
   */
  runtimesDir?: string;
  /** The runtime "runtimes.json" marks as default, falls back to the most recently compiled one */
  defaultRuntime?: string;
}

/** A runtime listed in "runtimes.json" */
export interface RuntimeInfo {
  name: string;
  /** The size of all runtime files in bytes */
  size: number;
  /** When the runtime was compiled (ISO 8601) */
  built: string;
}

/** The contents of "runtimes.json" */
export interface RuntimesManifest {
  default?: string;
  runtimes: RuntimeInfo[];
}

interface CompiledRuntime extends RuntimeInfo {
  /** The build directory */
  dir: string;
  /** The runtime files found in the build directory */
  files: string[];
}

function patchEmccJs(content: string): string {
  // prevent setting of read-only property "stack" in Firefox
  // (will throw an error in strict mode)
  const search = `e.stack = arr.join("\\n");`;
  return content.replaceAll(
    search,
    `if (! (navigator.userAgent.indexOf("Firefox") !== -1)) { ${search} }`,
  );
}

function findRuntime(
  name: string,
  dir: string,
  fileName: string,
): CompiledRuntime | undefined {
  const files = RUNTIME_ENDINGS.map((ending) => `${fileName}.${ending}`).filter(
    (file) => existsSync(join(dir, file)),
  );
  // a runtime consists at least of its script and its wasm
  if (
    ![RUNTIME_JS, RUNTIME_WASM].every((ending) =>
      files.includes(`${fileName}.${ending}`),
    )
  ) {
    return undefined;
  }
  const stats = files.map((file) => statSync(join(dir, file)));
  return {
    name,
    dir,
    files,
    size: stats.reduce((size, stat) => size + stat.size, 0),
    built: new Date(
      Math.max(...stats.map((stat) => stat.mtimeMs)),
    ).toISOString(),
  };
}

function runtimeSource(filePath: string): Buffer {
  return filePath.endsWith("." + RUNTIME_JS)
    ? Buffer.from(patchEmccJs(readFileSync(filePath, "utf-8")))
    : readFileSync(filePath);
}

function contentType(file: string): string | undefined {
  if (file.endsWith("." + RUNTIME_WASM)) return "application/wasm";
  if (file.endsWith("." + RUNTIME_JS)) return "application/javascript";
  if (file.endsWith("." + RUNTIME_WASM_MAP)) return "application/json";
  return undefined;
}

export default function QgisRuntimePlugin(options: QgisRuntimeOptions): Plugin {
  if (!options?.name || (!options.outputDir && !options.runtimesDir)) {
    throw new Error("QgisRuntimePlugin: No runtime specified");
  }

  const repoRoot = resolve(__dirname, "../..");
  const multi = options.runtimesDir !== undefined;

  const noRuntimeHint = `No "${options.name}" runtime found in "${options.runtimesDir ?? options.outputDir}", compile it first with "pnpm run compile:release" (or compile:dev, compile:debug)`;

  // scans the build directories on every call, so that a compile which finished while the dev
  // server is running is picked up on the next reload
  const findRuntimes = (): CompiledRuntime[] => {
    if (options.runtimesDir) {
      const runtimesDir = resolve(repoRoot, options.runtimesDir);
      if (!existsSync(runtimesDir)) return [];
      const order = (name: string) => {
        const index = RUNTIME_ORDER.indexOf(name);
        return index === -1 ? RUNTIME_ORDER.length : index;
      };
      return readdirSync(runtimesDir, { withFileTypes: true })
        .filter((entry) => entry.isDirectory())
        .map((entry) =>
          findRuntime(entry.name, join(runtimesDir, entry.name), options.name),
        )
        .filter((runtime): runtime is CompiledRuntime => runtime !== undefined)
        .sort(
          (a, b) =>
            order(a.name) - order(b.name) || a.name.localeCompare(b.name),
        );
    } else {
      const runtime = findRuntime(
        "",
        resolve(repoRoot, options.outputDir!),
        options.name,
      );
      return runtime ? [runtime] : [];
    }
  };

  const manifest = (runtimes: CompiledRuntime[]): RuntimesManifest => {
    const newest = [...runtimes].sort((a, b) =>
      b.built.localeCompare(a.built),
    )[0];
    const defaultRuntime =
      runtimes.find((runtime) => runtime.name === options.defaultRuntime) ??
      newest;
    return {
      default: defaultRuntime?.name,
      runtimes: runtimes.map(({ name, size, built }) => ({
        name,
        size,
        built,
      })),
    };
  };

  let config: ResolvedConfig;
  const runtimeDir = () => `${config.build.assetsDir}/${BASE_DIR}`;
  const servedPath = (runtime: CompiledRuntime, file: string) =>
    `${runtimeDir()}/${runtime.name ? runtime.name + "/" : ""}${file}`;

  return {
    name: "QgisRuntimePlugin",
    enforce: "pre",
    configResolved(_config) {
      config = _config;
    },
    configureServer(server) {
      const runtimes = findRuntimes();
      if (runtimes.length === 0) {
        server.config.logger.warn(noRuntimeHint);
      } else if (multi) {
        const defaultRuntime = manifest(runtimes).default;
        server.config.logger.info(
          `${options.name} runtimes: ${runtimes
            .map((runtime) =>
              runtime.name === defaultRuntime
                ? `${runtime.name} (default)`
                : runtime.name,
            )
            .join(", ")}`,
        );
      }

      server.middlewares.use((req, res, next) => {
        // ignore the query, because Vite appends one to the runtime import (e.g. "?import")
        const url = req.url?.split("?")[0];
        const prefix = `${config.base}${runtimeDir()}/`;
        if (!url || !url.startsWith(prefix)) {
          next();
          return;
        }

        // the runtime files are served here, so the headers of the other plugins have to be
        // set as well (a worker inherits the CSP of its own response, not the one of the
        // document, so the CSP is what enforces the strict CSP inside the runtime)
        Object.entries({
          ...CrossOriginIsolationResponseHeaders,
          ...ContentSecurityPolicyResponseHeaders,
        }).forEach(([key, value]) => {
          res.setHeader(key, value);
        });

        const runtimes = findRuntimes();
        const rest = url.slice(prefix.length);

        if (multi && rest === MANIFEST_FILE) {
          res.setHeader("Content-Type", "application/json");
          res.end(JSON.stringify(manifest(runtimes), null, 2));
          return;
        }

        const parts = rest.split("/");
        const [runtimeName, file] = multi ? parts : ["", parts[0]];
        const runtime = runtimes.find(
          (runtime) => runtime.name === runtimeName,
        );
        if (
          parts.length !== (multi ? 2 : 1) ||
          !runtime ||
          !runtime.files.includes(file)
        ) {
          server.config.logger.warn(
            runtimes.length === 0
              ? `404 ${url} (${noRuntimeHint})`
              : `404 ${url}`,
          );
          res.statusCode = 404;
          res.end();
          return;
        }

        const type = contentType(file);
        if (type) res.setHeader("Content-Type", type);
        res.statusCode = 200;
        res.end(runtimeSource(join(runtime.dir, file)));
      });
    },
    generateBundle() {
      const runtimes = findRuntimes();
      if (runtimes.length === 0) this.error(noRuntimeHint);

      for (const runtime of runtimes) {
        for (const file of runtime.files) {
          this.emitFile({
            type: "asset",
            fileName: servedPath(runtime, file),
            source: runtimeSource(join(runtime.dir, file)),
          });
        }
      }

      if (multi) {
        this.emitFile({
          type: "asset",
          fileName: `${runtimeDir()}/${MANIFEST_FILE}`,
          source: JSON.stringify(manifest(runtimes), null, 2),
        });
      }
    },
  };
}
