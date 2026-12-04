# JSPI and threads

QGIS waits for network replies in nested `QEventLoop`s, e.g. a WMS provider downloading its capabilities while a project loads. In the browser the requests run on the main thread, so qgis-js is linked with [JavaScript Promise Integration (JSPI)](https://emscripten.org/docs/porting/asyncify.html) (`-s JSPI`): a nested event loop suspends the WebAssembly stack and the browser keeps running until the reply arrives.

This only works if the C++ code follows the rules below. Breaking one of them shows up at runtime, see [Symptoms](#symptoms).

## Rules

### 1. Calls from JavaScript that may wait go through `QgisEventLoop::run`

Only the stack of the Qt main loop (`main()` → `app->exec()` in [`src/qgis-js.cpp`](../src/qgis-js.cpp)) can suspend. A synchronous embind call that reaches a nested event loop throws a `SuspendError`.

API functions that may wait for the network (anything that creates a layer, e.g. `loadProject()` and `loadLayerDefinition()`, or downloads legend graphics like `renderLegend()` and `symbolImage()`) queue their work into the main loop with `QgisEventLoop::run` ([`src/api/QgisEventLoop.hpp`](../src/api/QgisEventLoop.hpp)) and return a Promise. The queued tasks run one after another, never nested in each other.

Emscripten functions that always suspend can't be called from a synchronous embind call either: `fsync` is therefore replaced with `fdatasync` in [`src/qgis-js.cpp`](../src/qgis-js.cpp).

### 2. No blocking waits on the main thread

A request made on a worker thread is still performed by the browser on the main thread. A main thread that blocks in a pthread wait (`QWaitCondition`, `QThread::wait()`, `QFuture::waitForFinished()`, ...) for a thread that waits for the network never gets that reply: the tab freezes.

Wait in a nested `QEventLoop` instead, which suspends under JSPI. The QGIS overlay port patches the places that did this (`build/vcpkg-ports/qgis/*.patch`): `QgsBlockingNetworkRequest` and the synchronous requests of the WFS provider run inline on the main thread.

### 3. Create the main network access manager first

The `QgsNetworkAccessManager` of a worker thread copies its setup from the main thread's one. `main()` creates it before any thread uses one, because `QgsApplication::initQgis()` isn't called. Register request preprocessors there as well, before the first request.

### 4. Every dedicated `QThread` needs a pool slot

All threads come from a fixed pool of Web Workers (`PTHREAD_POOL_SIZE` in [`CMakeLists.txt`](../CMakeLists.txt), `PTHREAD_POOL_SIZE_STRICT=2`): creating a thread beyond it fails with `QThread::start: Thread creation error`.

The `QThreadPool` gets `threadPoolSize()` threads ([`packages/qgis-js/src/runtime.ts`](../packages/qgis-js/src/runtime.ts)), and the pool has `EXTRA_THREAD_POOL_SIZE` more for dedicated `QThread`s:

- the `QgsTileDownloadManager` worker (WMTS/XYZ tiles)
- one `QgsThreadedFeatureDownloader` per WFS/OGC API Features layer

A worker only returns to the pool once the main thread has handled the exited thread's cleanup, so keep some headroom. Code that starts a new `QThread` has to raise `EXTRA_THREAD_POOL_SIZE`, or avoid the thread (the WFS cache keep-alive thread is disabled by a patch for that reason).

## Symptoms

| Symptom                                                                   | Likely cause                                                                                                                                                                  |
| ------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `SuspendError: trying to suspend without WebAssembly.promising`           | A synchronous call from JavaScript reached a nested event loop or an async Emscripten function ([rule 1](#1-calls-from-javascript-that-may-wait-go-through-qgiseventlooprun)) |
| The tab freezes                                                           | A blocking wait on the main thread ([rule 2](#2-no-blocking-waits-on-the-main-thread))                                                                                        |
| `QThread::start: Thread creation error`, a render job or layer never ends | The thread pool is exhausted ([rule 4](#4-every-dedicated-qthread-needs-a-pool-slot))                                                                                         |
| `memory access out of bounds` in network callbacks                        | A network reply destroyed on a worker thread while its download is still running (a Qt 6.11 bug, already fixed upstream)                                                      |

To find where a thread waits, record a performance trace in Chrome DevTools: `Dev` and `Debug` builds are linked with `--profiling-funcs`, so the samples of every thread show C++ function names.
