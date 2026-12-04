#pragma once

#include <qgsmaprendererjob.h>

#include <emscripten/bind.h>

#include "./QgsMapRendererJob.hpp"

static emscripten::val QgsMapRendererQImageJob_renderedImage(QgsMapRendererQImageJob &job) {
  const QImage image = job.renderedImage().convertToFormat(QImage::Format_RGBA8888);
  const emscripten::val view = emscripten::val(emscripten::typed_memory_view(
    static_cast<size_t>(image.width()) * image.height() * 4, image.constBits()));
  // copy the pixels out of the wasm heap, which is freed afterwards: slice() of a view of the
  // same type copies the memory in one go instead of converting each element
  return emscripten::val::global("Uint8ClampedArray")
    .new_(view["buffer"], view["byteOffset"], view["length"])
    .call<emscripten::val>("slice");
}

EMSCRIPTEN_BINDINGS(QgsMapRendererQImageJob) {
  emscripten::class_<QgsMapRendererQImageJob, emscripten::base<QgsMapRendererJob>>(
    "QgsMapRendererQImageJob")
    .function("renderedImage", &QgsMapRendererQImageJob_renderedImage);
}
