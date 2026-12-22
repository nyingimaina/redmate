# Styles

A style is the whole look (colours, type, shapes, backdrop, motion). Light/dark/system is separate.

To add one:
1. Copy `marigold.css` to `<id>.css` and change the selector to `:root[data-style=<id>]`.
2. Import it in `index.ts` and add an entry to `STYLES`: its name and the board colours it suggests.

Each style sets the colour tokens (`--bg`, `--surface`, `--raised`, `--line`, `--text`, `--muted`,
`--accent`, `--accent-fill`, `--title`) for dark, and again under `&[data-theme=light]`. The Android
status bar takes its colour from `--bg`, so keep that a plain `#rrggbb`.
