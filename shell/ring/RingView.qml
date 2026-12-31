pragma ComponentBehavior: Bound
import QtQuick
import qs.theme
import "../logic/ring.mjs" as Ring
import "../logic/interaction-v1.mjs" as Geometry

// The Ring, drawn around `centre`: up to eight pieces set apart, the open group's second ring
// outside its piece, and the name of the choice beside it. It only draws; the window that holds
// it turns the pointer into `choice` (Geometry.pick) and runs it.
Item {
    id: root
    // The eight places (a piece or null), from logic/ring.mjs slotsOf.
    property var slots: []
    // Whether the compositor can press keys in a window; `keys` pieces are faint where it cannot.
    property bool sendsKeys: false
    // { slot, sub, group } as Geometry.pick returns it.
    property var choice: ({ slot: -1, sub: -1, group: -1 })
    property point centre: Qt.point(width / 2, height / 2)
    property rect viewport: Qt.rect(0, 0, width, height)
    property real geometryScale: Geometry.geometryScaleFor(viewport.width, viewport.height)
    // False while the ring is closed: pieces shrink towards the centre and fade.
    property bool shown: true
    // The choice that just ran, as { slot, sub }; its piece flashes.
    property var fired: null
    // Icon and name of an app piece, from its desktop entry: function(id) -> { name, icon }.
    property var appInfo: null
    readonly property var geometry: Geometry.GEOMETRY
    readonly property int openGroup: root.choice.group >= 0 && root.slots[root.choice.group] && root.slots[root.choice.group].kind === 'group'
        ? root.choice.group : -1
    readonly property var groupItems: openGroup >= 0 ? root.slots[openGroup].items : []
    // The piece whose name shows: the group's piece under the pointer, else the place.
    readonly property var named: root.choice.slot < 0 ? null
        : root.choice.sub >= 0 && root.choice.sub < groupItems.length ? groupItems[root.choice.sub] : root.slots[root.choice.slot] || null
    readonly property real namedAngle: root.choice.sub >= 0 ? Geometry.subAngle(root.choice.slot, root.choice.sub, groupItems.length)
        : Geometry.slotAngle(Math.max(0, root.choice.slot))
    readonly property var labelPlace: Geometry.labelPlace(namedAngle, (openGroup >= 0 ? geometry.subOuter : geometry.outer) * root.geometryScale)

    function look(item) {
        const info = Ring.describe(item, root.sendsKeys);
        if (item && item.kind === 'app' && root.appInfo) {
            const app = root.appInfo(item.id);
            if (app)
                return {
                    label: app.name || info.label,
                    icon: '',
                    image: app.icon || '',
                    ready: true
                };
        }
        return info;
    }
    component Glyph: Item {
        id: glyph
        property var item: null
        property bool strong: false
        property real angle: 0
        property real radius: 0
        property real lift: 0
        readonly property var info: root.look(item)
        x: root.centre.x + (radius + lift) * Math.cos(angle) - width / 2
        y: root.centre.y + (radius + lift) * Math.sin(angle) - height / 2
        width: 22
        height: 22
        RingIcon {
            anchors.centerIn: parent
            visible: glyph.info.icon !== ''
            pixelSize: Metrics.statusIcon + 2
            source: glyph.info.icon !== '' ? Qt.resolvedUrl('../icons/' + glyph.info.icon) : ''
            color: !glyph.info.ready ? Theme.tokens.textFaint : glyph.strong ? Theme.tokens.text : Theme.tokens.textStrong
        }
        Image {
            anchors.centerIn: parent
            visible: glyph.info.icon === '' && !!glyph.info.image
            width: 26
            height: 26
            sourceSize.width: 52
            sourceSize.height: 52
            source: glyph.info.icon === '' && glyph.info.image ? glyph.info.image : ''
            fillMode: Image.PreserveAspectFit
            asynchronous: true
        }
    }

    // Scale geometry, icons and rim together; the screen-fitted label remains
    // in the parent at its normal readable text size.
    Item {
        id: geometryLayer
        anchors.fill: parent
        transform: Scale {
            origin.x: root.centre.x
            origin.y: root.centre.y
            xScale: root.geometryScale
            yScale: root.geometryScale
        }

        // The first ring.
        Repeater {
            model: Geometry.SLOTS
            delegate: Item {
                id: place
                required property int index
                readonly property var item: root.slots[index] || null
                readonly property bool chosen: root.choice.slot === index
                readonly property real angle: Geometry.slotAngle(index)
                readonly property real lift: chosen && item ? root.geometry.lift : 0
                readonly property bool fired: !!root.fired && root.fired.slot === index && root.fired.sub < 0
                visible: !!item
                x: root.centre.x
                y: root.centre.y
                opacity: root.shown ? 1 : 0
                scale: root.shown ? 1 : 0.8
                Behavior on opacity {
                    enabled: !Motion.reducedMotion
                    SequentialAnimation {
                        PauseAnimation {
                            duration: root.shown ? place.index * 12 : 0
                        }
                        NumberAnimation {
                            duration: Motion.short
                            easing.type: Motion.easeStandard
                        }
                    }
                }
                Behavior on scale {
                    enabled: !Motion.reducedMotion
                    SequentialAnimation {
                        PauseAnimation {
                            duration: root.shown ? place.index * 12 : 0
                        }
                        NumberAnimation {
                            duration: Motion.medium
                            easing.type: Easing.OutBack
                        }
                    }
                }
                RingPiece {
                    x: place.lift * Math.cos(place.angle)
                    y: place.lift * Math.sin(place.angle)
                    Behavior on x {
                        enabled: !Motion.reducedMotion
                        NumberAnimation {
                            duration: Motion.pressDuration * 2
                            easing.type: Motion.easeStandard
                        }
                    }
                    Behavior on y {
                        enabled: !Motion.reducedMotion
                        NumberAnimation {
                            duration: Motion.pressDuration * 2
                            easing.type: Motion.easeStandard
                        }
                    }
                    outline: Geometry.slotPath(place.index)
                    round: root.geometry.round
                    // A group whose second ring is open already says it is chosen; its rim stays dark.
                    rim: Geometry.rimPath(place.angle, Math.PI / Geometry.SLOTS - 0.16, root.geometry.outer - 7)
                    lit: place.chosen && !!place.item && !(place.item.kind === 'group' && root.openGroup === place.index)
                    fill: place.chosen && place.item ? Theme.tokens.surfaceOverlay : Theme.tokens.surface
                    fired: place.fired
                }
                // A group: a dot on the rim, until its second ring opens.
                Rectangle {
                    visible: !!place.item && place.item.kind === 'group' && !place.chosen
                    width: Metrics.space1
                    height: Metrics.space1
                    radius: Metrics.radiusPill
                    color: Theme.tokens.textMuted
                    x: (root.geometry.outer - 9) * Math.cos(place.angle) - 2
                    y: (root.geometry.outer - 9) * Math.sin(place.angle) - 2
                }
            }
        }
        Repeater {
            model: Geometry.SLOTS
            delegate: Glyph {
                required property int index
                readonly property bool chosen: root.choice.slot === index
                visible: !!item
                opacity: root.shown ? 1 : 0
                Behavior on opacity {
                    enabled: !Motion.reducedMotion
                    NumberAnimation {
                        duration: Motion.short
                    }
                }
                item: root.slots[index] || null
                angle: Geometry.slotAngle(index)
                radius: root.geometry.iconRadius
                lift: chosen ? root.geometry.lift : 0
                strong: chosen
            }
        }

        // The open group's ring.
        Repeater {
            model: root.groupItems.length
            delegate: Item {
                id: part
                required property int index
                readonly property real angle: Geometry.subAngle(root.openGroup, index, root.groupItems.length)
                readonly property bool chosen: root.choice.sub === index
                readonly property bool fired: !!root.fired && root.fired.slot === root.openGroup && root.fired.sub === index
                property real come: 0
                x: root.centre.x - (1 - come) * 14 * Math.cos(angle)
                y: root.centre.y - (1 - come) * 14 * Math.sin(angle)
                opacity: come
                Component.onCompleted: come = 1
                Behavior on come {
                    enabled: !Motion.reducedMotion
                    SequentialAnimation {
                        PauseAnimation {
                            duration: part.index * 16
                        }
                        NumberAnimation {
                            duration: Motion.short
                            easing.type: Motion.easeStandard
                        }
                    }
                }
                RingPiece {
                    x: (part.chosen ? root.geometry.lift : 0) * Math.cos(part.angle)
                    y: (part.chosen ? root.geometry.lift : 0) * Math.sin(part.angle)
                    outline: Geometry.subPath(root.openGroup, part.index, root.groupItems.length)
                    round: root.geometry.round
                    rim: Geometry.rimPath(part.angle, root.geometry.subStep / 2 - 0.1, root.geometry.subOuter - 7)
                    lit: part.chosen
                    fill: part.chosen ? Theme.tokens.surfaceOverlay : Theme.tokens.surface
                    fired: part.fired
                }
                Glyph {
                    x: (root.geometry.subIconRadius + lift) * Math.cos(part.angle) - width / 2
                    y: (root.geometry.subIconRadius + lift) * Math.sin(part.angle) - height / 2
                    item: root.groupItems[part.index] || null
                    lift: part.chosen ? root.geometry.lift : 0
                    strong: part.chosen
                }
            }
        }

        // Where the ring opened: the calm middle.
        Rectangle {
            width: Metrics.space2 + 2
            height: Metrics.space2 + 2
            radius: Metrics.radiusPill
            x: root.centre.x - 5
            y: root.centre.y - 5
            color: Theme.tokens.accent
            opacity: !root.shown ? 0 : root.choice.slot >= 0 ? 1 : 0.55
        }
    }

    // The name of the choice.
    Rectangle {
        id: label
        visible: root.shown && !!root.named && width > 0 && height > 0
        readonly property real horizontalPadding: Metrics.space3 + 2
        readonly property var layout: Geometry.labelLayout(root.centre, root.labelPlace,
            (root.openGroup >= 0 ? root.geometry.subOuter : root.geometry.outer) * root.geometryScale,
            name.implicitWidth + 2 * horizontalPadding, Metrics.space6, root.viewport)
        x: layout.x
        y: layout.y
        width: layout.width
        height: layout.height
        clip: true
        radius: Metrics.radiusPill
        color: Theme.tokens.surface
        Text {
            id: name
            anchors.centerIn: parent
            width: Math.max(0, label.width - 2 * label.horizontalPadding)
            horizontalAlignment: Text.AlignHCenter
            elide: Text.ElideRight
            wrapMode: Text.NoWrap
            // Names come from the person's file and from desktop entries: never read them as markup.
            textFormat: Text.PlainText
            text: root.named ? root.look(root.named).label : ''
            font.pixelSize: Metrics.textBody
            font.weight: Font.Medium
            color: Theme.tokens.textStrong
        }
    }
}
