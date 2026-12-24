import QtQuick
import P99

Pill {
    id: pill
    objectName: "sample:pill"
    visible: Backend.demo
    text: "Sample data"
    tone: "soft"
    implicitHeight: Theme.fit(26)
    Accessible.role: Accessible.Button
    Accessible.name: "Sample data: nothing is saved"
    Accessible.onPressAction: Nav.demoSheet = true
    TapHandler { onTapped: Nav.demoSheet = true }
    HoverHandler { cursorShape: Qt.PointingHandCursor }
    Tag { name: "sample:pill" }
}
