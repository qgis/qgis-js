#pragma once

#include <qgsmaprendererjob.h>

#include <emscripten/bind.h>

static void QgsMapRendererJob_finished(QgsMapRendererJob &job, emscripten::val callback) {
  QObject::connect(&job, &QgsMapRendererJob::finished, [callback] { callback(); });
}

static void QgsMapRendererJob_destroyed(QgsMapRendererJob &job, emscripten::val callback) {
  QObject::connect(&job, &QObject::destroyed, [callback] { callback(); });
}

EMSCRIPTEN_BINDINGS(QgsMapRendererJob) {
  emscripten::class_<QgsMapRendererJob>("QgsMapRendererJob")
    // blocking the main thread on the render threads could deadlock their network requests
    .function("cancel", &QgsMapRendererJob::cancelWithoutBlocking)
    .function("cancelWithoutBlocking", &QgsMapRendererJob::cancelWithoutBlocking)
    .function("isActive", &QgsMapRendererJob::isActive)
    .function("renderingTime", &QgsMapRendererJob::renderingTime)
    // signals
    .function("finished", &QgsMapRendererJob_finished)
    .function("destroyed", &QgsMapRendererJob_destroyed);
}
