set(P99_FIREBASE_MESSAGING 25.0.1)
set(P99_PUSH_PACKAGE com.pitomd.p99)

if(NOT EXISTS "${P99_GOOGLE_SERVICES}")
    message(FATAL_ERROR "P99_GOOGLE_SERVICES names ${P99_GOOGLE_SERVICES}, which is not there")
endif()
file(READ "${P99_GOOGLE_SERVICES}" p99_services)

function(p99_service out)
    string(JSON value ERROR_VARIABLE trouble GET "${p99_services}" ${ARGN})
    if(trouble OR value STREQUAL "" OR NOT value MATCHES "^[A-Za-z0-9:._-]+$")
        message(FATAL_ERROR "${P99_GOOGLE_SERVICES} is not the google-services.json Firebase made for ${P99_PUSH_PACKAGE}: no usable ${ARGN}")
    endif()
    set(${out} "${value}" PARENT_SCOPE)
endfunction()

p99_service(p99_sender project_info project_number)
p99_service(p99_project project_info project_id)
string(JSON p99_clients ERROR_VARIABLE trouble LENGTH "${p99_services}" client)
if(trouble OR p99_clients EQUAL 0)
    message(FATAL_ERROR "${P99_GOOGLE_SERVICES} names no Android app")
endif()
math(EXPR p99_last "${p99_clients} - 1")
set(p99_found -1)
foreach(i RANGE ${p99_last})
    string(JSON p99_package ERROR_VARIABLE trouble GET "${p99_services}" client ${i} client_info android_client_info package_name)
    if(NOT trouble AND p99_package STREQUAL P99_PUSH_PACKAGE)
        set(p99_found ${i})
        break()
    endif()
endforeach()
if(p99_found EQUAL -1)
    message(FATAL_ERROR "${P99_GOOGLE_SERVICES} has no Android app ${P99_PUSH_PACKAGE}: add it in the Firebase console and download the file again")
endif()
p99_service(p99_app client ${p99_found} client_info mobilesdk_app_id)
p99_service(p99_api_key client ${p99_found} api_key 0 current_key)
set(p99_bucket_line "")
string(JSON p99_bucket ERROR_VARIABLE trouble GET "${p99_services}" project_info storage_bucket)
if(NOT trouble AND p99_bucket MATCHES "^[A-Za-z0-9:._-]+$")
    set(p99_bucket_line "    <string name=\"google_storage_bucket\" translatable=\"false\">${p99_bucket}</string>\n")
endif()

file(WRITE ${P99_ANDROID_DIR}/res/values/p99_firebase.xml
"<?xml version=\"1.0\" encoding=\"utf-8\"?>
<resources>
    <string name=\"google_app_id\" translatable=\"false\">${p99_app}</string>
    <string name=\"google_api_key\" translatable=\"false\">${p99_api_key}</string>
    <string name=\"gcm_defaultSenderId\" translatable=\"false\">${p99_sender}</string>
    <string name=\"project_id\" translatable=\"false\">${p99_project}</string>
${p99_bucket_line}</resources>
")

set(p99_gradle_template "${QT6_INSTALL_PREFIX}/src/android/templates/build.gradle")
if(NOT EXISTS "${p99_gradle_template}")
    message(FATAL_ERROR "no Qt Android build.gradle at ${p99_gradle_template}")
endif()
file(READ "${p99_gradle_template}" p99_gradle)
set(p99_anchor "    implementation fileTree(dir: 'libs', include: ['*.jar', '*.aar'])\n")
string(FIND "${p99_gradle}" "${p99_anchor}" p99_at)
if(p99_at EQUAL -1)
    message(FATAL_ERROR "Qt's build.gradle has changed: ${p99_gradle_template} no longer lists its libs line")
endif()
string(REPLACE "${p99_anchor}" "${p99_anchor}    implementation 'com.google.firebase:firebase-messaging:${P99_FIREBASE_MESSAGING}'\n" p99_gradle "${p99_gradle}")
file(WRITE ${P99_ANDROID_DIR}/build.gradle "${p99_gradle}")

set(P99_PUSH_PERMISSIONS "    <uses-permission android:name=\"android.permission.POST_NOTIFICATIONS\" />")
set(P99_PUSH_COMPONENTS "        <service
            android:name=\"com.pitomd.p99.P99Messaging\"
            android:exported=\"false\">
            <intent-filter>
                <action android:name=\"com.google.firebase.MESSAGING_EVENT\" />
            </intent-filter>
        </service>
        <receiver
            android:name=\"com.pitomd.p99.P99Read\"
            android:exported=\"false\">
            <intent-filter>
                <action android:name=\"android.app.action.NOTIFICATION_CHANNEL_BLOCK_STATE_CHANGED\" />
            </intent-filter>
        </receiver>
        <activity
            android:name=\"com.pitomd.p99.P99Open\"
            android:exported=\"false\"
            android:excludeFromRecents=\"true\"
            android:noHistory=\"true\"
            android:taskAffinity=\"\"
            android:theme=\"@android:style/Theme.NoDisplay\">
            <intent-filter>
                <action android:name=\"com.pitomd.p99.OPEN_CARD\" />
                <category android:name=\"android.intent.category.DEFAULT\" />
            </intent-filter>
        </activity>
        <meta-data
            android:name=\"firebase_messaging_auto_init_enabled\"
            android:value=\"false\" />
        <meta-data
            android:name=\"com.google.firebase.messaging.default_notification_channel_id\"
            android:value=\"waits\" />
        <meta-data
            android:name=\"com.google.firebase.messaging.default_notification_icon\"
            android:resource=\"@drawable/p99_notice\" />
        <meta-data
            android:name=\"com.google.firebase.messaging.default_notification_color\"
            android:resource=\"@color/p99_icon_ground\" />")
set(P99_PUSH_VARIANT firebase)
message(STATUS "Android push through Firebase project ${p99_project}")
