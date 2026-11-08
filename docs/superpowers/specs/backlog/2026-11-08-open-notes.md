# Open notes after the cleanup round

## Chinese wording the review left alone

These need a native speaker's call.


1. **复位 vs 重启 for "reset the board".** The checks say 让主板复位
   (motorOnPin, tooMuchCurrent, powerWrongPlace lowWhy). The Power tab's
   `tables.overPeak` says 导致主板重启. The glossary has no entry for this.
   Suggestion: add "reset (a board) → 复位" to the glossary and use it in
   `overPeak`.
2. **Measure word for 导线: 根 vs 条.** The checks use 这根导线 and 每根导线.
   The UI, errors and tutorial use 这条导线, 条导线的上限 and 每条导线. Both
   are correct Chinese. Suggestion: pick one (条 is more common in UI text)
   and add it to the glossary.
3. **"Remove this wire".** `pinCapability.removeWire` says 删除这根导线, but
   `powerWrongPlace.shortFix` says 去掉这根导线. Suggestion: use 删除 in both,
   to match the UI's 删除 button.
4. **FAKRA "C-code".** The part text says FAKRA（C 码）, but the port type label
   says FAKRA 接口（C 型，蓝色）. Suggestion: use one term. C 型 is probably
   more familiar to readers. If you change it, update `ALLOWED_IN_TEXT` in
   `parts.zh.test.ts`.
5. **`handoverFix` / `plugFix` (tooMuchCurrent)** end "…插到 X 的 DC 插座。"
   without 上. Every other "插到…" in the checks ends with 上. It is
   grammatical as it is. Suggestion: add 上 for consistency.
6. **`errors.ts` "open-refused-conflict":** "…所以它保持打开。再试一次，把你在这里的修改保存为副本。"
   "它保持打开" sounds a little stiff. Also, the English means "trying again
   will keep your edits as a copy", but the Chinese reads like two separate
   instructions. Suggestion: "…所以它仍然打开着。再试一次，你在这里的修改就会保存为副本。"
7. **`export.summaryTitle`** is `${name} - 接线摘要`, an ASCII hyphen between a
   name and Chinese text. Suggestion: `${name}：接线摘要` or `${name}——接线摘要`.
   File names stay English, so only the title changes.
8. **`topBar.saving`** is "正在保存…" with one ellipsis character. Standard
   Chinese uses "……". The single character is common in software UIs, so this
   is minor.
9. **`parts.zh` rdk-x3-module price sentence:** "价格为 2GB、32GB eMMC 无线版模组（RDK X3 MD 102032）含载板。"
   The trailing 含载板 is a little loose. Suggestion: "…（RDK X3 MD 102032），含载板。"
10. **`tables.shared`** "多个电源共用，无法判断它们各自分担多少。" 共用 has no
    object. Suggestion: "由多个电源共同供电，无法判断它们各自分担多少。"
11. **`powerWrongPlace.highWhat`.** The branch for no limit and several victims
    says 它们. The rule always passes a limit when there is one victim, so the
    plural is never shown for a single part today. If that changes, the
    branch needs a 它 form.
12. **`battery-board` done text:** "接下来：试试控制舵机（…），或驱动电机。"
    names the other tutorials by title without quotes. Suggestion: quote them
    (“控制舵机”, “驱动电机”) so they read as tutorial names.


## Small phones

On 390x667 phones the tutorial's wiring-step cards are tall enough to cover the Uno pins. Found while building the cleanup round's phone e2e, which wires at 844 px height to avoid it. Not fixed; needs its own look.

## Rule candidates from the new parts

Found in the new-parts round's final review. None is detected today (R72).

1. **A button wired across a supply and ground.** It shorts only while
   pressed, so it reads clean: D2 on leg 1, GND on leg 2 and 5V on leg 3
   raises nothing (wires on both sides, so switch-same-side stays quiet),
   though pressing joins 5V to GND.
2. **Relay COM/NO across a supply.** COM on the Uno's 5V and NO on GND
   shorts the supply whenever the relay is on, and raises nothing.
3. **ESP32 GPIO34–39 with a button and no pull-up.** Those pins have no
   internal pull-up, so a button to GND leaves the input floating. Today only
   the push button's description says so.
4. **A relay on the ESP32's 3V3 gets two warnings with conflicting fixes:**
   power-wrong-place says to move it to 5V, too-much-current says to give it
   its own supply. One should give way to the other.
5. **Show flow stops a whole net that only touches a button leg.** A
   `contact` pin holds its net still (`STILL_NET_KINDS`), so a supply net with
   a button on it shows no flow at all. Safe, but broader than it needs to be.
