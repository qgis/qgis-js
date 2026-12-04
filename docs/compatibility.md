# Compatibility

## Features

qgis-js uses the following features which have to be supported by the JavaScript/WebAssembly runtime:

- ES modules with [dynamic imports](https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Statements/import#dynamic_imports)
- [SharedArrayBuffer](https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Global_Objects/SharedArrayBuffer)
- [WebAssembly](https://developer.mozilla.org/en-US/docs/WebAssembly)
  - [WebAssembly Threads](https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Global_Objects/SharedArrayBuffer)
  - [WebAssembly Exception Handling](https://developer.mozilla.org/en-US/docs/WebAssembly/Exception_handling)
  - [WebAssembly JavaScript Promise Integration (JSPI)](https://github.com/WebAssembly/js-promise-integration)

## COOP/COEP

In order to use SharedArrayBuffer a secure cross-origin context is required. This means that the [Cross-Origin-Opener-Policy (COOP)](https://developer.mozilla.org/en-US/docs/Web/HTTP/Cross-Origin-Opener-Policy) and [Cross-Origin-Embedder-Policy (COEP)](https://developer.mozilla.org/en-US/docs/Web/HTTP/Cross-Origin-Embedder-Policy) headers have to be set by the server.

Alternativley one can use [coi-serviceworker](https://github.com/gzuidhof/coi-serviceworker) to set the headers through a service worker. This makes it possible to use qgis-js for example on GitHub pages.

## Network-based layers

qgis-js makes its requests with the browser's `fetch`/`XMLHttpRequest`, so the browser's rules for cross-origin requests apply to every server a project uses (WMS, tile servers, remote files, ...):

- **CORS:** the server has to allow cross-origin requests (`Access-Control-Allow-Origin`). Otherwise the browser blocks the response and the layer stays empty.
- **No preflight:** a request with a header that isn't [CORS-safelisted](https://developer.mozilla.org/en-US/docs/Glossary/CORS-safelisted_request_header) needs a preflight `OPTIONS` request, which many map servers reject. qgis-js therefore sends no `User-Agent`. Headers configured in a layer's data source or in an authentication configuration still trigger a preflight.
- **Remote files** (COG and FlatGeobuf through GDAL's `/vsicurl/`, COPC) are read with range requests (`Range: bytes=a-b`, CORS-safelisted):
  - the server has to support range requests
  - the server must not compress range responses, otherwise the byte offsets refer to the compressed data
  - the file size is read from `Content-Range`, if the server exposes it (`Access-Control-Expose-Headers: Content-Range`); otherwise a `HEAD` request and range probes find it

See [docs/jspi.md](jspi.md) for how qgis-js waits for network replies without blocking the browser.

## Content Security Policy (CSP)

qgis-js runs under a strict [Content Security Policy](https://developer.mozilla.org/en-US/docs/Web/HTTP/Headers/Content-Security-Policy/script-src) which does **not** allow `unsafe-eval`:

```
Content-Security-Policy: script-src 'self' 'wasm-unsafe-eval'; worker-src 'self'
```

`wasm-unsafe-eval` is required and expected: it is what allows WebAssembly to be compiled and instantiated. Unlike `unsafe-eval` it does **not** permit JavaScript `eval()`.

`worker-src` has to allow the runtime as well, because qgis-js runs its threads in Web Workers which are created from the runtime script (only relevant if the CSP has a `default-src` which would otherwise apply to them). Note that a Worker is governed by the CSP of **its own** response, so the header has to be set on the runtime files too, not only on the document.

To achieve this, the runtime is built with [`DYNAMIC_EXECUTION=0`](https://emscripten.org/docs/tools_reference/settings_reference.html#dynamic-execution), so that Emscripten emits no `eval()`/`new Function()` in its glue code. Since Emscripten 7.0.1, embind generates its JavaScript invokers at link time instead of with `new Function()` at runtime, so this comes without a performance penalty.

The [dev site](../sites/dev) is served with this CSP (see [`ContentSecurityPolicyPlugin`](../build/vite/ContentSecurityPolicyPlugin.ts)), so that a regression is caught immediately. Note that it additionally allows `unsafe-inline`, which is needed for the inline scripts of the demo pages themselves (and by the Vite dev server), but not by qgis-js.

Additionally the [`ContentSecurityPolicyCheckPlugin`](../build/vite/ContentSecurityPolicyPlugin.ts) fails the build of the `qgis-js` package if the runtime or the loader would use `eval()`/`new Function()`.

## Supported Browsers

The [features listed above are supported by the following browsers](https://caniuse.com/es6-module-dynamic-import,wasm,sharedarraybuffer,mdn-javascript_builtins_webassembly_exception,webworkers):

- **Chromium based browsers (>= 137)**

- **Firefox (>= 153)**

- Safari (>= 27, yet to be tested!)

### Mobile Browsers

> 🚧 At the moment we don't support mobile browsers

## Supported JavaScript Runtimes

> 🚧 At the moment only browsers are supported
