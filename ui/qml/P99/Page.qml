import QtQuick
import QtQuick.Controls.Basic
import P99

Flickable {
    flickDeceleration: Theme.flickDeceleration
    maximumFlickVelocity: Theme.flickVelocity
    id: page
    default property alias content: inner.data
    property real maxWidth: 760
    contentHeight: inner.height + Theme.gapWide + (Nav.cls === "narrow" ? 24 : 0)
    clip: true
    boundsBehavior: Flickable.StopAtBounds
    ScrollBar.vertical: Bar {}

    Column {
        id: inner
        width: Math.min(page.width - (Nav.cls === "narrow" ? 0 : Theme.gapWide * 2), page.maxWidth)
        x: (page.width - width) / 2
        y: Nav.cls === "narrow" ? 0 : Theme.gapWide
        spacing: 0
    }
}
