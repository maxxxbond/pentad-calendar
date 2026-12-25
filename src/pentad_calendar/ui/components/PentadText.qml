import QtQuick
import "../theme"

Text {
    id: label
    property string role: "body"
    // A line stacked with others in one small component: its box ends at the pixel size, so the
    // font's descent below the last line adds no gap. Text.lineHeight cannot shrink a line box.
    property bool solid: false
    // Window titles, track names, device names and file names end up in labels. Qt's default
    // (AutoText) would read "<img src=…>" in such a string as markup and fetch the address.
    textFormat: Text.PlainText
    color: Theme.tokens.text
    font.family: Theme.tokens.fontFamily
    font.pixelSize: role === "caption" ? Metrics.textCaption
        : role === "section" ? Metrics.textSection
        : role === "title" ? Metrics.textTitle
        : role === "display" ? Metrics.textDisplay : Metrics.textBody
    bottomPadding: solid ? Math.min(0, font.pixelSize - Math.ceil(metrics.height)) : 0
    wrapMode: Text.Wrap

    FontMetrics { id: metrics; font: label.font }
}
