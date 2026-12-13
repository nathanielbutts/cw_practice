# cw_practice
Free online Morse code &amp; CW trainer for amateur radio. Learn Morse, practice head copy, train realistic QSOs, and improve your CW with straight key, paddles, Koch-style lessons, games and more.

## Phase 1 engine console

The console encodes text, decodes written Morse, and plays Morse through Web Audio. It supports letters, digits, and common punctuation. Set character and effective speed separately for Farnsworth timing. Additional character spacing multiplies the inter-character gap. The timing panel shows the resulting dit, dah, and gap lengths. Volume adjusts during playback. Speed, spacing, and tone changes apply to the next playback. Settings are saved in the browser.

To preview locally, run `python3 -m http.server 8000` from the repository root and open <http://localhost:8000/>. The app uses vanilla JavaScript modules and relative paths so these same files can be served from the GitHub Pages project path `/cw_practice/`.

Run the engine checks with `node --test tests/*.test.mjs` (Node.js 22.7 or later).
