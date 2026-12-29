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
        onTextEdited: Backend.searchTyped(text)
        Tag { name: "search:field" }
    }

    Item {
        id: pit
        y: page.narrow ? field.height + Theme.gapMedium * 2 : 0
        width: page.width
        height: page.height - y
        clip: true

        CardGrid {
            id: list
            match: Backend.searched
            x: page.side
            width: page.width - page.side * 2 + Theme.gap
            height: pit.height
            topMargin: page.narrow ? 0 : Theme.gapMedium
            bottomMargin: Theme.gapWide
            model: Backend.results
            header: Component {
                Words {
                    width: list.width - Theme.gap
                    height: Math.max(Theme.fit(36), implicitHeight + 12)
                    wrapMode: Text.WordWrap
                    text: Backend.seeks ? !Backend.searched.length ? "" : Backend.results.count + (Backend.results.count === 1 ? " card matches “" : " cards match “") + Backend.searched + "” in " + Backend.spaces.count + (Backend.spaces.count === 1 ? " space" : " spaces") : Backend.query.trim().length ? "Type " + Backend.fewestSought + " characters or more to search" : "Type to search titles, details and comments in every space"
                    tone: "faint"
                }
            }
            ScrollBar.vertical: Bar {}
        }
    }
}
