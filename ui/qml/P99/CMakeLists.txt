file(GLOB P99_QML RELATIVE ${CMAKE_CURRENT_SOURCE_DIR} CONFIGURE_DEPENDS *.qml)
file(GLOB_RECURSE P99_FILES RELATIVE ${CMAKE_CURRENT_SOURCE_DIR} CONFIGURE_DEPENDS
    *.js fonts/* marks/*)

set(P99_DEMO_DIR ${PROJECT_SOURCE_DIR}/../core/demo)
file(GLOB_RECURSE P99_DEMO RELATIVE ${P99_DEMO_DIR} CONFIGURE_DEPENDS ${P99_DEMO_DIR}/*)
foreach(file ${P99_DEMO})
    set_source_files_properties(${P99_DEMO_DIR}/${file} PROPERTIES QT_RESOURCE_ALIAS demo/${file})
    list(APPEND P99_FILES ${P99_DEMO_DIR}/${file})
endforeach()
set_source_files_properties(${PROJECT_SOURCE_DIR}/../core/keys.json PROPERTIES QT_RESOURCE_ALIAS keys.json)
list(APPEND P99_FILES ${PROJECT_SOURCE_DIR}/../core/keys.json)

if(ANDROID OR IOS)
    set(P99_PICKER ${PROJECT_SOURCE_DIR}/mobile/FilePicker.qml)
else()
    set(P99_PICKER ${PROJECT_SOURCE_DIR}/desktop/FilePicker.qml)
endif()
set_source_files_properties(${P99_PICKER} PROPERTIES QT_RESOURCE_ALIAS FilePicker.qml)

foreach(single Theme Backend Nav Carry Drafts CardShape Stage Voices)
    set_source_files_properties(${single}.qml PROPERTIES QT_QML_SINGLETON_TYPE TRUE)
endforeach()

qt_add_executable(p99app
    ${PROJECT_SOURCE_DIR}/app/main.cpp
    ${PROJECT_SOURCE_DIR}/app/instance.h
    ${PROJECT_SOURCE_DIR}/app/files.h
    ${PROJECT_SOURCE_DIR}/app/files.cpp
    ${PROJECT_SOURCE_DIR}/app/guard.h
    ${PROJECT_SOURCE_DIR}/app/guard.cpp
    ${PROJECT_SOURCE_DIR}/app/device.h
    ${PROJECT_SOURCE_DIR}/app/device.cpp
    ${PROJECT_SOURCE_DIR}/app/voice.h
    ${PROJECT_SOURCE_DIR}/app/voice.cpp
    ${PROJECT_SOURCE_DIR}/app/limiter.h
    ${PROJECT_SOURCE_DIR}/app/limiter.cpp
    ${PROJECT_SOURCE_DIR}/app/instance.cpp)

set_target_properties(p99app PROPERTIES
    OUTPUT_NAME p99-app
    RUNTIME_OUTPUT_DIRECTORY ${PROJECT_BINARY_DIR}
    MACOSX_BUNDLE TRUE
    MACOSX_BUNDLE_GUI_IDENTIFIER com.pitomd.p99
    MACOSX_BUNDLE_BUNDLE_NAME P99
    MACOSX_BUNDLE_BUNDLE_VERSION ${P99_APP_VERSION}
    MACOSX_BUNDLE_SHORT_VERSION_STRING ${P99_APP_VERSION}
    WIN32_EXECUTABLE TRUE
    QT_ANDROID_PACKAGE_NAME com.pitomd.p99
    QT_ANDROID_APP_NAME P99
    QT_ANDROID_MIN_SDK_VERSION ${P99_ANDROID_MIN_SDK}
    QT_ANDROID_TARGET_SDK_VERSION ${P99_ANDROID_API}
    QT_ANDROID_SDK_BUILD_TOOLS_REVISION ${P99_ANDROID_API}.0.0
    QT_ANDROID_VERSION_NAME ${P99_APP_VERSION}
    QT_ANDROID_VERSION_CODE ${P99_ANDROID_VERSION_CODE})

set(P99_ICON ${PROJECT_SOURCE_DIR}/../assets/marks/icons/p99-1024.png)

if(IOS)
    set(P99_APS_ENVIRONMENT development CACHE STRING "aps-environment of the iOS build: development or production")
    configure_file(${PROJECT_SOURCE_DIR}/app/p99-ios.entitlements.in ${CMAKE_CURRENT_BINARY_DIR}/p99-ios.entitlements @ONLY)
    target_sources(p99app PRIVATE ${PROJECT_SOURCE_DIR}/app/push.h ${PROJECT_SOURCE_DIR}/app/push_ios.mm)
    if(P99_APS_ENVIRONMENT STREQUAL "production")
        target_compile_definitions(p99app PRIVATE P99_APS_ENVIRONMENT="production")
    else()
        target_compile_definitions(p99app PRIVATE P99_APS_ENVIRONMENT="sandbox")
    endif()
    set_target_properties(p99app PROPERTIES
        XCODE_ATTRIBUTE_CODE_SIGN_ENTITLEMENTS ${CMAKE_CURRENT_BINARY_DIR}/p99-ios.entitlements)
    target_link_libraries(p99app PRIVATE "-framework UserNotifications" "-framework UIKit" "-framework Intents" "-framework AVKit")
    target_sources(p99app PRIVATE ${PROJECT_SOURCE_DIR}/app/video.h ${PROJECT_SOURCE_DIR}/app/video_ios.mm)
    set_source_files_properties(${PROJECT_SOURCE_DIR}/app/video_ios.mm PROPERTIES COMPILE_OPTIONS -fobjc-arc)
endif()

if(ANDROID)
    set(P99_ANDROID_DIR ${CMAKE_CURRENT_BINARY_DIR}/android-package)
    if(NOT DEFINED P99_GOOGLE_SERVICES)
        set(P99_GOOGLE_SERVICES "$ENV{P99_GOOGLE_SERVICES}")
    endif()
    file(REMOVE_RECURSE ${P99_ANDROID_DIR})
    set(P99_PUSH_PERMISSIONS "")
    set(P99_PUSH_COMPONENTS "")
    set(P99_PUSH_VARIANT none)
    if(P99_GOOGLE_SERVICES)
        include(${PROJECT_SOURCE_DIR}/android-push/firebase.cmake)
    endif()
    file(GLOB_RECURSE P99_ANDROID_FILES RELATIVE ${PROJECT_SOURCE_DIR}/android CONFIGURE_DEPENDS ${PROJECT_SOURCE_DIR}/android/*)
    foreach(file ${P99_ANDROID_FILES})
        if(file STREQUAL "AndroidManifest.xml")
            configure_file(${PROJECT_SOURCE_DIR}/android/${file} ${P99_ANDROID_DIR}/${file} @ONLY)
        else()
            configure_file(${PROJECT_SOURCE_DIR}/android/${file} ${P99_ANDROID_DIR}/${file} COPYONLY)
        endif()
    endforeach()
    set(P99_PUSH_DIR ${PROJECT_SOURCE_DIR}/android-push/${P99_PUSH_VARIANT})
    file(GLOB_RECURSE P99_PUSH_FILES RELATIVE ${P99_PUSH_DIR} CONFIGURE_DEPENDS ${P99_PUSH_DIR}/*)
    foreach(file ${P99_PUSH_FILES})
        configure_file(${P99_PUSH_DIR}/${file} ${P99_ANDROID_DIR}/${file} COPYONLY)
    endforeach()
    target_sources(p99app PRIVATE ${PROJECT_SOURCE_DIR}/app/push.h ${PROJECT_SOURCE_DIR}/app/push_android.cpp ${PROJECT_SOURCE_DIR}/app/device_android.cpp)
    configure_file(${P99_ICON} ${P99_ANDROID_DIR}/res/drawable-nodpi/p99_icon.png COPYONLY)
    configure_file(${PROJECT_SOURCE_DIR}/../assets/marks/icons/claude-code-64.png ${P99_ANDROID_DIR}/res/drawable-nodpi/p99_agent_claude.png COPYONLY)
    configure_file(${PROJECT_SOURCE_DIR}/../assets/marks/icons/openai-64.png ${P99_ANDROID_DIR}/res/drawable-nodpi/p99_agent_openai.png COPYONLY)
    set_target_properties(p99app PROPERTIES
        QT_ANDROID_PACKAGE_SOURCE_DIR ${P99_ANDROID_DIR}
        QT_ANDROID_APP_ICON "@mipmap/ic_launcher")
endif()

if(IOS)
    set(P99_IOS_BUILD 1 CACHE STRING "CFBundleVersion of the iOS build: ui/package/ios/store sets it above every upload")
    set(P99_PRIVACY ${PROJECT_SOURCE_DIR}/app/PrivacyInfo.xcprivacy)
    target_sources(p99app PRIVATE ${P99_PRIVACY})
    set_source_files_properties(${P99_PRIVACY} PROPERTIES MACOSX_PACKAGE_LOCATION Resources)
    set(P99_ASSETS ${CMAKE_CURRENT_BINARY_DIR}/Assets.xcassets)
    configure_file(${P99_ICON} ${P99_ASSETS}/AppIcon.appiconset/p99-1024.png COPYONLY)
    file(WRITE ${P99_ASSETS}/Contents.json "{\"info\":{\"author\":\"xcode\",\"version\":1}}\n")
    file(WRITE ${P99_ASSETS}/AppIcon.appiconset/Contents.json
        "{\"images\":[{\"filename\":\"p99-1024.png\",\"idiom\":\"universal\",\"platform\":\"ios\",\"size\":\"1024x1024\"}],\"info\":{\"author\":\"xcode\",\"version\":1}}\n")
    target_sources(p99app PRIVATE ${P99_ASSETS})
    set_source_files_properties(${P99_ASSETS} PROPERTIES MACOSX_PACKAGE_LOCATION Resources)
    set_target_properties(p99app PROPERTIES
        XCODE_ATTRIBUTE_ASSETCATALOG_COMPILER_APPICON_NAME AppIcon
        XCODE_ATTRIBUTE_GENERATE_INFOPLIST_FILE YES
        XCODE_ATTRIBUTE_INFOPLIST_KEY_CFBundleDisplayName P99)
    add_custom_command(TARGET p99app POST_BUILD
        COMMAND plutil -replace CADisableMinimumFrameDurationOnPhone -bool YES "$<TARGET_BUNDLE_CONTENT_DIR:p99app>/Info.plist"
        COMMAND plutil -replace CFBundleShortVersionString -string ${P99_APP_VERSION} "$<TARGET_BUNDLE_CONTENT_DIR:p99app>/Info.plist"
        COMMAND plutil -replace CFBundleVersion -string ${P99_IOS_BUILD} "$<TARGET_BUNDLE_CONTENT_DIR:p99app>/Info.plist"
        COMMAND plutil -replace ITSAppUsesNonExemptEncryption -bool NO "$<TARGET_BUNDLE_CONTENT_DIR:p99app>/Info.plist"
        COMMAND plutil -replace NSPhotoLibraryUsageDescription -string "P99 opens the pictures you choose, to attach them to a card or to use one as your profile picture." "$<TARGET_BUNDLE_CONTENT_DIR:p99app>/Info.plist"
        COMMAND plutil -replace NSMicrophoneUsageDescription -string "P99 records a voice note when you press the microphone in a comment." "$<TARGET_BUNDLE_CONTENT_DIR:p99app>/Info.plist"
        COMMAND plutil -replace UIBackgroundModes -json "[\"remote-notification\"]" "$<TARGET_BUNDLE_CONTENT_DIR:p99app>/Info.plist"
        COMMAND plutil -replace NSUserActivityTypes -json "[\"INSendMessageIntent\"]" "$<TARGET_BUNDLE_CONTENT_DIR:p99app>/Info.plist"
        COMMAND plutil -replace CFBundleURLTypes -json "[{}]" "$<TARGET_BUNDLE_CONTENT_DIR:p99app>/Info.plist"
        COMMAND plutil -replace CFBundleURLTypes.0.CFBundleURLSchemes -json "[\"p99\"]" "$<TARGET_BUNDLE_CONTENT_DIR:p99app>/Info.plist"
        VERBATIM)
    include(${PROJECT_SOURCE_DIR}/ios-notifications/notifications.cmake)
endif()

if(IOS)
    target_sources(p99app PRIVATE ${PROJECT_SOURCE_DIR}/app/guard_ios.mm)
    target_sources(p99app PRIVATE ${PROJECT_SOURCE_DIR}/app/pace.h ${PROJECT_SOURCE_DIR}/app/pace_ios.mm)
    target_link_libraries(p99app PRIVATE "-framework QuartzCore")
endif()

if(UNIX AND NOT APPLE AND NOT ANDROID)
    find_package(Qt6 REQUIRED COMPONENTS DBus)
    target_sources(p99app PRIVATE ${PROJECT_SOURCE_DIR}/app/device_linux.h ${PROJECT_SOURCE_DIR}/app/device_linux.cpp)
    target_link_libraries(p99app PRIVATE Qt6::DBus)
    target_compile_definitions(p99app PRIVATE P99_PORTAL)
elseif(IOS)
    target_sources(p99app PRIVATE ${PROJECT_SOURCE_DIR}/app/device_ios.mm)
    set_source_files_properties(${PROJECT_SOURCE_DIR}/app/device_ios.mm PROPERTIES COMPILE_OPTIONS -fobjc-arc)
elseif(APPLE)
    target_sources(p99app PRIVATE ${PROJECT_SOURCE_DIR}/app/device_mac.mm)
    set_source_files_properties(${PROJECT_SOURCE_DIR}/app/device_mac.mm PROPERTIES COMPILE_OPTIONS -fobjc-arc)
    target_link_libraries(p99app PRIVATE "-framework AppKit")
elseif(WIN32)
    target_sources(p99app PRIVATE ${PROJECT_SOURCE_DIR}/app/device_win.cpp)
    set(P99_WINDOWS_ICON "" CACHE FILEPATH "The .ico the app's file and window carry: ui/package/windows/package makes it")
    if(P99_WINDOWS_ICON)
        enable_language(RC)
        string(REPLACE "." "," P99_WINDOWS_VERSION "${P99_APP_VERSION}.0")
        configure_file(${PROJECT_SOURCE_DIR}/app/p99.rc.in ${CMAKE_CURRENT_BINARY_DIR}/p99.rc @ONLY)
        target_sources(p99app PRIVATE ${CMAKE_CURRENT_BINARY_DIR}/p99.rc)
    endif()
endif()

if(ANDROID)
    target_sources(p99app PRIVATE ${PROJECT_SOURCE_DIR}/app/voice_android.cpp ${PROJECT_SOURCE_DIR}/app/video.h ${PROJECT_SOURCE_DIR}/app/video_android.cpp)
    target_compile_definitions(p99app PRIVATE P99_VOICE)
elseif(APPLE)
    target_sources(p99app PRIVATE ${PROJECT_SOURCE_DIR}/app/voice_apple.mm)
    set_source_files_properties(${PROJECT_SOURCE_DIR}/app/voice_apple.mm PROPERTIES COMPILE_OPTIONS -fobjc-arc)
    target_compile_definitions(p99app PRIVATE P99_VOICE)
    target_link_libraries(p99app PRIVATE "-framework AVFoundation" "-framework CoreMedia")
else()
    find_package(Qt6 QUIET OPTIONAL_COMPONENTS Multimedia)
    if(TARGET Qt6::Multimedia)
        target_sources(p99app PRIVATE ${PROJECT_SOURCE_DIR}/app/voice_qt.cpp)
        target_compile_definitions(p99app PRIVATE P99_VOICE)
        target_link_libraries(p99app PRIVATE Qt6::Multimedia)
    else()
        message(WARNING "This Qt has no Multimedia module: the app is built without voice notes")
    endif()
endif()

qt_add_qml_module(p99app
    URI P99
    VERSION 1.0
    QML_FILES ${P99_QML} ${P99_PICKER}
    RESOURCES ${P99_FILES})

set_source_files_properties(${PROJECT_SOURCE_DIR}/app/qtquickcontrols2.conf PROPERTIES QT_RESOURCE_ALIAS qtquickcontrols2.conf)
qt_add_resources(p99app p99style PREFIX "/" FILES ${PROJECT_SOURCE_DIR}/app/qtquickcontrols2.conf)
qt_add_resources(p99app p99licences PREFIX "/qt" BASE ${PROJECT_SOURCE_DIR} FILES ${PROJECT_SOURCE_DIR}/NOTICE.md ${PROJECT_SOURCE_DIR}/package/licenses/LGPL-3.0-only.txt ${PROJECT_SOURCE_DIR}/package/licenses/GPL-3.0-only.txt)

if(ANDROID)
    qt_add_android_permission(p99app NAME android.permission.INTERNET)
    qt_add_android_permission(p99app NAME android.permission.RECORD_AUDIO)
    find_package(Qt6 6.8 REQUIRED COMPONENTS GuiPrivate)
    target_link_libraries(p99app PRIVATE Qt6::GuiPrivate)
endif()

target_link_libraries(p99app PRIVATE Qt6::Core Qt6::Gui Qt6::Qml Qt6::Quick Qt6::QuickControls2 Qt6::Network)
target_compile_definitions(p99app PRIVATE P99_VERSION="${P99_APP_VERSION}")

if(NOT P99_FIXTURE_ONLY)
    target_link_libraries(p99app PRIVATE p99_core_qml)
    target_compile_definitions(p99app PRIVATE P99_WITH_CORE)
    if(APPLE)
        target_link_libraries(p99app PRIVATE "-framework Security")
        if(NOT IOS)
            target_link_libraries(p99app PRIVATE "-framework UserNotifications")
        endif()
    endif()
endif()

install(TARGETS p99app BUNDLE DESTINATION . RUNTIME DESTINATION bin)
