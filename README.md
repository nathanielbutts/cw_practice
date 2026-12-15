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
| Single paddle, Iambic A, Iambic B | Z for dit, X for dah | Paddle mode (green LED), D6 sends Z and D7 sends X |

For the XIAO, back up your current firmware and copy the [browser version of code.py](firmware/xiao-browser/code.py) to the root of `CIRCUITPY`. It uses the same CircuitPython `adafruit_hid` library and D6/D7/D8/GND wiring as the Android version. It sends only Space, Z, and X. Keep the Android code for Retroid use if you need its F9/F10 bindings or precision frames.

Press the XIAO's D8 button to change the firmware mode and select the corresponding key style in the console. Straight-key decoding uses the browser's keyboard event timestamps.

To calibrate a straight key, select **Calibrate straight key** and send five comfortable dits on Space or the XIAO. The median dit duration sets the console's character WPM for practice.

## Phase 3 interface

Use **Playback** to convert and listen to Morse, **Keyer** to send, and **Settings** to adjust the signal, inspect timing, or choose a theme. The theme can follow the device or be set to Light or Dark. The browser saves the theme, signal settings, and selected key style.

Select **Enable keying** to activate the on-screen pads alongside the keyboard and XIAO. Press and hold the straight-key pad for a dit or dah, or use the separate Dit and Dah pads with a paddle style. On a multitouch screen the two pads can be held together for iambic keying. Leaving the Keyer view or cancelling a touch stops keying.

## Phase 4 practice

- **Koch lessons** start with K and M. A score of 90% or higher on an unrevealed round offers the next character. The lesson selector also allows direct selection.
- In **Koch lessons**, choose **By lesson level** under **Koch round format** to get five groups of two for lessons 1–2, two groups of five for lessons 3–5, or five groups of five from lesson 6 onward. **Continuous** plays one group at a time at the selected lesson’s group size. Choose **Manual** to set your own round size.
- **Character recognition, random groups, words, callsigns, and custom text** play a prompt for head copy. Type what you heard, then check or reveal the answer. Start a fresh round to generate another prompt.
- Choose **Continuous** in any mode to work through one prompt at a time. Character recognition plays one character, Koch and random-group drills play one group, and Words and Callsigns play one item. Koch stays on the selected lesson. Sending practice offers one target group at a time. QSOs advance between receive and reply, then start a new contact. Custom text plays one word at a time and ends after the last word.
- Press Enter or **Submit answer** to advance a listening prompt. Check your sending to advance a sending prompt or reply. You can replay or skip the current prompt. **End continuous** stops the session.
- **Simulated QSO** alternates three incoming transmissions with guided replies. Send replies using the keyer or enter them in the reply field. The simulation generates a station and exchange locally.
- **Sending practice** displays a target for the same keyboard, touch, or XIAO keyer used in the Keyer view. Use the round's check button to compare the decoded sending with the target.
- In Sending practice, set **Character set** to **Koch lesson**, then pick a lesson to generate targets from its characters. Use **By lesson level** for suggested group sizes or **Manual** to choose your own.
- **Head copy** plays one short group and unlocks the answer box after the last tone. Start with two characters per prompt and increase the length when you can hold the whole group. Choose **Koch lesson** under **Character set** to use a specific lesson, or **Continuous** to practice another group after each answer.

Practice audio uses Signal settings. Scoring ignores whitespace and case and counts missing, extra, and substituted characters. The browser saves exercise preferences. Round results are shown on screen.

Rounds that start with a listening prompt show a three-second countdown under the Start buttons and beside the audio controls. Replay and later prompts within the same session play immediately.

## Phase 5 progress

The **Progress** view shows scored prompts, character-weighted accuracy, and average listening response time. Timing starts when the last playback of a prompt finishes. Early submissions and sending attempts contribute to accuracy without a listening response time. Skips, reveals, and rechecks do not add attempts. Troublesome characters are tallied from substitutions and omissions.

Use **Adaptive practice** in Character recognition to hear a greater share of characters you have missed in recent listening attempts. The selected character set and Signal settings still apply.

History lives in the current browser. Export it as JSON or import a backup to merge attempts by ID. Exports contain scores, timestamps, response times, and character tallies.

## Phase 6 receive and on-air practice

- Open **Receive** over HTTPS or localhost. Click **Start receiver** and allow audio input. For a USB-connected radio such as the X6100, stop the receiver, select the radio's USB audio input, then start again. The browser processes audio locally and leaves your radio in receive.
- Match **CW pitch** to the signal in the spectrum and set **Expected speed** close to the sender's WPM. The shaded region shows the receive filter. Narrow **Filter bandwidth** to reject a neighboring signal, or widen it if the tone drifts. If random characters appear between transmissions, raise **Minimum tone level**. Lower it if clean but faint tones are missed. Input level is reported in dBFS.
- Open **On-air conditions** in Practice to mix in band noise, nearby CW (QRM), amplitude fading (QSB), or two overlapping calls (pileup). Settings apply to the next listening prompt or replay. The target remains the signal at the pitch set in Signal settings.

## Record your sending

In **Keyer**, select a key style and click **Start recording**. Send with the keyboard, touch pads, or XIAO. Choose **Stop recording** or press Escape to finish the take, then select **Download WAV**. The file captures the generated sidetone directly as 32-bit float PCM, including the pitch, volume, and spacing you heard. Microphone, radio input, and decoded text are separate from the recording.

The latest successful take stays available in the Keyer until you reload the page or record another take. Download it before leaving if you want to copy it by ear later. Use the GitHub Pages site over HTTPS or a local server at localhost.

## Phase 7 install and offline use

1. Open [CW Trainer on GitHub Pages](https://nathanielbutts.github.io/cw_practice/) while online.
2. On iPhone, open the site in Safari and use **Share → Add to Home Screen**. Turn on **Open as Web App** if offered. [Apple’s installation steps](https://support.apple.com/guide/iphone/iphea86e5236/ios)
3. On a supported desktop or Android browser, choose **Install CW Trainer** in Settings if offered, or use the browser’s install menu.
4. Open the installed app online once and wait for **Settings → Install and offline use → Offline ready**. Then disconnect, reopen it, and start a Practice round. Playback, practice, keying, and sidetone WAV recording use the cached app. Progress and preferences remain local to the browser or installed app.

The app shows **Reload to update** after a new version is cached. Finish your round and download any recording you want to keep before reloading.

### Publishing an update

The static files work with GitHub Pages serving the repository root. Apply the release patch and push the branch configured as the Pages source. Check the Pages deployment after the push. [GitHub Pages publishing settings](https://docs.github.com/en/pages/getting-started-with-github-pages/configuring-a-publishing-source-for-your-github-pages-site)

Whenever a release changes a cached file, bump the version in `sw.js`. Add new app files to the shell list before publishing. The completed shell replaces the old cache only once the new worker activates. Verify a normal online launch, then reload offline from the `/cw_practice/` project path.
