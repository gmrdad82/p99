cmake_minimum_required(VERSION 3.24)

set(P99_APPLE_MIN 26.0 CACHE STRING "Oldest macOS, iOS and iPadOS the app runs on")
set(P99_ANDROID_API 37 CACHE STRING "The current stable Android API level: the app targets and compiles against it")
set(P99_ANDROID_MIN_SDK 35 CACHE STRING "The oldest Android API level the app runs on")
set(CMAKE_OSX_DEPLOYMENT_TARGET ${P99_APPLE_MIN} CACHE STRING "" FORCE)
if(CMAKE_TOOLCHAIN_FILE MATCHES "android" AND NOT DEFINED ANDROID_PLATFORM)
    set(ANDROID_PLATFORM android-${P99_ANDROID_MIN_SDK})
endif()

project(p99app LANGUAGES C CXX)

if(ANDROID)
    set(P99_LANE android)
elseif(IOS)
    set(P99_LANE ios)
elseif(APPLE)
    set(P99_LANE macos)
elseif(WIN32)
    set(P99_LANE windows)
else()
    set(P99_LANE linux)
endif()
set_property(DIRECTORY APPEND PROPERTY CMAKE_CONFIGURE_DEPENDS
    ${PROJECT_SOURCE_DIR}/package/versions ${PROJECT_SOURCE_DIR}/package/version)
execute_process(COMMAND bash ${PROJECT_SOURCE_DIR}/package/version ${P99_LANE}
    OUTPUT_VARIABLE P99_LANE_SAID OUTPUT_STRIP_TRAILING_WHITESPACE RESULT_VARIABLE P99_LANE_RESULT)
if(NOT P99_LANE_RESULT EQUAL 0)
    message(FATAL_ERROR "ui/package/version ${P99_LANE} failed")
endif()
separate_arguments(P99_LANE_SAID)
list(GET P99_LANE_SAID 0 P99_APP_VERSION)
set(P99_ANDROID_VERSION_CODE 1)
if(ANDROID)
    list(GET P99_LANE_SAID 1 P99_ANDROID_VERSION_CODE)
endif()

option(P99_FIXTURE_ONLY "Build the app on the fixture Backend alone, without p99-core and Rust" OFF)

set(CMAKE_CXX_STANDARD 17)
set(CMAKE_CXX_STANDARD_REQUIRED ON)

find_package(Qt6 6.8 REQUIRED COMPONENTS Core Gui Qml Quick QuickControls2 Network)
qt_standard_project_setup(REQUIRES 6.8)

if(NOT QT_FEATURE_zstd)
    list(APPEND CMAKE_AUTORCC_OPTIONS --no-zstd)
endif()

if(NOT P99_FIXTURE_ONLY)
    if(IOS)
        if(CMAKE_OSX_SYSROOT MATCHES "[Ss]imulator")
            set(Rust_CARGO_TARGET aarch64-apple-ios-sim)
        else()
            set(Rust_CARGO_TARGET aarch64-apple-ios)
        endif()
    endif()

    if(MINGW)
        set(Rust_CARGO_TARGET x86_64-pc-windows-gnu)
    endif()

    include(FetchContent)
    FetchContent_Declare(CxxQt GIT_REPOSITORY https://github.com/KDAB/cxx-qt-cmake.git GIT_TAG 0.10.0)
    FetchContent_MakeAvailable(CxxQt)

    set(P99_QMAKE "${QT6_INSTALL_PREFIX}/${QT6_INSTALL_BINS}/qmake" CACHE FILEPATH "qmake of the target Qt kit, read by cxx-qt-build")
    cxx_qt_import_crate(
        MANIFEST_PATH bridge/Cargo.toml
        CRATES p99_ui_bridge
        LOCKED
        QMAKE "${P99_QMAKE}"
        QT_MODULES Qt::Core Qt::Qml)

    if(IOS)
        corrosion_set_env_vars(p99_ui_bridge "IPHONEOS_DEPLOYMENT_TARGET=${P99_APPLE_MIN}")
    elseif(APPLE)
        corrosion_set_env_vars(p99_ui_bridge "MACOSX_DEPLOYMENT_TARGET=${P99_APPLE_MIN}")
    endif()

    if(MINGW)
        corrosion_set_env_vars(p99_ui_bridge
            "CC_x86_64_pc_windows_gnu=${CMAKE_C_COMPILER}"
            "CXX_x86_64_pc_windows_gnu=${CMAKE_CXX_COMPILER}"
            "AR_x86_64_pc_windows_gnu=${CMAKE_AR}")
        target_link_libraries(p99_ui_bridge INTERFACE bcrypt)
    endif()

    if(ANDROID)
        string(REPLACE "armv7-" "armv7a-" P99_NDK_TRIPLE "${Rust_CARGO_TARGET_CACHED}")
        set(P99_NDK_CC "${ANDROID_TOOLCHAIN_ROOT}/bin/${P99_NDK_TRIPLE}${ANDROID_PLATFORM_LEVEL}-clang")
        corrosion_set_env_vars(p99_ui_bridge
            "CC_${Rust_CARGO_TARGET_CACHED}=${P99_NDK_CC}"
            "CXX_${Rust_CARGO_TARGET_CACHED}=${P99_NDK_CC}++")
    endif()

    cxx_qt_import_qml_module(p99_core_qml URI "P99Core" SOURCE_CRATE p99_ui_bridge)
endif()

add_subdirectory(qml/P99 app)
