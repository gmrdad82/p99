set(P99_NOTICE_ID com.pitomd.p99.notifications)
configure_file(${PROJECT_SOURCE_DIR}/ios-notifications/Info.plist.in ${CMAKE_CURRENT_BINARY_DIR}/p99-notifications-Info.plist @ONLY)
set(P99_MARKS ${PROJECT_SOURCE_DIR}/../assets/marks/icons)
set(P99_AGENT_MARKS ${P99_MARKS}/claude-code-64.png ${P99_MARKS}/openai-64.png)
add_executable(p99notifications MACOSX_BUNDLE ${PROJECT_SOURCE_DIR}/ios-notifications/NotificationService.m ${P99_AGENT_MARKS})
set_source_files_properties(${P99_AGENT_MARKS} PROPERTIES MACOSX_PACKAGE_LOCATION Resources)
set_target_properties(p99notifications PROPERTIES
    OUTPUT_NAME p99-notifications
    BUNDLE_EXTENSION appex
    XCODE_PRODUCT_TYPE com.apple.product-type.app-extension
    MACOSX_BUNDLE_INFO_PLIST ${CMAKE_CURRENT_BINARY_DIR}/p99-notifications-Info.plist
    XCODE_ATTRIBUTE_PRODUCT_BUNDLE_IDENTIFIER ${P99_NOTICE_ID}
    XCODE_ATTRIBUTE_IPHONEOS_DEPLOYMENT_TARGET ${P99_APPLE_MIN}
    XCODE_ATTRIBUTE_TARGETED_DEVICE_FAMILY "1,2"
    XCODE_ATTRIBUTE_APPLICATION_EXTENSION_API_ONLY YES
    XCODE_ATTRIBUTE_CLANG_ENABLE_OBJC_ARC YES
    XCODE_ATTRIBUTE_SKIP_INSTALL YES)
target_compile_options(p99notifications PRIVATE -fobjc-arc -fapplication-extension)
target_link_options(p99notifications PRIVATE -fapplication-extension -e _NSExtensionMain)
target_link_libraries(p99notifications PRIVATE "-framework Foundation" "-framework CoreGraphics" "-framework UIKit" "-framework UserNotifications" "-framework Intents")
add_dependencies(p99app p99notifications)
set_target_properties(p99app PROPERTIES
    XCODE_EMBED_APP_EXTENSIONS p99notifications
    XCODE_EMBED_APP_EXTENSIONS_REMOVE_HEADERS_ON_COPY YES)
