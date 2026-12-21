import QtQuick

Loader {
    property bool shown: false
    property bool used: false
    active: used || shown
    onShownChanged: if (shown) used = true
}
