import { dirname, join } from "path";
import { fileURLToPath } from "url";

import {
  CommandLineAction,
  CommandLineChoiceParameter,
  CommandLineFlagParameter,
} from "@rushstack/ts-command-line";

import { BuildType } from "./lib/BuildType";
import { QgisJsOptions } from "./lib/QgisJsOptions";

import "zx/globals";

export class CompileAction extends CommandLineAction {
  private _options: QgisJsOptions;

  private _buildType: CommandLineChoiceParameter;
  private _debug: CommandLineFlagParameter;

  public constructor(options: QgisJsOptions) {
    super({
      actionName: "compile",
      summary: "Compiles qgis-js",
      documentation:
        "Uses emsdk, vcpkg and CMake to configure and build qgis-js.",
    });
    this._options = options;

    this._debug = this.defineFlagParameter({
      parameterLongName: "--debug",
      parameterShortName: "-d",
      description:
        "Prints debug information during build (and runs the compilation single threaded)",
    });

    this._buildType = this.defineChoiceParameter({
      parameterLongName: "--builde-type",
      parameterShortName: "-t",
      description: "Specify the CMake build type",
      alternatives: ["Dev", "Release", "Debug"],
      environmentVariable: "QGIS_JS_BUILD_TYPE",
      defaultValue: "Dev" as BuildType,
    });
  }

  protected onExecuteAsync(): Promise<void> {
    return new Promise<void>(async (resolve, reject) => {
      const v = this._options.verbose;
      $.verbose = true;

      const repo = join(dirname(fileURLToPath(import.meta.url)), "../..");

      const buildType = (this._buildType.value || "Dev") as BuildType;
      const debug = this._debug.value || false;

      // every build type has its own build tree, the vcpkg dependencies are shared
      const buildDir = `build/wasm/${buildType.toLowerCase()}`;

      if (v) console.log("Build Type:", buildType);
      if (v) console.log("Build Directory:", buildDir);

      // set environment variables for CMake
      process.env.VCPKG_BINARY_SOURCES = "clear";
      if (debug) {
        process.env.VERBOSE = "1";
        process.env.EMCC_DEBUG = "1";
      }

      // if vcpkg has installed its own cmake, use that, otherwise use the system cmake
      const cmake =
        await $`find . -iwholename './build/vcpkg/downloads/tools/cmake-*/*/bin/cmake' | grep bin/cmake || echo cmake`;

      // configure and build vcpgk dependencies
      try {
        await $`${cmake} \
-S . \
-B ${buildDir} \
-G Ninja \
-DCMAKE_TOOLCHAIN_FILE=${repo}/build/vcpkg/scripts/buildsystems/vcpkg.cmake \
-DVCPKG_CHAINLOAD_TOOLCHAIN_FILE=${repo}/build/vcpkg-toolchains/qgis-js.cmake \
-DVCPKG_INSTALLED_DIR=${repo}/build/wasm/vcpkg_installed \
-DVCPKG_OVERLAY_TRIPLETS=./build/vcpkg-triplets \
-DVCPKG_OVERLAY_PORTS=./build/vcpkg-ports \
-DVCPKG_TARGET_TRIPLET=wasm32-emscripten-qt-threads \
-DCMAKE_BUILD_TYPE=${buildType !== "Dev" ? buildType : ""}`;

        // build
        await $`${cmake} --build ${buildDir}`;
      } catch (error) {
        reject(error);
        return;
      }

      resolve();
    });
  }
}
