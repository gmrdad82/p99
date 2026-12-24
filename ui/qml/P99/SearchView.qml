import QtQuick
import QtQuick.Controls.Basic
import P99

Item {
    id: page
    readonly property bool narrow: Nav.cls === "narrow"
    readonly property real inner: Math.min(width - (narrow ? 0 : Theme.gapWide * 2), 760)

    Field {
        id: field
        visible: page.narrow
        x: Theme.gapMedium
        y: Theme.gapMedium
        width: parent.width - Theme.gapMedium * 2
        glyph: "search"
        text: Backend.query
        placeholderText: "Search cards in every space"
        onTextEdited: Backend.search(text)
        Tag { name: "search:field" }
    }

    ListView {
        flickDeceleration: Theme.flickDeceleration
        maximumFlickVelocity: Theme.flickVelocity
        id: list
        anchors.fill: parent
        anchors.topMargin: page.narrow ? field.height + Theme.gapMedium * 2 : 0
        anchors.leftMargin: (page.width - page.inner) / 2
        anchors.rightMargin: (page.width - page.inner) / 2
        topMargin: page.narrow ? 0 : Theme.gapWide
        bottomMargin: Theme.gapWide
        clip: true
        reuseItems: true
        boundsBehavior: Flickable.StopAtBounds
        model: Backend.results
        header: Words {
            x: page.narrow ? Theme.gapLarge : 0
            width: list.width - x * 2
            height: Math.max(Theme.fit(36), implicitHeight + 12)
            wrapMode: Text.WordWrap
            text: Backend.query.trim().length ? Backend.results.count + (Backend.results.count === 1 ? " card matches “" : " cards match “") + Backend.query + "” in " + Backend.spaces.count + (Backend.spaces.count === 1 ? " space" : " spaces") : "Type to search titles, details and comments in every space"
            tone: "faint"
        }
        delegate: CardLine {
            required property var model
            width: list.width
            card: model
            highlight: Backend.query
        }
        ScrollBar.vertical: Bar {}
    }
}
