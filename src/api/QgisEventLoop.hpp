#pragma once

#include <deque>
#include <exception>
#include <functional>
#include <string>
#include <utility>

#include <QCoreApplication>
#include <QMetaObject>

#include <emscripten/val.h>

// With JSPI only the stack of the Qt main loop (main() -> exec()) can suspend. A JS -> C++
// call that may open a nested QEventLoop (e.g. a WMS provider downloading its capabilities)
// therefore queues its work into the main loop and returns a Promise. Queued tasks run one
// after another, never nested in each other.
namespace QgisEventLoop {

  struct Task {
    std::function<emscripten::val()> run;
    emscripten::val resolve;
    emscripten::val reject;
  };

  inline std::deque<Task> &queue() {
    static std::deque<Task> tasks;
    return tasks;
  }

  inline bool &isRunning() {
    static bool running = false;
    return running;
  }

  inline void scheduleNext();

  inline void runNext() {
    if (isRunning() || queue().empty()) return;
    isRunning() = true;
    Task task = std::move(queue().front());
    queue().pop_front();
    try {
      task.resolve(task.run());
    } catch (const std::exception &e) {
      task.reject(emscripten::val::global("Error").new_(std::string(e.what())));
    } catch (...) {
      task.reject(emscripten::val::global("Error").new_(std::string("Unknown C++ exception")));
    }
    isRunning() = false;
    if (!queue().empty()) scheduleNext();
  }

  inline void scheduleNext() {
    QMetaObject::invokeMethod(
      QCoreApplication::instance(), [] { runNext(); }, Qt::QueuedConnection);
  }

  inline emscripten::val run(std::function<emscripten::val()> fn) {
    emscripten::val promise =
      emscripten::val::global("Promise").call<emscripten::val>("withResolvers");
    queue().push_back({std::move(fn), promise["resolve"], promise["reject"]});
    scheduleNext();
    return promise["promise"];
  }

} // namespace QgisEventLoop
