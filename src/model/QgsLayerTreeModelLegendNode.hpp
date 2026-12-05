#pragma once

#include <cmath>
#include <string>

#include <qgslayertree.h>
#include <qgslayertreelayer.h>
#include <qgslayertreemodel.h>
#include <qgslayertreemodellegendnode.h>
#include <qgslegendrenderer.h>
#include <qgslegendsettings.h>
#include <qgsmaplayer.h>
#include <qgsmaplayerlegend.h>
#include <qgsrendercontext.h>
#include <qgssymbol.h>

#include <QBuffer>
#include <QIcon>
#include <QImage>
#include <QPainter>
#include <QPixmap>
#include <QPointer>
#include <QVariant>

#include <emscripten/bind.h>
#include <emscripten/val.h>

#include "../api/QgisEventLoop.hpp"

inline QList<QPointer<QgsLayerTreeModelLegendNode>> &legendNodesCache() {
  static QList<QPointer<QgsLayerTreeModelLegendNode>> cache;
  return cache;
}

inline std::string imageToDataUrl(const QImage &image) {
  if (image.isNull()) return "";
  QByteArray ba;
  QBuffer buffer(&ba);
  buffer.open(QIODevice::WriteOnly);
  image.save(&buffer, "PNG");
  return "data:image/png;base64," + ba.toBase64().toStdString();
}

// Waits for WMS legend graphics (GetLegendGraphic) in a nested event loop, so it has to run in a
// QgisEventLoop::run task.
inline std::string renderLegendForTree(QgsLayerTree *tree, float dpi) {
  QgsLayerTreeModel model(tree);

  QgsLegendSettings settings;
  settings.setTitle("");
  settings.setSynchronousLegendRequests(true);

  QgsRenderContext context;
  context.setScaleFactor(dpi / 25.4);

  QgsLegendRenderer renderer(&model, settings);
  QSizeF minSize = renderer.minimumSize(&context);

  int width = static_cast<int>(std::ceil(minSize.width() * dpi / 25.4));
  int height = static_cast<int>(std::ceil(minSize.height() * dpi / 25.4));
  if (width <= 0 || height <= 0) return "";

  QImage image(width, height, QImage::Format_ARGB32);
  image.fill(Qt::transparent);
  image.setDotsPerMeterX(static_cast<int>(dpi / 25.4 * 1000));
  image.setDotsPerMeterY(static_cast<int>(dpi / 25.4 * 1000));

  QPainter painter(&image);
  painter.setRenderHint(QPainter::Antialiasing, true);
  painter.scale(dpi / 25.4, dpi / 25.4);
  QgsRenderContext renderContext = QgsRenderContext::fromQPainter(&painter);
  renderContext.setScaleFactor(dpi / 25.4);

  renderer.setLegendSize(minSize);
  renderer.drawLegend(renderContext);
  painter.end();

  return imageToDataUrl(image);
}

class LegendNode {
public:
  LegendNode() = default;
  LegendNode(QgsLayerTreeModelLegendNode *node) : _node(node) {}

  bool isValid() const {
    return !_node.isNull();
  }

  std::string label() const {
    if (!_node) return "";
    return _node->data(Qt::DisplayRole).toString().toStdString();
  }

  emscripten::val symbolImage(int size) const {
    QPointer<QgsLayerTreeModelLegendNode> node = _node;
    return QgisEventLoop::run([node, size] { return emscripten::val(symbolImageOf(node, size)); });
  }

private:
  QPointer<QgsLayerTreeModelLegendNode> _node;

  static std::string symbolImageOf(QgsLayerTreeModelLegendNode *node, int size) {
    if (!node) return "";
    if (auto *symNode = dynamic_cast<QgsSymbolLegendNode *>(node)) {
      if (const QgsSymbol *symbol = symNode->symbol()) {
        QImage img = const_cast<QgsSymbol *>(symbol)->asImage(QSize(size, size));
        return imageToDataUrl(img);
      }
    }
    if (qobject_cast<QgsWmsLegendNode *>(node)) return imageToDataUrl(wmsLegendGraphic(node));
    QVariant iconData = node->data(Qt::DecorationRole);
    if (iconData.canConvert<QIcon>()) {
      QIcon icon = iconData.value<QIcon>();
      QPixmap pix = icon.pixmap(QSize(size, size));
      if (!pix.isNull()) return imageToDataUrl(pix.toImage());
    }
    return "";
  }

  // A QgsWmsLegendNode only downloads its graphic (GetLegendGraphic) when it belongs to a
  // QgsLayerTreeModel, so this uses the same node of a temporary model. Waits in a nested event
  // loop, so it has to run in a QgisEventLoop::run task.
  static QImage wmsLegendGraphic(QgsLayerTreeModelLegendNode *node) {
    const int index = legendNodesCache().indexOf(node);
    QgsMapLayer *layer = node->layerNode()->layer();
    if (index < 0 || !layer) return QImage();
    QgsLayerTree tempRoot;
    QgsLayerTreeLayer *treeLayer = tempRoot.addLayer(layer);
    QgsLayerTreeModel model(&tempRoot);
    const QList<QgsLayerTreeModelLegendNode *> nodes = model.layerLegendNodes(treeLayer);
    if (index >= nodes.size()) return QImage();
    auto *wmsNode = qobject_cast<QgsWmsLegendNode *>(nodes[index]);
    return wmsNode ? wmsNode->getLegendGraphicBlocking() : QImage();
  }
};

EMSCRIPTEN_BINDINGS(QgsLayerTreeModelLegendNode) {
  emscripten::class_<LegendNode>("QgsLayerTreeModelLegendNode")
    .constructor<>()
    .function("isValid", &LegendNode::isValid)
    .function("label", &LegendNode::label)
    .function("symbolImage", &LegendNode::symbolImage);
}
