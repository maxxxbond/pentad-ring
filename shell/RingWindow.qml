pragma ComponentBehavior: Bound
import QtQuick
import Quickshell
import Quickshell.Io
import Quickshell.Wayland
import qs.theme
import qs.ring
import "logic/ring.mjs" as Ring
import "logic/interaction-v1.mjs" as Geometry

// The Ring over the focused output, centred where the pointer is (ring/RingView.qml).
//
// The window covers the output, so every pointer move reaches it. The first one tells where the
// pointer is and the ring opens there; a compositor that reports the pointer (Hyprland) is asked
// as well, for a pointer that does not move. Near an edge the ring is pulled in so it fits.
// The direction from the centre picks a piece (Ring.pick). Letting the key or button go runs the
// choice; let go in the calm middle and the ring stays, to be clicked. Esc, a press outside the
// pieces or the other mouse buttons close it.
PanelWindow {
    id: window
    required property var ring
    readonly property var slots: ring.slots
    // Where the pointer was when the ring opened, and the ring's centre (pulled in from the edges).
    property point origin: Qt.point(0, 0)
    property point centre: Qt.point(0, 0)
    property real geometryScale: 1
    property bool placed: false
    // The ring is in the middle of the screen only because nobody said where the pointer is; the
    // first pointer move takes it there.
    property bool guessed: false
    // The pointer has left the spot the ring opened on. A ring pulled in from an edge does not
    // start under the pointer, so until then the pointer chooses nothing.
    property bool armed: false
    property var choice: ({ slot: -1, sub: -1, group: -1 })
    property var fired: null
    property double openedAt: 0

    anchors {
        top: true
        bottom: true
        left: true
        right: true
    }
    exclusionMode: ExclusionMode.Ignore
    color: "transparent"
    WlrLayershell.namespace: "pentad-ring"
    WlrLayershell.layer: WlrLayer.Overlay
    WlrLayershell.keyboardFocus: WlrKeyboardFocus.Exclusive
    onClosed: window.ring.close()
    Component.onCompleted: {
        window.openedAt = Date.now();
        if (pointer.containsMouse)
            window.place(pointer.mouseX, pointer.mouseY);
        else if (window.ring.cursorSocketPath)
            cursorSocket.connected = true;
        placeFallback.start();
    }

    function place(x, y) {
        if (window.placed)
            return;
        placeFallback.stop();
        window.origin = Qt.point(x, y);
        window.settle();
        window.placed = true;
    }
    function settle() {
        window.geometryScale = Geometry.geometryScaleFor(window.width, window.height);
        const centre = Ring.centreFor(window.origin.x, window.origin.y, window.width, window.height, window.geometryScale);
        window.centre = Qt.point(centre.x, centre.y);
        window.armed = centre.x === Math.round(window.origin.x) && centre.y === Math.round(window.origin.y);
    }
    // The compositor can say where the pointer is before it has given the window its size.
    onWidthChanged: if (placed)
        settle()
    onHeightChanged: if (placed)
        settle()
    function point(x, y) {
        if (window.fired)
            return;
        if (window.guessed) {
            window.guessed = false;
            window.placed = false;
        }
        if (!window.placed)
            window.place(x, y);
        if (!window.armed) {
            if (Math.abs(x - window.origin.x) + Math.abs(y - window.origin.y) < 12)
                return;
            window.armed = true;
        }
        const previous = window.choice;
        const next = Ring.pick((x - window.centre.x) / window.geometryScale, (y - window.centre.y) / window.geometryScale, window.slots, previous.group);
        // Motion within one piece does not change the view's selection.
        if (next.slot !== previous.slot || next.sub !== previous.sub || next.group !== previous.group)
            window.choice = next;
    }
    function fire(item) {
        if (window.fired)
            return;
        window.fired = { slot: window.choice.slot, sub: window.choice.sub };
        fireTimer.item = item;
        fireTimer.start();
    }
    // The key or button went up.
    function letGo() {
        const item = Ring.chosen(window.choice, window.slots);
        if (item) {
            window.fire(item);
            return;
        }
        // On a group's own piece, or a quick tap that never left the middle: the ring stays to be clicked.
        const tapped = window.choice.slot < 0 && Date.now() - window.openedAt < 400;
        if (window.choice.group >= 0 || tapped)
            window.ring.held = false;
        else
            window.ring.close();
    }
    // Keyboard navigation takes over from hold-and-release. Backspace returns
    // from a group's children; Escape still closes the entire ring.
    function step(by) {
        if (window.fired)
            return;
        window.guessed = false;
        window.ring.held = false;
        window.choice = Ring.keyboardStep(window.choice, window.slots, by, window.ring.sendsKeys);
    }
    function enter() {
        if (window.fired)
            return;
        window.ring.held = false;
        const item = Ring.chosen(window.choice, window.slots);
        if (item && Ring.describe(item, window.ring.sendsKeys).ready)
            window.fire(item);
        else
            window.choice = Ring.keyboardEnterGroup(window.choice, window.slots, window.ring.sendsKeys);
    }
    function back() {
        if (window.fired)
            return;
        window.ring.held = false;
        window.choice = Ring.keyboardBack(window.choice, window.slots);
    }

    Connections {
        target: window.ring
        function onReleased() {
            window.letGo();
        }
    }
    Timer {
        id: fireTimer
        property var item: null
        interval: Motion.reducedMotion ? 0 : 110
        onTriggered: window.ring.run(fireTimer.item)
    }
    // No pointer move and no answer from the compositor: the ring opens in the middle of the screen
    // and goes to the pointer when it moves.
    Timer {
        id: placeFallback
        interval: 250
        onTriggered: {
            cursorSocket.connected = false;
            window.place(window.width / 2, window.height / 2);
            window.guessed = true;
        }
    }
    Socket {
        id: cursorSocket
        property string reply: ''
        path: window.ring.cursorSocketPath
        onConnectionStateChanged: {
            if (!connected)
                return;
            reply = '';
            write("j/cursorpos");
            flush();
        }
        onError: connected = false
        parser: SplitParser {
            splitMarker: ""
            onRead: function (data) {
                cursorSocket.reply += String(data || '');
                let decoded = null;
                try {
                    decoded = JSON.parse(cursorSocket.reply);
                } catch (error) {
                    return;
                }
                cursorSocket.connected = false;
                if (!decoded || !Number.isFinite(decoded.x) || !Number.isFinite(decoded.y) || !window.screen)
                    return;
                // The compositor answers in the layout's coordinates; the window starts at its screen's corner.
                const x = decoded.x - window.screen.x;
                const y = decoded.y - window.screen.y;
                if (x >= 0 && y >= 0 && x <= window.screen.width && y <= window.screen.height)
                    window.place(x, y);
            }
        }
    }

    MouseArea {
        id: pointer
        anchors.fill: parent
        hoverEnabled: true
        acceptedButtons: Qt.AllButtons
        onEntered: window.point(mouseX, mouseY)
        onPositionChanged: function (mouse) {
            window.point(mouse.x, mouse.y);
        }
        onClicked: function (mouse) {
            if (mouse.button !== Qt.LeftButton) {
                window.ring.close();
                return;
            }
            window.point(mouse.x, mouse.y);
            const item = Ring.chosen(window.choice, window.slots);
            if (item)
                window.fire(item);
            else if (window.choice.group < 0)
                window.ring.close();
        }
    }
    FocusScope {
        anchors.fill: parent
        focus: true
        Keys.onEscapePressed: window.ring.close()
        Keys.onRightPressed: window.step(1)
        Keys.onDownPressed: window.step(1)
        Keys.onTabPressed: window.step(1)
        Keys.onLeftPressed: window.step(-1)
        Keys.onUpPressed: window.step(-1)
        Keys.onBacktabPressed: window.step(-1)
        Keys.onPressed: function (event) {
            if (event.key === Qt.Key_Backspace) {
                window.back();
                event.accepted = true;
            }
        }
        Keys.onReturnPressed: function (event) {
            if (!event.isAutoRepeat)
                window.enter();
        }
        Keys.onEnterPressed: function (event) {
            if (!event.isAutoRepeat)
                window.enter();
        }
        Keys.onSpacePressed: function (event) {
            if (!event.isAutoRepeat)
                window.enter();
        }
    }
    // Wide enough for the open group and a name on either side; the ring's centre is its middle.
    RingView {
        id: view
        readonly property real reach: Ring.GEOMETRY.subOuter + Ring.GEOMETRY.labelGap
        width: 2 * (reach + 360)
        height: 2 * (reach + 48)
        x: Math.round(window.centre.x - width / 2)
        y: Math.round(window.centre.y - height / 2)
        visible: window.placed
        viewport: Qt.rect(-view.x, -view.y, window.width, window.height)
        geometryScale: window.geometryScale
        slots: window.slots
        sendsKeys: window.ring.sendsKeys
        choice: window.choice
        fired: window.fired
        shown: false
        appInfo: function (id) {
            // Ask again when the list of installed apps changes, also while the ring is open.
            void window.ring.installedApps;
            const entry = DesktopEntries.byId(String(id).replace(/\.desktop$/, ''));
            return entry ? { name: entry.name, icon: entry.icon ? Quickshell.iconPath(entry.icon, true) : '' } : null;
        }
        layer.enabled: true
        layer.effect: RingShadow {}
    }
    onPlacedChanged: if (placed)
        Qt.callLater(function () {
            view.shown = true;
        })
}
