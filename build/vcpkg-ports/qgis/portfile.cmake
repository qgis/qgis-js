vcpkg_from_github(
    OUT_SOURCE_PATH SOURCE_PATH
    REPO qgis/QGIS
    REF 07cadf6f102c52615dc1e9d66c024da370365889
    SHA512 48f5a61d755c5497f9c2db1b2349d654d3a981b66b81aa898b494310afafbad2cc693abeaa82465862b2786fa1118164dbb02816ef12770a100c3612a3f2d624
    HEAD_REF master
    PATCHES
        0001-wasm-blocking-network-request.patch
        0002-wasm-no-user-agent.patch
        0003-wasm-wfs-network-request.patch
        0004-wfs-missing-qthread-include.patch
        0005-wasm-wfs-no-keep-alive-thread.patch
        0006-raster-preview-keeps-finished-parts.patch
)

file(REMOVE ${SOURCE_PATH}/cmake/FindQtKeychain.cmake)
file(REMOVE ${SOURCE_PATH}/cmake/FindGDAL.cmake)
file(REMOVE ${SOURCE_PATH}/cmake/FindGEOS.cmake)
file(REMOVE ${SOURCE_PATH}/cmake/FindEXIV2.cmake)
file(REMOVE ${SOURCE_PATH}/cmake/FindExpat.cmake)
file(REMOVE ${SOURCE_PATH}/cmake/FindIconv.cmake)

vcpkg_find_acquire_program(FLEX)
vcpkg_find_acquire_program(BISON)
vcpkg_find_acquire_program(PYTHON3)
get_filename_component(PYTHON3_PATH ${PYTHON3} DIRECTORY)
vcpkg_add_to_path(${PYTHON3_PATH})
vcpkg_add_to_path(${PYTHON3_PATH}/Scripts)
set(PYTHON_EXECUTABLE ${PYTHON3})

# Core options (matching build.sh / wasm.yml)
list(APPEND QGIS_OPTIONS -DFORCE_STATIC_LIBS:BOOL=ON)
list(APPEND QGIS_OPTIONS -DENABLE_TESTS:BOOL=OFF)
list(APPEND QGIS_OPTIONS -DNATIVE_CRSSYNC_BIN=/bin/true)

# Disabled features (matching build.sh / wasm.yml)
list(APPEND QGIS_OPTIONS -DWITH_GUI:BOOL=OFF)
list(APPEND QGIS_OPTIONS -DWITH_DESKTOP:BOOL=OFF)
list(APPEND QGIS_OPTIONS -DWITH_BINDINGS:BOOL=OFF)
list(APPEND QGIS_OPTIONS -DWITH_3D:BOOL=OFF)
list(APPEND QGIS_OPTIONS -DWITH_EXIV2:BOOL=OFF)
list(APPEND QGIS_OPTIONS -DWITH_PDAL:BOOL=OFF)
list(APPEND QGIS_OPTIONS -DWITH_DRACO:BOOL=OFF)
list(APPEND QGIS_OPTIONS -DWITH_QTSERIALPORT:BOOL=OFF)
list(APPEND QGIS_OPTIONS -DWITH_QTPOSITIONING:BOOL=OFF)
list(APPEND QGIS_OPTIONS -DWITH_QTWEBENGINE:BOOL=OFF)
list(APPEND QGIS_OPTIONS -DWITH_AUTH:BOOL=OFF)
list(APPEND QGIS_OPTIONS -DWITH_ANALYSIS:BOOL=OFF)
list(APPEND QGIS_OPTIONS -DWITH_QGIS_PROCESS:BOOL=OFF)

# SpatiaLite: spatialite, wfs (WFS/OAPIF) and virtual layer providers
list(APPEND QGIS_OPTIONS -DWITH_SPATIALITE:BOOL=ON)

# Additional disabled features for WASM/qgis-js
list(APPEND QGIS_OPTIONS -DWITH_POSTGRESQL:BOOL=OFF)
list(APPEND QGIS_OPTIONS -DWITH_GRASS7:BOOL=OFF)
list(APPEND QGIS_OPTIONS -DWITH_CUSTOM_WIDGETS:BOOL=OFF)
list(APPEND QGIS_OPTIONS -DWITH_SERVER:BOOL=OFF)
# Note: WITH_EPT and WITH_COPC are NOT disabled - they use WITH_INTERNAL_LAZPERF
list(APPEND QGIS_OPTIONS -DWITH_APIDOC:BOOL=OFF)
list(APPEND QGIS_OPTIONS -DWITH_QUICK:BOOL=OFF)
list(APPEND QGIS_OPTIONS -DWITH_WAYLAND:BOOL=OFF)

list(APPEND QGIS_OPTIONS -DWITH_INTERNAL_POLY2TRI=ON)
list(APPEND QGIS_OPTIONS -DWITH_INTERNAL_SPATIALINDEX=OFF)
list(APPEND QGIS_OPTIONS -DWITH_INTERNAL_LAZPERF=ON)

# Point CMake to the installed Qt6, not the buildtrees
list(APPEND QGIS_OPTIONS -DQt6_DIR=${CURRENT_INSTALLED_DIR}/share/Qt6)
list(APPEND QGIS_OPTIONS -DCMAKE_PREFIX_PATH=${CURRENT_INSTALLED_DIR})

list(APPEND QGIS_OPTIONS -DQt6LinguistTools_DIR=${CURRENT_HOST_INSTALLED_DIR}/share/Qt6LinguistTools)

list(APPEND QGIS_OPTIONS -DQT_LRELEASE_EXECUTABLE=${CURRENT_HOST_INSTALLED_DIR}/tools/Qt6/bin/lrelease)

# QGIS likes to install auth and providers to different locations on each platform
# let's keep things clean and tidy and put them at a predictable location
list(APPEND QGIS_OPTIONS -DQGIS_PLUGIN_SUBDIR=lib)

# By default QGIS installs includes into "include" on Windows and into "include/qgis" everywhere else
# let's keep things clean and tidy and put them at a predictable location
list(APPEND QGIS_OPTIONS -DQGIS_INCLUDE_SUBDIR=include/qgis)

list(APPEND QGIS_OPTIONS -DWITH_INTERNAL_POLY2TRI=ON)

vcpkg_configure_cmake(
    SOURCE_PATH ${SOURCE_PATH}
    #PREFER_NINJA
    OPTIONS ${QGIS_OPTIONS}
    OPTIONS_DEBUG ${QGIS_OPTIONS_DEBUG}
    OPTIONS_RELEASE ${QGIS_OPTIONS_RELEASE}
)

vcpkg_install_cmake()


file(GLOB QGIS_CMAKE_PATH ${CURRENT_PACKAGES_DIR}/*.cmake)
if(QGIS_CMAKE_PATH)
    file(COPY ${QGIS_CMAKE_PATH} DESTINATION ${CURRENT_PACKAGES_DIR}/share/cmake/${PORT})
    file(REMOVE_RECURSE ${QGIS_CMAKE_PATH})
endif()

file(GLOB QGIS_CMAKE_PATH_DEBUG ${CURRENT_PACKAGES_DIR}/debug/*.cmake)
if( QGIS_CMAKE_PATH_DEBUG )
    file(REMOVE_RECURSE ${QGIS_CMAKE_PATH_DEBUG})
endif()

file(REMOVE_RECURSE
    ${CURRENT_PACKAGES_DIR}/debug/include
)
file(REMOVE_RECURSE # Added for debug porpose
    ${CURRENT_PACKAGES_DIR}/debug/share
)

# Handle copyright
file(INSTALL ${SOURCE_PATH}/COPYING DESTINATION ${CURRENT_PACKAGES_DIR}/share/${PORT} RENAME copyright)
