# Pentad Ring

A round menu of your own actions that opens under the pointer. Hold a key or a mouse button, move
towards a piece, let go. Only the direction counts, so your hand learns where things are.

![The ring open on its Media group](docs/ring.png)

- Eight places. Each runs a command, starts an app, presses a key combination, or opens a group of up
  to five more pieces.
- One JSON file, read again as soon as you save it. A mistake in it keeps the ring you had.
- Dark and light, your own accent colour, reduced motion.
- No telemetry and no network access of its own.

Pentad Ring is the ring menu of [Pentad](https://github.com/maxxxbond/pentad) as a separate program. It
does not need Pentad.

This is an early version (0.1). There is no settings window yet: you edit the file.

## What it needs

- [Quickshell](https://quickshell.org) 0.3 or newer, with Qt 6.
- A Wayland compositor with the layer-shell protocol.

| Compositor | State |
|---|---|
| Hyprland 0.57 | Tested: opening at the pointer, hold and let go, pressing keys in a window |
| Sway 1.12 | Tested: everything except `keys` pieces, which are shown faint and do nothing |
| Other compositors with layer-shell (niri, KDE Plasma, river, labwc) | Should work, not tested |
| GNOME, X11 | Does not work: no layer-shell |

Outside Hyprland a program cannot ask where the pointer is. If the pointer is still, the ring opens in
the middle of the screen and goes to the pointer at the first move.

## Install

```sh
git clone https://github.com/maxxxbond/pentad-ring
cd pentad-ring
make install PREFIX="$HOME/.local"   # or: sudo make install
```

`~/.local/bin` has to be on your `PATH`. `make uninstall` with the same `PREFIX` removes it.
You can also run it from the checkout with `bin/pentad-ring run`.

## Set it up

Start the service with your session and give the ring a key.

**Hyprland** (`hyprland.lua`):

```lua
hl.on("hyprland.start", function() hl.exec_cmd("pentad-ring run") end)
hl.bind("SUPER + grave", hl.dsp.global("pentad-ring:open"))
hl.bind("mouse:276", hl.dsp.global("pentad-ring:open"))   -- a side button of the mouse
```

In the older `hyprland.conf` format:

```ini
exec-once = pentad-ring run
bind = SUPER, grave, global, pentad-ring:open
```

**Sway**:

```
exec pentad-ring run
bindsym --no-repeat $mod+grave exec pentad-ring press
bindsym --release $mod+grave exec pentad-ring release
```

**Anywhere else**, bind a key to `pentad-ring open`. The ring then stays open and you click a piece.

## Use it

- **Hold, move, let go** runs the piece you point at.
- **A quick press** leaves the ring open, to be clicked.
- **Keyboard**: arrows or Tab go round available pieces, Enter runs or enters a group, Backspace returns to the parent piece, Esc closes.
- A click in the middle, any other mouse button, or the key again closes it without running anything.

## Your own ring

`pentad-ring edit` creates `~/.config/pentad-ring/ring.json` and opens it. `slots` holds up to eight
pieces, clockwise from the top; `null` leaves a place empty.

```json
{
  "schemaVersion": 1,
  "look": { "appearance": "auto", "accent": "#869677", "reducedMotion": false },
  "slots": [
    { "kind": "app", "id": "firefox.desktop" },
    { "kind": "command", "command": "foot", "label": "Terminal", "icon": "code" },
    { "kind": "group", "label": "Edit", "icon": "text", "items": [
      { "kind": "keys", "combo": "Ctrl+C", "label": "Copy" },
      { "kind": "keys", "combo": "Ctrl+V", "label": "Paste" }
    ] }
  ]
}
```

| Kind | Runs |
|---|---|
| `command` | your command line, in `sh` |
| `app` | an installed app by its desktop file, through `gtk-launch` |
| `keys` | a key combination in the window you were in (Hyprland only) |
| `group` | nothing itself; opens up to five pieces, never another group |

`appearance` is `auto`, `dark` or `light`. Icons for commands, keys and groups:
apps, bolt, capture, chat, code, folder, game, image, keyboard, link, lock, music, mute, next, play,
power, previous, search, settings, star, text, tools, translate, tune, video, volume, web.
Without a match a piece gets the default icon of its kind.

If a change does not show, `pentad-ring status` says what is wrong with the file. The ring that comes
with it uses `playerctl` for Media and `wpctl` for Sound; without them those pieces do nothing.

The file runs commands as you. Do not take a `ring.json` from someone you do not trust.

## Development

`make test` runs the tests of the logic (Node 20 or newer). `shell/logic/` is plain JavaScript without
Qt, `shell/ring/` draws, `shell/RingWindow.qml` handles the pointer and keys. Where each part comes from
in Pentad is in [docs/PROVENANCE.md](docs/PROVENANCE.md).

## License

[GPL-3.0-only](LICENSE). Icons: see [NOTICE](NOTICE). The name Pentad: see [TRADEMARK.md](TRADEMARK.md).
