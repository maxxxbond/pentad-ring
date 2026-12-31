# Where the code comes from

Source: [maxxxbond/pentad](https://github.com/maxxxbond/pentad), GPL-3.0-only, commit
`426beff61dbf4f8ca506a044f932039ce1f5e698`.

| Here | In Pentad | Changes |
|---|---|---|
| `shell/ring/RingPiece.qml` | `quickshell/features/ring/RingPiece.qml` | none |
| `shell/ring/RingView.qml` | `quickshell/features/ring/RingView.qml` | without the settings preview and Pentad's actions |
| `shell/ring/RingShadow.qml` | `quickshell/components/OverlayShadowEffect.qml` | renamed |
| `shell/RingWindow.qml` | `quickshell/shell/RingWindow.qml` | placed again when the window gets its size, and when the pointer first moves |
| `shell/Ring.qml` | `quickshell/services/Ring.qml` | reads `ring.json` itself; without Pentad's actions |
| `shell/logic/ring.mjs` | `quickshell/logic/ring.mjs` | without actions and the editor; adds `look` and its own default ring |
| `shell/logic/keys.mjs` | `quickshell/logic/hotkeys.mjs` | only the reading of key combinations |
| `shell/theme/` | `quickshell/theme/`, `quickshell/logic/theme.mjs` | only the values the ring uses |
| `shell/icons/` | `quickshell/assets/icons/material/` | renamed |

New here: `shell/shell.qml`, `shell/HyprlandBackend.qml`, `shell/ring/RingIcon.qml`, `bin/pentad-ring` and the packaging.
The ring here has no `action` pieces, so a `ring` document from Pentad's settings does not work unchanged.

## Shared interaction implementation

`shell/logic/interaction-v1.mjs` is the canonical Qt-free Ring geometry, hit
testing and keyboard traversal source. It does not import host services, parse
host configuration or run actions. The standalone adapter in
`shell/logic/ring.mjs` supplies its compositor-specific availability predicate.
A shell consumer can package the exact versioned source from a reviewed commit
and provide its own availability predicate; keep host-specific action types,
permissions, settings, icons and execution in the host.
