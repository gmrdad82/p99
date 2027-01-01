import QtQuick
import P99

Rectangle {
    objectName: "hollow"
    implicitHeight: Theme.fit(10)
    radius: Math.min(Theme.pill(height), Theme.radiusSmall)
    color: Theme.tint(Theme.soft, Theme.dark ? 0.24 : 0.16)
}
