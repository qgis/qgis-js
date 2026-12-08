import { resolve } from "path";
import { defineConfig } from "vite";

import QgisRuntimePlugin from "../../build/vite/QgisRuntimePlugin.ts";
import DirectoryListingPlugin from "../../build/vite/DirectoryListingPlugin.ts";
import CrossOriginIsolationPlugin, {
  CrossOriginIsolationResponseHeaders,
} from "../../build/vite/CrossOriginIsolationPlugin.ts";
import ContentSecurityPolicyPlugin, {
  ContentSecurityPolicyResponseHeaders,
} from "../../build/vite/ContentSecurityPolicyPlugin.ts";

import { viteStaticCopy } from "vite-plugin-static-copy";

import packageJson from "./package.json" with { type: "json" };

export default defineConfig(({ command }) => ({
  base: "/qgis-js/",
  define: {
    __QGIS_JS_VERSION: JSON.stringify(packageJson.version),
  },
  resolve: {
    alias: [
      // don't use the bundlet version of qgis-js and qgis-js-ol to enable HMR
      {
        find: /^qgis-js$/,
        replacement: resolve(
          import.meta.dirname,
          "../../packages/qgis-js/src/index.ts",
        ),
      },
      {
        find: /^@qgis-js\/ol$/,
        replacement: resolve(
          import.meta.dirname,
          "../../packages/qgis-js-ol/src/index.ts",
        ),
      },
      {
        find: /^@qgis-js\/utils$/,
        replacement: resolve(
          import.meta.dirname,
          "../../packages/qgis-js-utils/src/index.ts",
        ),
      },
    ],
  },
  preview: {
    headers: {
      ...CrossOriginIsolationResponseHeaders,
      ...ContentSecurityPolicyResponseHeaders,
    },
  },
  plugins: [
    ContentSecurityPolicyPlugin(),
    QgisRuntimePlugin({
      name: "qgis-js",
      runtimesDir: "build/wasm",
      // GitHub Pages defaults to the release runtime, the dev server to the most recently compiled one
      defaultRuntime: command === "build" ? "release" : undefined,
    }),
    CrossOriginIsolationPlugin(),
    DirectoryListingPlugin(["public/projects"]),
    viteStaticCopy({
      targets: [
        {
          src: "node_modules/coi-serviceworker/coi-serviceworker.min.js",
          dest: "",
          rename: { stripBase: true },
        },
      ],
    }),
  ],
}));
