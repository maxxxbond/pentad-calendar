# APCA lightness contrast

Source: the Accessible Perceptual Contrast Algorithm by Andrew Somers (Myndex), https://github.com/Myndex/apca-w3, version 0.0.98G-4g (the constants of `apca-w3` 0.1.9).

`lightnessContrast()` in `quickshell/logic/theme.mjs` is Pentad's own implementation of the published formula and its constants; no upstream code is copied. `tests/quickshell/theme.test.mjs` checks it against the reference values (black on white 106.04, white on black -107.88, `#888` on white 63.06, white on `#888` -68.54).

Pentad uses the Lc value to choose between two inks and to gate its palettes ([design tokens](../development/design-tokens.md)). The levels it uses (75, 60, 45, 30) follow APCA's published use-case levels, but Pentad does not claim APCA conformance.
