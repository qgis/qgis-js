import { resolve } from "path";
import { defineConfig } from "vite";

import QgisRuntimePlugin from "../../build/vite/QgisRuntimePlugin.ts";
import { ContentSecurityPolicyCheckPlugin } from "../../build/vite/ContentSecurityPolicyPlugin.ts";

import dts from "vite-plugin-dts";

import packageJson from "./package.json" with { type: "json" };

export default defineConfig({
  define: {
    __QGIS_JS_VERSION: JSON.stringify(packageJson.version),
  },
  plugins: [
    QgisRuntimePlugin({
      name: "qgis-js",
      outputDir: "build/wasm/release",
    }),
    ContentSecurityPolicyCheckPlugin(),
    dts({
      copyDtsFiles: true,

      staticImport: true,
      // insertTypesEntry: true,
      compilerOptions: {
        declarationMap: true,
      },

      bundleTypes: {
        extractorConfig: {
          docModel: {
            enabled: true,
            apiJsonFilePath: resolve(
              import.meta.dirname,
              "etc/qgis-js.api.json",
            ),
          },
        },
      },
      entryRoot: "src",
      async afterBuild() {
        // remove empty export statement
        const fs = await import("fs");
        const path = await import("path");
        const dtsFile = path.join(import.meta.dirname, "dist", "qgis.d.ts");
        let content = fs.readFileSync(dtsFile, "utf-8");
        content = content.replace("export { }", "");

        // format file with prettier
        const prettier = await import("prettier");
        const prettierConfig = await prettier.resolveConfig(
          path.join(import.meta.dirname, "../..", ".prettierrc.json"),
        );

        content = await prettier.format(content, {
          ...prettierConfig,
          parser: "typescript",
        });

        fs.writeFileSync(dtsFile, content);
        return;
      },
    }),
  ],
  build: {
    lib: {
      entry: [resolve(import.meta.dirname, "src/index.ts")],
      name: "qgis-js",
      formats: ["es"],
      fileName: "qgis",
    },
  },
});
