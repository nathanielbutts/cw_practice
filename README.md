# cw_practice
Free online Morse code &amp; CW trainer for amateur radio. Learn Morse, practice head copy, train realistic QSOs, and improve your CW with straight key, paddles, Koch-style lessons, games and more.

## Phase 1 engine console

The console encodes text, decodes written Morse, and plays Morse through Web Audio. It supports letters, digits, and common punctuation. Set character and effective speed separately for Farnsworth timing. Additional character spacing multiplies the inter-character gap. The timing panel shows the resulting dit, dah, and gap lengths. Volume adjusts during playback. Speed, spacing, and tone changes apply to the next playback. Settings are saved in the browser.

To preview locally, run `python3 -m http.server 8000` from the repository root and open <http://localhost:8000/>. The app uses vanilla JavaScript modules and relative paths so these same files can be served from the GitHub Pages project path `/cw_practice/`.

Run the engine checks with `node --test tests/*.test.mjs` (Node.js 22.7 or later).

## Phase 2 keyer console

Select a key style, then choose **Enable keying**. The keying button captures input while it has focus. Escape, Tab, or switching away from the page releases the key and stops the sidetone. The keyer uses the character WPM, frequency, and volume from Signal settings. Its decoder uses standard sending gaps.

| Key style | Keyboard | XIAO RP2040 |
| --- | --- | --- |
| Straight key | Hold Space | Straight mode (red LED), D6 sends Space |
| Single paddle, Iambic A, Iambic B | Z for dit, X for dah | Paddle mode (green LED), D6 sends F9 and D7 sends F10 |

Press the XIAO's D8 button to change the firmware mode and select the corresponding key style in the console. The browser uses the keyboard press and release events from the adapter. Straight-key decoding uses the browser's event timestamps. The XIAO's optional F11/F12 precision frames are specific to the Android trainer. If a browser reserves those function keys for shortcuts, set `SEND_PRECISION_HID = False` in the XIAO firmware when using it with the web console.

To calibrate a straight key, select **Calibrate straight key** and send five comfortable dits on Space or the XIAO. The median dit duration sets the console's character WPM for practice.
