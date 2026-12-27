import QtQuick
import P99

Floater {
    id: bar
    property string away: ""
    shown: Backend.desktop && Backend.updateStaged.length > 0 && Backend.updateStaged !== away
    width: Math.min(room, row.implicitWidth + 28)
    height: Theme.fit(46)
    color: Theme.work
    Tag { name: "update-bar" }
    MouseArea { anchors.fill: parent }

    Row {
        id: row
        x: 16
        anchors.verticalCenter: parent.verticalCenter
        spacing: Theme.gap
        Words {
            anchors.verticalCenter: parent.verticalCenter
            width: Math.min(Math.ceil(implicitWidth), bar.room - 28 - restart.width - close.width - row.spacing * 2)
            elide: Text.ElideRight
            size: Theme.small + 1
            tone: "ink"
            text: "P99 " + Backend.updateStaged + " is ready."
        }
        Btn {
            id: restart
            anchors.verticalCenter: parent.verticalCenter
            look: "primary"
            text: "Restart to update"
            onClicked: track(Backend.restartToUpdate())
            Tag { name: "update:restart" }
        }
        Btn {
            id: close
            anchors.verticalCenter: parent.verticalCenter
            look: "ghost"
            glyph: "close"
            Accessible.name: "Later"
            onClicked: bar.away = Backend.updateStaged
            Tag { name: "update:later" }
        }
    }
}
