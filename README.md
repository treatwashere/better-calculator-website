# Better Calculator

A responsive calculator web app inspired by the iOS 18 Calculator. It runs inside an Apple-style showcase page with a Light/Dark theme switch and a "Mobile Apps Coming Soon" card.

It is plain HTML, CSS and JavaScript. There is no build step and no framework.

## Run it

Open `index.html` in a browser, or serve the folder:

```sh
npm start            # serves on http://localhost:4173
npm test             # engine unit tests (Node 18+)
```

## Deploy to Vercel

`vercel.json` deploys the folder as a static site with no install or build step. It also turns on clean URLs and sets security headers (including a strict Content-Security-Policy) and cache headers. `.vercelignore` keeps the tests and Node tooling out of the deployment.

- **Dashboard:** import the repository at vercel.com/new and keep the default settings.
- **CLI:** run `npx vercel` for a preview deployment, or `npx vercel --prod` for production.

If you add a third-party script, font or API, add its host to the `Content-Security-Policy` header in `vercel.json`.

## Features

- **Theme:** Dark (default) and Light palettes. The choice is saved between visits.
- **Basic:** a 4 × 5 circular keypad with backspace, AC, %, ±. Operator precedence is respected, pressing `=` again repeats the last operation, the pending operator is highlighted, the display shrinks to fit long numbers, and an expression preview sits above the number.
- **Scientific:** the keypad smoothly widens into pill-shaped keys and adds 30 functions: parentheses, memory, `2nd` (inverse trig and hyperbolic functions, 2ˣ, log₂), powers, roots, logs, x!, EE, π, Rand, and a Rad/Deg toggle with a display indicator.
- **Convert:** a two-row converter with an orange swap button. It covers 23 currencies (live rates from open.er-api.com, falling back to built-in indicative rates), length, weight and temperature.
- **Maths Notes:** a list of notes with a note count, search with voice input (Web Speech API), and a compose button. In a note, any line ending in `=` is solved inline in orange. Variables (`price = 20`), `%`, `of`, currency symbols and functions (`sqrt`, `sin`, `log`, …) are supported.
- **History:** a frosted-glass bottom sheet, grouped into Today, Yesterday, Previous 7 Days, Previous 30 Days and then by month. Tap an entry to reuse its result. Edit mode deletes single entries or clears everything. Drag the handle down to close the sheet.
- **Keyboard:** `0–9 . + - * / % ( ) ^ !`, `Enter`/`=`, `Backspace`, and `Esc` for AC.

## Files

| File | Purpose |
| --- | --- |
| `index.html` | Page structure |
| `theme-init.js` | Applies the saved theme before first paint |
| `vercel.json` | Vercel static hosting config and headers |
| `styles.css` | Themes, layout, animations |
| `engine.js` | Safe tokenizer/evaluator (no `eval`) used by the keypad and Maths Notes |
| `app.js` | UI state, modes, history, converter, notes |
| `tests/engine.test.js` | Engine tests |
