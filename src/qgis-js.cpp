
#include "cpl_conv.h"
#include <expat.h>
#include <gdal.h>
#include <geos_c.h>
#include <proj.h>
#include <qt6keychain/keychain.h>
#include <spatialindex/capi/sidx_api.h>
#include <sqlite3.h>
#include <zip.h>

#include <qgis.h>
#include <qgsapplication.h>
#include <qgscoordinatereferencesystem.h>
#include <qgsfontmanager.h>
#include <qgslayertree.h>
#include <qgsmaprenderercustompainterjob.h>
#include <qgsmaprenderersequentialjob.h>
#include <qgsmapsettings.h>
#include <qgsnetworkaccessmanager.h>
#include <qgsproject.h>
#include <qgsprojutils.h>
#include <qgsproviderregistry.h>
#include <qgssettingsregistrycore.h>

#include <QFileInfo>
#include <QGuiApplication>
#include <QHttpHeaders>
#include <QNetworkRequest>
#include <QTemporaryDir>
#include <QTimer>
#include <QtGlobal>

#include <emscripten/val.h>

#include <unistd.h>

// With JSPI, Emscripten's fsync (fd_sync) always suspends, which fails when called from a
// synchronous embind call (e.g. SQLite commits during QgsProject::read). fdatasync is the
// synchronous equivalent and, like fsync, a no-op on MEMFS.
extern "C" int fsync(int fd) {
  return fdatasync(fd);
}

static const QTemporaryDir temp;
static QGuiApplication *app;

static const bool testLibraries = false;

int main(int argc, char *argv[]) {
  // set PROJ search paths
  const char *path = "/proj";
  proj_context_set_search_paths(nullptr, 1, &path);

  // START optimizations
  sqlite3_vfs_register(sqlite3_vfs_find("unix-none"), 1);

  CPLSetConfigOption("DO_NOT_ENABLE_WAL", "YES");
  CPLSetConfigOption("OGR_SQLITE_JOURNAL", "OFF");
  CPLSetConfigOption("OGR_SQLITE_CACHE", "128");
  CPLSetConfigOption("OGR_SQLITE_SYNCHRONOUS", "OFF");
  CPLSetConfigOption("NOLOCK", "YES");
  CPLSetConfigOption("IMMUTABLE", "YES");
  // END optimizations

  // needed?
  QCoreApplication::setOrganizationName("QGIS");
  QCoreApplication::setOrganizationDomain("qgis.org");
  QCoreApplication::setApplicationName("qgis-js");

  // prevent warning from QWasmLocalStorageSettingsPrivate
  QSettings::setDefaultFormat(QSettings::IniFormat);
  QSettings::setPath(
    QSettings::IniFormat, QSettings::UserScope, temp.path() + QString("/settings"));

  app = new QGuiApplication(argc, argv);
  // qDebug() << "QgsApplication::init";
  QgsApplication::init(temp.path());
  QgsApplication::setPkgDataPath("/qgis"); // as set in CMakeLists.txt

  // QgsApplication::initQgis() is not called, but the network access managers of other threads
  // (render jobs, tile downloads) need the main thread one, see QgsNetworkAccessManager::instance()
  QgsNetworkAccessManager::instance();

  // QGIS sets a User-Agent header, which browsers either refuse (Chrome) or send, making every
  // request a CORS preflight that most servers reject because "user-agent" is not allowed (Firefox)
  QgsNetworkAccessManager::setRequestPreprocessor([](QNetworkRequest *request) {
    QHttpHeaders headers = request->headers();
    headers.removeAll(QHttpHeaders::WellKnownHeader::UserAgent);
    request->setHeaders(headers);
  });

  int maxThreads = 4;
  emscripten::val qgisJsMaxThreads = emscripten::val::module_property("qgisJsMaxThreads");
  if (!qgisJsMaxThreads.isUndefined()) {
    int maxThreadsValue = qgisJsMaxThreads.as<int>();
    if (maxThreadsValue > 0) {
      maxThreads = maxThreadsValue;
    }
  }
  QgsApplication::setMaxThreads(maxThreads);

  QgsSettingsRegistryCore::settingsLayerParallelLoading->setValue(false);
  QgsFontManager::settingsDownloadMissingFonts->setValue(false);

  if (testLibraries) {

    // version information
    qDebug() << "qgis " << Qgis::version() << " (" << Qgis::devVersion() << ")";
    qDebug() << "qt " << QString(QT_VERSION_STR);
    qDebug() << "gdal " << QString(GDAL_RELEASE_NAME);
    PJ_INFO info = proj_info();
    const QString projVersionCompiled{QStringLiteral("%1.%2.%3")
                                        .arg(PROJ_VERSION_MAJOR)
                                        .arg(PROJ_VERSION_MINOR)
                                        .arg(PROJ_VERSION_PATCH)};
    qDebug() << "proj " << projVersionCompiled;
    qDebug() << "geos " << QString(GEOS_CAPI_VERSION);
    qDebug() << "sqlite " << QString{SQLITE_VERSION};
    // no PDAL
    // no postgres
    // no spatialite
    qDebug() << "OS " << QSysInfo::prettyProductName(); // says emscripten + version
#ifdef QGISDEBUG
    qDebug() << "debug build of qgis";
#endif

    qDebug() << "qgis pkg data path: " << QgsApplication::pkgDataPath();
    qDebug() << "srs path" << QgsApplication::srsDatabaseFilePath();
    qDebug() << "proj search paths:" << QgsProjUtils::searchPaths();

    // qgis providers
    QStringList providerList = QgsProviderRegistry::instance()->providerList();
    qDebug() << "providers" << providerList;

    // gdal drivers
    int driverCount = GDALGetDriverCount();
    QStringList gdalDrivers;
    // qDebug() << "gdal drivers" << driverCount;
    for (int i = 0; i < driverCount; ++i) {
      GDALDriverH dr = GDALGetDriver(i);
      QString driverName = GDALGetDescription(dr);
      gdalDrivers << driverName;
      // QString longName = GDALGetMetadataItem( dr, "DMD_LONGNAME", "" );
      // bool isRaster = QString( GDALGetMetadataItem( dr, GDAL_DCAP_RASTER,
      // nullptr ) ) == QLatin1String( "YES" ); bool isVector =  QString(
      // GDALGetMetadataItem( dr, GDAL_DCAP_VECTOR, nullptr ) ) ==
      // QLatin1String( "YES" ); qDebug() << driverName << isRaster << isVector
      // << longName;  // quite verbose with 100+ drivers!
    }
    qDebug() << "gdal drivers " << gdalDrivers;

    if (!QFileInfo::exists(QgsApplication::srsDatabaseFilePath())) {
      qDebug() << "srs db does not exist!" << QgsApplication::srsDatabaseFilePath();
      return 1;
    }

    if (!QFileInfo::exists("/proj/proj.db")) {
      qDebug() << "proj db does not exist!"
               << "/proj/proj.db";
      return 1;
    }

    if (QgsCoordinateReferenceSystem("EPSG:27700").toWkt().isEmpty()) {
      qDebug() << "something wrong with CRS database!";
      return 1;
    }
  }

  emscripten::val onReady = emscripten::val::module_property("qgisJsOnReady");
  if (!onReady.isUndefined()) {
    onReady();
  }

  return app->exec();
}
