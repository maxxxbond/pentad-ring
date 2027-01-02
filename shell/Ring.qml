pragma ComponentBehavior: Bound
import QtQuick
import Quickshell
import Quickshell.Io
import qs.theme
import "logic/ring.mjs" as Model

// The Ring at runtime: whether it is open, what its pieces are (ring.json, read again when it
// changes) and what a chosen piece does. RingWindow.qml shows it under the pointer.
//
// A piece runs after the ring has left the screen, so a screenshot does not catch it and the window
// the person was in has the keyboard again.
Scope {
    id: root
    property var document: Model.defaults
    readonly property var slots: document.slots
    // Reading the list makes Quickshell look for the installed apps now, in the background. Without
    // it the search starts when the ring first opens, and that first ring has no app icons.
    readonly property int installedApps: DesktopEntries.applications.values.length
    // What only Hyprland offers: the pointer's place, pressing keys in a window, global shortcuts.
    readonly property var hyprland: hyprlandLoader.item || null
    readonly property bool sendsKeys: !!hyprland
    readonly property string cursorSocketPath: hyprland ? hyprland.socketPath : ''

    property bool visible: false
    // True while the key or button that opened the ring is still down: letting go runs the choice.
    // False once it stays open on its own, to be clicked.
    property bool held: false
    // The window that had the keyboard when the ring opened; a `keys` piece presses there.
    property string target: ''
    property string lastError: ''
    // The key or button was let go; the window runs the choice under the pointer.
    signal released

    // Reads ring.json again. A file that did not exist when the service started is not watched yet.
    function reload() {
        file.reload();
    }
    function open(hold) {
        if (!file.loaded)
            root.reload();
        // The key again closes the ring: one that stayed open, and one whose release never came.
        if (root.visible) {
            root.close();
            return;
        }
        root.target = root.hyprland ? root.hyprland.activeWindow() : '';
        root.held = hold === true;
        root.visible = true;
    }
    function close() {
        root.visible = false;
        root.held = false;
    }
    function release() {
        if (root.visible && root.held)
            root.released();
    }

    // Runs `item` once the ring is gone.
    function run(item) {
        root.close();
        if (!item)
            return;
        later.item = item;
        later.restart();
    }
    function perform(item) {
        if (item.kind === 'app') {
            Quickshell.execDetached(['sh', '-c', 'exec "$@" </dev/null >/dev/null 2>&1', 'sh', 'gtk-launch', item.id]);
        } else if (item.kind === 'command') {
            // The person's own command line, as they wrote it in ring.json: a shell reads it, as it
            // would in their compositor's config.
            if (item.command)
                Quickshell.execDetached(['sh', '-c', '{ ' + item.command + '\n} </dev/null >/dev/null 2>&1']);
        } else if (item.kind === 'keys') {
            const keys = Model.sendKeys(item.combo);
            if (keys && root.hyprland && root.target)
                root.hyprland.sendShortcut(keys.mods, keys.key, root.target);
        }
    }
    Timer {
        id: later
        property var item: null
        interval: 90
        onTriggered: {
            const item = later.item;
            later.item = null;
            if (item)
                root.perform(item);
        }
    }

    // A file that cannot be used changes nothing: the ring keeps the pieces it had.
    function read(source) {
        try {
            root.document = Model.readRing(source);
            root.lastError = '';
        } catch (error) {
            root.lastError = String(error && error.message || error);
            console.warn(root.lastError);
        }
    }
    onDocumentChanged: Theme.look = document.look
    FileView {
        id: file
        path: Quickshell.env('PENTAD_RING_CONFIG')
            || (Quickshell.env('XDG_CONFIG_HOME') || Quickshell.env('HOME') + '/.config') + '/pentad-ring/ring.json'
        printErrors: false
        watchChanges: true
        onFileChanged: reload()
        onLoaded: root.read(text())
        onLoadFailed: function (error) {
            if (error === FileViewError.FileNotFound) {
                root.document = Model.defaults;
                root.lastError = '';
            } else {
                root.lastError = 'ring.json cannot be read';
            }
        }
    }

    LazyLoader {
        id: hyprlandLoader
        active: !!Quickshell.env('HYPRLAND_INSTANCE_SIGNATURE')
        source: "HyprlandBackend.qml"
    }
    Connections {
        target: root.hyprland
        function onPressed() {
            root.open(true);
        }
        function onReleased() {
            root.release();
        }
    }
}
