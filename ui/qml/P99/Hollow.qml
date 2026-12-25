import QtQuick
import P99

Rectangle {
    objectName: "hollow"
    implicitHeight: Theme.fit(10)
    radius: Math.min(height / 2, 6)
    color: Theme.tint(Theme.soft, Theme.dark ? 0.24 : 0.16)
}
