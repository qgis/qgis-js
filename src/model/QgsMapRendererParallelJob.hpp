#pragma once

#include <qgsmaprendererparalleljob.h>

#include <emscripten/bind.h>

#include "./QgsMapRendererQImageJob.hpp"

EMSCRIPTEN_BINDINGS(QgsMapRendererParallelJob) {
  // cancel(), cancelWithoutBlocking(), isActive() and renderingTime() come from the
  // QgsMapRendererJob binding, where cancel() doesn't block
  emscripten::class_<QgsMapRendererParallelJob, emscripten::base<QgsMapRendererQImageJob>>(
    "QgsMapRendererParallelJob");
}
