#include <memory>
#include <optional>
#include <string>

#include <qgscoordinatetransform.h>
#include <qgsexception.h>
#include <qgsexpressioncontextutils.h>
#include <qgslayerdefinition.h>
#include <qgslayertree.h>
#include <qgslayertreemodel.h>
#include <qgsmaprenderercustompainterjob.h>
#include <qgsmaprendererparalleljob.h>
#include <qgsmaprenderersequentialjob.h>
#include <qgsmapsettings.h>
#include <qgsproject.h>
#include <qgsprojectviewsettings.h>
#include <qgsreferencedgeometry.h>
#include <qgstiles.h>

#include <QImage>
#include <QPointer>
#include <QString>
#include <QtConcurrent/QtConcurrent>

#include "../model/QgsBox3D.hpp"
#include "../model/QgsCircle.hpp"
#include "../model/QgsCircularString.hpp"
#include "../model/QgsCompoundCurve.hpp"
#include "../model/QgsCurvePolygon.hpp"
#include "../model/QgsEllipse.hpp"
#include "../model/QgsExpression.hpp"
#include "../model/QgsExpressionContext.hpp"
#include "../model/QgsFeature.hpp"
#include "../model/QgsFeatureRequest.hpp"
#include "../model/QgsGeometryCollection.hpp"
#include "../model/QgsLayerTreeLayer.hpp"
#include "../model/QgsLineString.hpp"
#include "../model/QgsMapRendererJob.hpp"
#include "../model/QgsMapRendererParallelJob.hpp"
#include "../model/QgsMapRendererQImageJob.hpp"
#include "../model/QgsMultiCurve.hpp"
#include "../model/QgsMultiLineString.hpp"
#include "../model/QgsMultiPoint.hpp"
#include "../model/QgsMultiPolygon.hpp"
#include "../model/QgsMultiSurface.hpp"
#include "../model/QgsPoint.hpp"
#include "../model/QgsPointXY.hpp"
#include "../model/QgsPolygon.hpp"
#include "../model/QgsQuadrilateral.hpp"
#include "../model/QgsRectangle.hpp"
#include "../model/QgsRegularPolygon.hpp"
#include "../model/QgsTriangle.hpp"
#include "../model/QgsWkbTypes.hpp"

#include "QgisEventLoop.hpp"

#include <emscripten/bind.h>
#include <emscripten/val.h>

QList<QgsMapLayer *> QgisApi_allLayers() {
  return QgsProject::instance()->layerTreeRoot()->layerOrder();
}

QList<QgsMapLayer *> QgisApi_visibleLayers() {
  QList<QgsMapLayer *> result = {};
  auto root = QgsProject::instance()->layerTreeRoot();
  const QList<QgsMapLayer *> allLayers = root->layerOrder();
  for (QgsMapLayer *layer : allLayers) {
    QgsLayerTreeLayer *nodeLayer = root->findLayer(layer->id());
    if (nodeLayer && nodeLayer->layer()->isSpatial() && nodeLayer->isVisible()) {
      result << layer;
    }
  }
  return result;
}

QList<QgsMapLayer *> resolveLayers(std::optional<emscripten::val> layerIds) {
  if (!layerIds.has_value() || layerIds->isUndefined() || layerIds->isNull())
    return QgisApi_visibleLayers();
  QList<QgsMapLayer *> result;
  int length = (*layerIds)["length"].as<int>();
  for (int i = 0; i < length; i++) {
    std::string id = (*layerIds)[i].as<std::string>();
    QgsMapLayer *layer = QgsProject::instance()->mapLayer(QString::fromStdString(id));
    if (layer) result << layer;
  }
  return result;
}

emscripten::val QgisApi_loadProject(std::string filename) {
  return QgisEventLoop::run([filename] {
    Qgis::ProjectReadFlags readFlags =
      Qgis::ProjectReadFlag::ForceReadOnlyLayers | Qgis::ProjectReadFlag::TrustLayerMetadata;
    return emscripten::val(
      QgsProject::instance()->read(QString::fromStdString(filename), readFlags));
  });
}

QgsRectangle QgisApi_fullExtent(std::optional<emscripten::val> layerIds) {
  QgsMapSettings mapSettings;
  mapSettings.setDestinationCrs(QgsProject::instance()->crs());
  mapSettings.setLayers(resolveLayers(layerIds));
  return mapSettings.fullExtent();
}

emscripten::val QgisApi_defaultViewExtent() {
  const QgsProject *project = QgsProject::instance();
  const QgsReferencedRectangle extent = project->viewSettings()->defaultViewExtent();
  if (extent.isEmpty()) return emscripten::val::null();
  QgsCoordinateTransform transform(extent.crs(), project->crs(), project->transformContext());
  transform.setBallparkTransformsAreAppropriate(true);
  try {
    const QgsRectangle result = transform.transformBoundingBox(extent);
    if (result.isEmpty()) return emscripten::val::null();
    return emscripten::val(result);
  } catch (const QgsCsException &) {
    return emscripten::val::null();
  }
}

std::string QgisApi_srid() {
  return QgsProject::instance()->crs().authid().toStdString();
}

void QgisApi_renderXYZTile(
  unsigned long x,
  unsigned long y,
  unsigned int z,
  unsigned int tileSize,
  float pixelRatio,
  float extentBufferFactor,
  emscripten::val callback,
  std::optional<emscripten::val> layerIds) {

  QgsMapSettings mapSettings;

  mapSettings.setOutputImageFormat(QImage::Format_ARGB32);
  mapSettings.setBackgroundColor(Qt::transparent);
  mapSettings.setOutputSize(QSize(tileSize, tileSize));
  mapSettings.setOutputDpi(96.0 * pixelRatio);

  mapSettings.setLayers(resolveLayers(layerIds));

  mapSettings.setDestinationCrs(QgsCoordinateReferenceSystem(QStringLiteral("EPSG:3857")));

  QgsTileMatrix mTileMatrix = QgsTileMatrix::fromWebMercator(z);
  auto extent = mTileMatrix.tileExtent(QgsTileXYZ(x, y, z));
  mapSettings.setExtent(extent);

  auto tileExtentBuffer = extent.width() * extentBufferFactor;
  if (tileExtentBuffer > 0.0) {
    mapSettings.setExtentBuffer(tileExtentBuffer);
  }

  mapSettings.setFlag(Qgis::MapSettingsFlag::RenderMapTile, true);

  QgsExpressionContext context = QgsProject::instance()->createExpressionContext();
  context << QgsExpressionContextUtils::mapSettingsScope(mapSettings);
  mapSettings.setExpressionContext(context);

  mapSettings.setPathResolver(QgsProject::instance()->pathResolver());

  QgsMapRendererSequentialJob *job = new QgsMapRendererSequentialJob(mapSettings);
  QObject::connect(job, &QgsMapRendererSequentialJob::finished, [job, callback] {
    auto image = job->renderedImage();
    image.rgbSwap(); // for html canvas
    callback(emscripten::val(emscripten::typed_memory_view(
      image.width() * image.height() * 4, (const unsigned char *)image.constBits())));
    job->deleteLater();
  });
  job->start();
}

void QgisApi_renderImage(
  std::string srid,
  const QgsRectangle &extent,
  unsigned int width,
  unsigned int height,
  float pixelRatio,
  emscripten::val callback,
  std::optional<emscripten::val> layerIds) {

  QgsMapSettings mapSettings;

  mapSettings.setOutputImageFormat(QImage::Format_ARGB32);
  mapSettings.setBackgroundColor(Qt::transparent);
  mapSettings.setOutputSize(QSize(width, height));
  mapSettings.setOutputDpi(96.0 * pixelRatio);

  mapSettings.setLayers(resolveLayers(layerIds));

  mapSettings.setDestinationCrs(QgsCoordinateReferenceSystem(QString::fromStdString(srid)));

  mapSettings.setExtent(extent);

  QgsExpressionContext context = QgsProject::instance()->createExpressionContext();
  context << QgsExpressionContextUtils::mapSettingsScope(mapSettings);
  mapSettings.setExpressionContext(context);

  mapSettings.setPathResolver(QgsProject::instance()->pathResolver());

  // START optimizations
  QgsVectorSimplifyMethod simplify;
  simplify.setSimplifyHints(Qgis::VectorRenderingSimplificationFlag::FullSimplification);
  mapSettings.setSimplifyMethod(simplify);

  mapSettings.setFlag(Qgis::MapSettingsFlag::UseRenderingOptimization, true);
  mapSettings.setFlag(Qgis::MapSettingsFlag::ForceRasterMasks, true);

  mapSettings.setRendererUsage(Qgis::RendererUsage::View);
  // END optimizations

  QgsMapRendererParallelJob *job = new QgsMapRendererParallelJob(mapSettings);

  QObject::connect(job, &QgsMapRendererParallelJob::finished, [job, callback] {
    auto image = job->renderedImage();
    image.rgbSwap(); // for html canvas
    callback(emscripten::val(emscripten::typed_memory_view(
      image.width() * image.height() * 4, (const unsigned char *)image.constBits())));
    job->deleteLater();
  });

  job->start();
}

QgsMapRendererParallelJob *QgisApi_renderJob(
  std::string srid,
  const QgsRectangle &extent,
  unsigned int width,
  unsigned int height,
  float pixelRatio,
  std::optional<emscripten::val> layerIds) {

  QgsMapSettings mapSettings;

  mapSettings.setOutputImageFormat(QImage::Format_ARGB32);
  mapSettings.setBackgroundColor(Qt::transparent);
  mapSettings.setOutputSize(QSize(width, height));
  mapSettings.setOutputDpi(96.0 * pixelRatio);

  mapSettings.setLayers(resolveLayers(layerIds));

  mapSettings.setDestinationCrs(QgsCoordinateReferenceSystem(QString::fromStdString(srid)));

  mapSettings.setExtent(extent);

  QgsExpressionContext context = QgsProject::instance()->createExpressionContext();
  context << QgsExpressionContextUtils::mapSettingsScope(mapSettings);
  mapSettings.setExpressionContext(context);

  mapSettings.setPathResolver(QgsProject::instance()->pathResolver());

  // START optimizations
  QgsVectorSimplifyMethod simplify;
  simplify.setSimplifyHints(Qgis::VectorRenderingSimplificationFlag::FullSimplification);
  mapSettings.setSimplifyMethod(simplify);

  mapSettings.setFlag(Qgis::MapSettingsFlag::UseRenderingOptimization, true);
  mapSettings.setFlag(Qgis::MapSettingsFlag::ForceRasterMasks, true);
  mapSettings.setFlag(Qgis::MapSettingsFlag::RenderPartialOutput, true);

  mapSettings.setRendererUsage(Qgis::RendererUsage::View);
  // END optimizations

  QgsMapRendererParallelJob *job = new QgsMapRendererParallelJob(mapSettings);
  // deleted once its finished callbacks have run, like the jobs of renderImage() and renderXYZTile()
  QObject::connect(job, &QgsMapRendererJob::finished, job, &QObject::deleteLater);

  if (mapSettings.hasValidSettings()) {
    job->start();
  } else {
    // start() would emit finished right away, before JS can register its callbacks
    QMetaObject::invokeMethod(
      job, [job] { job->start(); }, Qt::QueuedConnection);
  }

  return job;
}

const QgsRectangle QgisApi_transformRectangle(
  const QgsRectangle &inputRectangle, std::string inputSrid, std::string outputSrid) {
  QgsCoordinateTransform transform(
    QgsCoordinateReferenceSystem(QString::fromStdString(inputSrid)),
    QgsCoordinateReferenceSystem(QString::fromStdString(outputSrid)),
    QgsProject::instance());
  return transform.transformBoundingBox(inputRectangle);
}

LayerTreeGroup QgisApi_layerTreeRoot() {
  return LayerTreeGroup(QgsProject::instance()->layerTreeRoot());
}

const std::vector<std::string> QgisApi_mapThemes() {
  std::vector<std::string> result = {};
  for (const QString &theme : QgsProject::instance()->mapThemeCollection()->mapThemes()) {
    result.push_back(theme.toStdString());
  }
  return result;
}

const std::string QgisApi_getMapTheme() {
  QgsLayerTree *layerTreeRoot = QgsProject::instance()->layerTreeRoot();
  QgsMapThemeCollection *collection = QgsProject::instance()->mapThemeCollection();
  QgsLayerTreeModel model(layerTreeRoot);
  auto currentState = QgsMapThemeCollection::createThemeFromCurrentState(layerTreeRoot, &model);
  for (const QString &theme : QgsProject::instance()->mapThemeCollection()->mapThemes()) {
    if (currentState == QgsProject::instance()->mapThemeCollection()->mapThemeState(theme)) {
      return theme.toStdString();
    }
  }
  return "";
}

const bool QgisApi_setMapTheme(std::string themeName) {
  QString qThemeName = QString::fromStdString(themeName);
  if (!QgsProject::instance()->mapThemeCollection()->hasMapTheme(qThemeName)) {
    return false;
  } else {
    QgsLayerTree *layerTreeRoot = QgsProject::instance()->layerTreeRoot();
    QgsMapThemeCollection *collection = QgsProject::instance()->mapThemeCollection();
    QgsLayerTreeModel model(layerTreeRoot);
    collection->applyTheme(qThemeName, layerTreeRoot, &model);
    return true;
  }
}

emscripten::val QgisApi_globalVariables() {
  emscripten::val result = emscripten::val::object();
  std::unique_ptr<QgsExpressionContextScope> scope(QgsExpressionContextUtils::globalScope());
  for (const QString &name : scope->variableNames()) {
    result.set(name.toStdString(), scope->variable(name).toString().toStdString());
  }
  return result;
}

emscripten::val QgisApi_projectVariables() {
  emscripten::val result = emscripten::val::object();
  std::unique_ptr<QgsExpressionContextScope> scope(
    QgsExpressionContextUtils::projectScope(QgsProject::instance()));
  for (const QString &name : scope->variableNames()) {
    result.set(name.toStdString(), scope->variable(name).toString().toStdString());
  }
  return result;
}

void QgisApi_setGlobalVariables(emscripten::val variables) {
  QVariantMap vars;
  emscripten::val keys = emscripten::val::global("Object").call<emscripten::val>("keys", variables);
  int length = keys["length"].as<int>();
  for (int i = 0; i < length; i++) {
    std::string key = keys[i].as<std::string>();
    std::string value = variables[key].as<std::string>();
    vars.insert(QString::fromStdString(key), QString::fromStdString(value));
  }
  QgsExpressionContextUtils::setGlobalVariables(vars);
}

void QgisApi_setProjectVariables(emscripten::val variables) {
  QVariantMap vars;
  emscripten::val keys = emscripten::val::global("Object").call<emscripten::val>("keys", variables);
  int length = keys["length"].as<int>();
  for (int i = 0; i < length; i++) {
    std::string key = keys[i].as<std::string>();
    std::string value = variables[key].as<std::string>();
    vars.insert(QString::fromStdString(key), QString::fromStdString(value));
  }
  QgsExpressionContextUtils::setProjectVariables(QgsProject::instance(), vars);
}

emscripten::val QgisApi_renderLegend(float dpi, std::optional<emscripten::val> layerIds) {
  std::optional<QStringList> ids;
  if (layerIds.has_value() && !layerIds->isUndefined() && !layerIds->isNull()) {
    ids = QStringList();
    int length = (*layerIds)["length"].as<int>();
    for (int i = 0; i < length; i++) {
      ids->append(QString::fromStdString((*layerIds)[i].as<std::string>()));
    }
  }
  return QgisEventLoop::run([dpi, ids] {
    if (!ids.has_value()) {
      return emscripten::val(renderLegendForTree(QgsProject::instance()->layerTreeRoot(), dpi));
    }
    QgsLayerTree tempRoot;
    for (const QString &id : *ids) {
      QgsMapLayer *layer = QgsProject::instance()->mapLayer(id);
      if (layer) tempRoot.addLayer(layer);
    }
    return emscripten::val(renderLegendForTree(&tempRoot, dpi));
  });
}

struct LayerDefinitionResult {
  bool success;
  std::string errorMessage;
};

// Identify mode mirrors the relevant subset of QgsMapToolIdentify::IdentifyMode.
// We deliberately only ship the top-down modes (and we don't pull in qgis_gui).
//   TopDownStopAtFirst = 0: walk visible layers top-down, return after the
//                           first layer that yields any hits.
//   TopDownAll         = 1: walk all visible layers top-down, return every hit.
emscripten::val QgisApi_identify(const QgsRectangle &rect, std::string rectSrid, int mode) {
  emscripten::val results = emscripten::val::array();

  QgsCoordinateReferenceSystem rectCrs(QString::fromStdString(rectSrid));
  const QgsCoordinateTransformContext &transformContext =
    QgsProject::instance()->transformContext();

  // QgisApi_visibleLayers() returns visible layers in render order; the first
  // entry is the topmost layer in the layer tree.
  const QList<QgsMapLayer *> layers = QgisApi_visibleLayers();

  for (QgsMapLayer *layer : layers) {
    QgsVectorLayer *vl = qobject_cast<QgsVectorLayer *>(layer);
    if (!vl) continue;

    QgsFeatureRequest req;
    req.setDestinationCrs(rectCrs, transformContext);
    req.setFilterRect(rect);
    req.setFlags(Qgis::FeatureRequestFlag::ExactIntersect);

    emscripten::val featuresArr = emscripten::val::array();
    QgsFeatureIterator it = vl->getFeatures(req);
    QgsFeature f;
    while (it.nextFeature(f)) {
      featuresArr.call<void>("push", Feature(f));
    }
    it.close();

    if (featuresArr["length"].as<int>() == 0) continue;

    emscripten::val result = emscripten::val::object();
    result.set("layer", wrapLayer(vl));
    result.set("features", featuresArr);
    results.call<void>("push", result);

    if (mode == 0 /* TopDownStopAtFirst */) break;
  }

  return results;
}

// Add a JS-constructed (typically memory) layer to the current project.
// Ownership of the underlying QgsVectorLayer pointer is transferred to
// QgsProject — the caller's wrapper must not be used to free it.
bool QgisApi_addMapLayer(const VectorLayer &layer) {
  QgsVectorLayer *vl = layer.nativeVectorLayer();
  if (!vl) return false;
  return QgsProject::instance()->addMapLayer(vl) != nullptr;
}

// Wipe the current project — drops layers, layouts, variables. The global
// QgsProject::instance() singleton is reset to an empty state ready to
// build a fresh project on top of.
void QgisApi_clearProject() {
  QgsProject::instance()->clear();
}

emscripten::val
QgisApi_loadLayerDefinition(std::string path, std::optional<LayerTreeGroup> targetGroup) {
  QPointer<QgsLayerTreeGroup> group = QgsProject::instance()->layerTreeRoot();
  if (targetGroup.has_value() && targetGroup->isValid()) {
    group = static_cast<QgsLayerTreeGroup *>(targetGroup->nativeNode());
  }
  return QgisEventLoop::run([path, group] {
    if (!group) {
      return emscripten::val(LayerDefinitionResult{false, "The target group no longer exists"});
    }
    QString errorMessage;
    bool ok = QgsLayerDefinition::loadLayerDefinition(
      QString::fromStdString(path), QgsProject::instance(), group, errorMessage);
    return emscripten::val(LayerDefinitionResult{ok, errorMessage.toStdString()});
  });
}

EMSCRIPTEN_BINDINGS(QgisApi) {
  emscripten::value_object<LayerDefinitionResult>("LayerDefinitionResult")
    .field("success", &LayerDefinitionResult::success)
    .field("errorMessage", &LayerDefinitionResult::errorMessage);
  emscripten::function("loadProject", &QgisApi_loadProject);
  emscripten::function("fullExtent", &QgisApi_fullExtent);
  emscripten::function("defaultViewExtent", &QgisApi_defaultViewExtent);
  emscripten::function("srid", &QgisApi_srid);
  emscripten::function("renderImage", &QgisApi_renderImage);
  emscripten::function("renderXYZTile", &QgisApi_renderXYZTile);
  emscripten::function("renderJob", &QgisApi_renderJob, emscripten::allow_raw_pointers());
  emscripten::function("transformRectangle", &QgisApi_transformRectangle);
  emscripten::function("layerTreeRoot", &QgisApi_layerTreeRoot);
  emscripten::function("mapThemes", &QgisApi_mapThemes);
  emscripten::function("getMapTheme", &QgisApi_getMapTheme);
  emscripten::function("setMapTheme", &QgisApi_setMapTheme);
  emscripten::register_vector<std::string>("vector<std::string>");
  emscripten::register_optional<emscripten::val>();
  emscripten::register_optional<LayerTreeGroup>();
  emscripten::function("globalVariables", &QgisApi_globalVariables);
  emscripten::function("projectVariables", &QgisApi_projectVariables);
  emscripten::function("setGlobalVariables", &QgisApi_setGlobalVariables);
  emscripten::function("setProjectVariables", &QgisApi_setProjectVariables);
  emscripten::function("renderLegend", &QgisApi_renderLegend);
  emscripten::function("loadLayerDefinition", &QgisApi_loadLayerDefinition);
  emscripten::function("identify", &QgisApi_identify);
  emscripten::function("addMapLayer", &QgisApi_addMapLayer);
  emscripten::function("clearProject", &QgisApi_clearProject);
}
