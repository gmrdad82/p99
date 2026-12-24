import QtQuick
import QtQuick.Controls.Basic
import P99

Item {
    id: page
    readonly property bool narrow: Nav.cls === "narrow"
    readonly property int side: narrow ? Theme.gapMedium : Theme.gapLarge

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

    CardGrid {
        id: list
        tag: "found"
        lanes: true
        match: Backend.query
        x: page.side
        y: page.narrow ? field.height + Theme.gapMedium * 2 : 0
        width: page.width - page.side * 2 + Theme.gap
        height: page.height - y
        topMargin: page.narrow ? 0 : Theme.gapMedium
        bottomMargin: Theme.gapWide
        clip: true
        cacheBuffer: 400
        model: Backend.results
        header: Words {
            width: list.width - Theme.gap
            height: Math.max(Theme.fit(36), implicitHeight + 12)
            wrapMode: Text.WordWrap
            text: Backend.query.trim().length ? Backend.results.count + (Backend.results.count === 1 ? " card matches “" : " cards match “") + Backend.query + "” in " + Backend.spaces.count + (Backend.spaces.count === 1 ? " space" : " spaces") : "Type to search titles, details and comments in every space"
            tone: "faint"
        }
        ScrollBar.vertical: Bar {}
    }
}
