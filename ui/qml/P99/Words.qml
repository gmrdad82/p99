import QtQuick
import P99

Text {
    property string tone: "ink"
    property bool strong: false
    property bool caps: false
    property bool numbers: false
    property int size: Theme.body

    color: Theme.tone(tone)
    font.family: Theme.sans
    font.pixelSize: size
    font.weight: strong ? Font.DemiBold : Font.Normal
    font.capitalization: caps ? Font.AllUppercase : Font.MixedCase
    font.letterSpacing: caps ? 0.6 : 0
    font.features: numbers ? ({ "tnum": 1 }) : ({})
    elide: Text.ElideRight
    maximumLineCount: wrapMode === Text.NoWrap ? 1 : 1000
    verticalAlignment: Text.AlignVCenter
    textFormat: Text.PlainText
}
