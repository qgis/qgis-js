# qgis-js

**QGIS core ported to WebAssembly to run it on the web platform**

Version: `4.4.0` (based on QGIS 4.4.0)

[qgis-js Repository](https://github.com/qgis/qgis-js) | [qgis-js Website](https://qgis.github.io/qgis-js)

> ⚠️🧪 **Work in progress**! Currently this project is in public beta and only does very basic things like loading a QGIS project and rendering it to an image _(see [Features](#features) and [Limitations](#limitations))_

> 🌱👋 **Help wanted**! Please try out your QGIS projects and report [issues](https://github.com/qgis/qgis-js/issues) and [ideas](https://github.com/qgis/qgis-js/discussions/categories/ideas) on GitHub. We are also warmly welcoming contributions to this project _(see [Contributing](#contributing))_

## About

This project provides recipes to compile [QGIS](https://qgis.org/) core and its [dependencies](#libraries) to [WebAssembly](https://webassembly.org/) using [Emscripten](https://emscripten.org/), [CMake](https://cmake.org/) and [vcpkg](https://vcpkg.io).

qgis-js provides a JavaScript/TypeScript API to interact with QGIS, load projects and render beautiful QGIS-based maps on the web platform (see [Features](#features)).

Please note that our focus is currently on making the QGIS core usable. The project does not aim to bring the full QGIS desktop application, GUI library, or Python bindings (see [Limitations](#limitations)).

> 📚 See the [qgis-js Website](https://qgis.github.io/qgis-js) or [`./docs`](https://github.com/qgis/qgis-js/tree/main/docs) for more detailed information

## Packages

| Package                                                  | Description                                                           | npm                                                                                                                   |
| -------------------------------------------------------- | --------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------- |
| **[qgis-js](./packages/qgis-js/README.md)**              | The qgis-js API (which also ships the `.wasm` binary)                 | [![qgis-js on npm](https://img.shields.io/npm/v/qgis-js)](https://www.npmjs.com/package/qgis-js)                      |
| **[@qgis-js/ol](./packages/qgis-js-ol/README.md)**       | [OpenLayers](https://openlayers.org/) sources to display qgis-js maps | [![@qgis-js/ol on npm](https://img.shields.io/npm/v/@qgis-js/ol)](https://www.npmjs.com/package/@qgis-js/ol)          |
| **[@qgis-js/utils](./packages/qgis-js-utils/README.md)** | Utilities to integrate qgis-js into web applications                  | [![@qgis-js/utils on npm](https://img.shields.io/npm/v/@qgis-js/utils)](https://www.npmjs.com/package/@qgis-js/utils) |

## Getting started

| Example                              | Source code                                                                          | StackBlitz                                                                                                                                                                                                                                                 |
| ------------------------------------ | ------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 📐 **Using the qgis-js API example** | [`docs/examples/qgis-js-example-api`](./docs/examples/qgis-js-example-api)           | [![Open the "Using the qgis-js API" example in StackBlitz](https://developer.stackblitz.com/img/open_in_stackblitz.svg)](https://stackblitz.com/github/qgis/qgis-js/tree/main/docs/examples/qgis-js-example-api?file=main.js&title=qgis-js-example-api)    |
| 🗺️ **Minimal OpenLayers example**    | [`docs/examples/qgis-js-example-ol`](./docs/examples/qgis-js-example-ol)             | [![Open the "Minimal OpenLayers" example in StackBlitz](https://developer.stackblitz.com/img/open_in_stackblitz.svg)](https://stackblitz.com/github/qgis/qgis-js/tree/main/docs/examples/qgis-js-example-ol?file=main.js&title=qgis-js-example-ol)         |
| 🌍 **WebGIS example**                | [`docs/examples/qgis-js-example-features`](./docs/examples/qgis-js-example-features) | [![Open the "WebGIS example" example in StackBlitz](https://developer.stackblitz.com/img/open_in_stackblitz.svg)](https://stackblitz.com/github/qgis/qgis-js/tree/main/docs/examples/qgis-js-example-features?file=main.js&title=qgis-js-example-features) |

## Compatibility

A modern desktop browser is needed. At the moment we only support/test **Chromium-based browsers (>= 137)** and **Firefox (>= 153)**

> 📚 See [docs/compatibility.md](docs/compatibility.md) for more details

## Features

This project is a work in progress. Currently it provides the following features:

- QGIS core (and its [dependencies](#libraries)) compiled to WebAssembly
  - JavaScript/TypeScript API to interact QGIS core
- Loading of QGIS projects
- Non-blocking rendering of QGIS maps/tiles to [ImageData](https://developer.mozilla.org/en-US/docs/Web/API/ImageData?retiredLocale=de)
- Network-based layers: WMS, WMTS, XYZ, WCS, vector tiles, WFS, OGC API Features, ArcGIS FeatureServer/MapServer and remote COG/FlatGeobuf/COPC files
- Optional [OpenLayers](https://openlayers.org/) integration

## Limitations

Compared to the native build of QGIS, there are various limitations:

- The API surface is limited at the moment
- No Python (PyQGIS) available
- No Qt GUI provided
- Some providers that need to communicate with a server using sockets will probably never work without proxies (e.g. PostgreSQL)

## How to build qgis-js

> 💡 NOTE: To just use qgis-js you don't need to build it yourself, you can install it from npm. See the provided [Packages](#packages).

### Install dependencies

#### Install the following **system packages** (on Ubuntu 22.04):

```
sudo apt-get install pkg-config ninja-build flex bison
```

#### Install dependencies with pnpm:

```
npx pnpm install
```

> This will also invoke `./qgis-js.ts -v install` on "postinstall" which
>
> - downloads and installs emsdk in `build/emdsk`
> - downloads and installs vcpkg in `build/vcpkg`
> - boostraps vcpkg and downlaod the ports sources
>
> see also [`build/scripts/install.sh`](./build/scripts/install.sh) for manual installation

### Compile qgis-js (and its [dependencies](#libraries)) with Emscripten

```
npm run compile
```

> - Can also be ivoked with `compile:debug` or `compile:release`, see [Build types](#Build-types)
> - Will take about 30 minutes on a modern machine to compile all the vcpkg ports during the first run... ☕
> - see also [`build/scripts/compile.sh`](./build/scripts/compile.sh) for manual compiltion

### Build `qgis-js` packages

You want to compile with a `Release` [build type](#build-types) first

```
npm run compile:release
```

After successful compilation, you can build the packages with Vite:

```
npm run build
```

> see the [packages listed at the beginning of this README](#packages)

### Development

You probably want to compile with a `Dev` or `Debug` [build type](#build-types) first

```
npm run compile:dev
```

Start a Vite development server:

```
npm run dev
```

Open your browser at http://localhost:5173

> The dev site lists every compiled runtime (see [Build types](#build-types)) in a dropdown and selects the most recently compiled one by default. `?runtime=release` selects one explicitly. [GitHub Pages](https://qgis.github.io/qgis-js) offers the `Release` runtime (default) and the `Dev` runtime, e.g. for testing with meaningful stack traces.

## Libraries

<!--NOTE: this can be generated with "./qgis-js.ts libs -o markdown"-->

| Library                                                                                                                                                                                                                                                                                                                                                 | License                                   | Links                                                                                                  |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------- | ------------------------------------------------------------------------------------------------------ |
| **abseil** (20260107.1)<br /><div style="max-width:30em">_Abseil is an open-source collection of C++ library code designed to augment the C++ standard library. The Abseil library code is collected from Google's own C++ code base, has been extensively tested and used in production, and is the same code we depend on in our daily coding lives._ | Apache-2.0                                | [Website](https://github.com/abseil/abseil-cpp)                                                        |
| **double-conversion** (3.4.0)<br /><div style="max-width:30em">_Efficient binary-decimal and decimal-binary conversion routines for IEEE doubles._                                                                                                                                                                                                      |                                           | [Website](https://github.com/google/double-conversion)                                                 |
| **egl-registry** (2025-05-27)<br /><div style="max-width:30em">_EGL API and Extension Registry_                                                                                                                                                                                                                                                         | Apache-2.0                                | [Website](https://github.com/KhronosGroup/EGL-Registry)                                                |
| **exiv2** (0.28.9)<br /><div style="max-width:30em">_Image metadata library and tools_                                                                                                                                                                                                                                                                  | GPL-2.0-or-later                          | [Website](https://exiv2.org)                                                                           |
| **expat** (2.9.0)<br /><div style="max-width:30em">_XML parser library written in C_                                                                                                                                                                                                                                                                    | MIT AND CC0-1.0                           | [Website](https://github.com/libexpat/libexpat)                                                        |
| **freetype** (2.14.3)<br /><div style="max-width:30em">_A library to render fonts._                                                                                                                                                                                                                                                                     | FTL OR GPL-2.0-or-later                   | [Website](https://www.freetype.org/) - [Source code](https://gitlab.freedesktop.org/freetype/freetype) |
| **gdal** (3.12.4)<br /><div style="max-width:30em">_The Geographic Data Abstraction Library for reading and writing geospatial raster and vector data_                                                                                                                                                                                                  |                                           | [Website](https://gdal.org)                                                                            |
| **geos** (3.15.0)<br /><div style="max-width:30em">_Geometry Engine Open Source_                                                                                                                                                                                                                                                                        | LGPL-2.1-only AND (Apache-2.0 OR BSL-1.0) | [Website](https://libgeos.org)                                                                         |
| **inih** (62)<br /><div style="max-width:30em">_Simple .INI file parser_                                                                                                                                                                                                                                                                                | BSD-3-Clause                              | [Website](https://github.com/benhoyt/inih)                                                             |
| **json-c** (0.18-20240915)<br /><div style="max-width:30em">_A JSON implementation in C_                                                                                                                                                                                                                                                                | MIT                                       | [Website](https://github.com/json-c/json-c)                                                            |
| **libb2** (0.98.1)<br /><div style="max-width:30em">_C library providing BLAKE2b, BLAKE2s, BLAKE2bp, BLAKE2sp_                                                                                                                                                                                                                                          |                                           | [Website](https://github.com/BLAKE2/libb2)                                                             |
| **libgeotiff** (1.7.4)<br /><div style="max-width:30em">_Libgeotiff is an open source library on top of libtiff for reading and writing GeoTIFF information tags._                                                                                                                                                                                      | MIT                                       | [Website](https://github.com/OSGeo/libgeotiff)                                                         |
| **libiconv** (1.19)<br /><div style="max-width:30em">_iconv() text conversion._                                                                                                                                                                                                                                                                         |                                           | [Website](https://www.gnu.org/software/libiconv/)                                                      |
| **libjpeg-turbo** (3.2.0)<br /><div style="max-width:30em">_libjpeg-turbo is a JPEG image codec that uses SIMD instructions (MMX, SSE2, NEON, AltiVec) to accelerate baseline JPEG compression and decompression on x86, x86-64, ARM, and PowerPC systems._                                                                                             | BSD-3-Clause AND IJG                      | [Website](https://libjpeg-turbo.org/)                                                                  |
| **liblzma** (5.8.4)<br /><div style="max-width:30em">_Compression library with an API similar to that of zlib._                                                                                                                                                                                                                                         | 0BSD                                      | [Website](https://tukaani.org/xz/)                                                                     |
| **libpng** (1.6.59)<br /><div style="max-width:30em">_libpng is a library implementing an interface for reading and writing PNG (Portable Network Graphics) format files_                                                                                                                                                                               | libpng-2.0                                | [Website](https://github.com/pnggroup/libpng)                                                          |
| **libspatialindex** (2.0.0)<br /><div style="max-width:30em">_C++ implementation of R\*-tree, an MVR-tree and a TPR-tree with C API._                                                                                                                                                                                                                   | MIT                                       | [Website](https://libspatialindex.org/)                                                                |
| **libspng** (0.7.4)<br /><div style="max-width:30em">_Simple, modern libpng alternative_                                                                                                                                                                                                                                                                | BSD-2-Clause AND libpng-2.0               | [Website](https://github.com/randy408/libspng)                                                         |
| **libzip** (1.11.4)<br /><div style="max-width:30em">_A C library for reading, creating, and modifying zip archives._                                                                                                                                                                                                                                   | BSD-3-Clause                              | [Website](https://github.com/nih-at/libzip)                                                            |
| **md4c** (0.6.0)<br /><div style="max-width:30em">_MD4C is a C library providing a Markdown parser._                                                                                                                                                                                                                                                    | MIT                                       | [Website](https://github.com/mity/md4c)                                                                |
| **nlohmann-json** (3.12.0)<br /><div style="max-width:30em">_JSON for Modern C++_                                                                                                                                                                                                                                                                       | MIT                                       | [Website](https://github.com/nlohmann/json)                                                            |
| **opengl-registry** (2026-08-03)<br /><div style="max-width:30em">_OpenGL, OpenGL ES, and OpenGL ES-SC API and Extension Registry_                                                                                                                                                                                                                      |                                           | [Website](https://github.com/KhronosGroup/OpenGL-Registry)                                             |
| **opengl** (2022-12-04)<br /><div style="max-width:30em">_Open Graphics Library (OpenGL)[3][4][5] is a cross-language, cross-platform application programming interface (API) for rendering 2D and 3D vector graphics._                                                                                                                                 |                                           |                                                                                                        |
| **pcre2** (10.49)<br /><div style="max-width:30em">_Regular Expression pattern matching using the same syntax and semantics as Perl 5._                                                                                                                                                                                                                 | BSD-3-Clause WITH PCRE2-exception         | [Website](https://github.com/PCRE2Project/pcre2)                                                       |
| **proj** (9.9.0)<br /><div style="max-width:30em">_PROJ library for cartographic projections_                                                                                                                                                                                                                                                           | MIT                                       | [Website](https://proj.org/)                                                                           |
| **protobuf** (6.33.4)<br /><div style="max-width:30em">_Google's language-neutral, platform-neutral, extensible mechanism for serializing structured data._                                                                                                                                                                                             | BSD-3-Clause                              | [Website](https://github.com/protocolbuffers/protobuf)                                                 |
| **qgis** (4.4.0)<br /><div style="max-width:30em">_QGIS is a free, open source, cross platform (lin/win/mac) geographical information system (GIS)_                                                                                                                                                                                                     | GPL-2.0                                   | [Website](https://www.qgis.org/) - [Source code](https://github.com/qgis/QGIS)                         |
| **qt5compat** (6.11.2)<br /><div style="max-width:30em">_The Qt 5 Core Compat module contains the Qt 5 Core APIs that were removed in Qt 6. The module facilitates the transition to Qt 6._                                                                                                                                                             |                                           | [Website](https://www.qt.io)                                                                           |
| **qtbase** (6.11.2)<br /><div style="max-width:30em">_Qt Base (Core, Gui, Widgets, Network, ...)_                                                                                                                                                                                                                                                       |                                           | [Website](https://www.qt.io)                                                                           |
| **qtkeychain** (0.14.3)<br /><div style="max-width:30em">_(Unaffiliated with Qt) Platform-independent Qt6 API for storing passwords securely_                                                                                                                                                                                                           | BSD-3-Clause                              | [Website](https://github.com/frankosterfeld/qtkeychain)                                                |
| **qtmultimedia** (6.11.2)<br /><div style="max-width:30em">_Qt Multimedia is an add-on module that provides a rich set of QML types and C++ classes to handle multimedia content._                                                                                                                                                                      |                                           | [Website](https://www.qt.io)                                                                           |
| **qtshadertools** (6.11.2)<br /><div style="max-width:30em">_The Qt Shader Tools module is designed to provide a set of tools and utilities to work with graphics shaders._                                                                                                                                                                             |                                           | [Website](https://www.qt.io)                                                                           |
| **qtsvg** (6.11.2)<br /><div style="max-width:30em">_Qt SVG provides classes for rendering and displaying SVG drawings in widgets and on other paint devices._                                                                                                                                                                                          |                                           | [Website](https://www.qt.io)                                                                           |
| **qttools** (6.11.2)<br /><div style="max-width:30em">_A collection of tools and utilities that come with the Qt framework to assist developers in the creation, management, and deployment of Qt applications._                                                                                                                                        |                                           | [Website](https://www.qt.io)                                                                           |
| **sqlite3** (3.53.4)<br /><div style="max-width:30em">_SQLite is a software library that implements a self-contained, serverless, zero-configuration, transactional SQL database engine._                                                                                                                                                               | blessing                                  | [Website](https://sqlite.org)                                                                          |
| **tiff** (4.7.2)<br /><div style="max-width:30em">_A library that supports the manipulation of TIFF image files_                                                                                                                                                                                                                                        | libtiff                                   | [Website](https://libtiff.gitlab.io/libtiff/) - [Source code](https://gitlab.com/libtiff/libtiff)      |
| **utf8-range** (6.33.4)<br /><div style="max-width:30em">_Fast UTF-8 validation with Range algorithm (NEON+SSE4+AVX2)_                                                                                                                                                                                                                                  | MIT                                       | [Website](https://github.com/protocolbuffers/protobuf)                                                 |
| **zlib** (1.3.2)<br /><div style="max-width:30em">_A compression library_                                                                                                                                                                                                                                                                               | Zlib                                      | [Website](https://www.zlib.net/)                                                                       |
| **zstd** (1.5.7)<br /><div style="max-width:30em">_Zstandard - Fast real-time compression algorithm_                                                                                                                                                                                                                                                    | BSD-3-Clause OR GPL-2.0-only              | [Website](https://facebook.github.io/zstd/)                                                            |

## Build types

Every build type is compiled into its own build tree in `build/wasm/<build type>` (e.g. `build/wasm/dev`), so the runtimes don't overwrite each other and switching the build type doesn't trigger a full relink. The vcpkg dependencies in `build/wasm/vcpkg_installed` are shared between the build types.

### `Dev` build type

- Optimized for **fast link times** during development
  - Symbols are present (e.g. meaningful stack traces)
  - Enables some Emscripten assertions
  - No DWARF debug info
- Empty `CMAKE_BUILD_TYPE` in CMake

### `Debug` build type

- Optimized for **debugging** with DWARF in Chromium-based browsers
  - Includes symbols and DWARF debug info
  - Enables most Emscripten assertions
- see [docs/debugging.md](docs/debugging.md) on how to get started
- Will take much longer to build than the default `Dev` build type
- `CMAKE_BUILD_TYPE=Debug` in CMake

### `Release` build type

- Optimized for **performance and minimal package size**
  - No symbols, assertions or DWARF debug info
  - Minified JavaScript files
- Will take much longer to build than the default `Dev` build type
- `CMAKE_BUILD_TYPE=Release` in CMake

## Contributing

Contributions welcome, see [CONTRIBUTING.md](CONTRIBUTING.md) for how to get started

## License

[GNU General Public License v2.0](LICENSE)
