# Vizio: cleanup round

Date: 2026-11-08. Base: main at c341598.

## Why

Earlier final reviews parked a handful of small faults. The owner asked to fix them, check the ¥ exchange-rate source, and have the Chinese text reviewed, all in one round. A read-only investigation (scratchpad report, summarised here) reproduced each fault and found its cause.

## Decisions the owner made (2026-11-08)

1. Fix the parked items.
2. Check the ¥ rate's source.
3. Review the Chinese text.
4. Release as every round: push and deploy once the final review passes.

## The fixes

1. **Top bar on one row from 760 px up**, in English and Chinese.
   - **Today:** the bar wraps at ≤950 px in English and ≤905 px in Chinese. The cause is the design name's 200 px flex-basis, which never shrinks before the row wraps.
   - **Fix:** below 960 px, shrink the name's basis and make Designs and Share icon-only. Each gets an `aria-label`, so its accessible name stays "Designs" / "Share" (and the Chinese).
   - **Lower down:** if a narrower step is still needed (Chinese at 760 px), make the Export button icon-only too (`ExportMenu` has `iconOnly`) or hide the brand.
   - **Test:** a Playwright check in the desktop and zh projects that the top bar stays one row at 940 px and 800 px, and that Designs and Share still resolve by role name.
2. **The phone tutorial card on a setting step with the selection sheet open.**
   - **Today:** the card docks at the screen bottom (c341598). When it's tall (a held step quotes a warning) and the screen is short (390×667), it can cover the lower part of the sheet or the end of an open warnings list.
   - **Fix:** in that docked-bottom case, cap the card's height to the free space below the selection sheet (at least 120 px) and let it scroll.
   - **Test:** a unit test with a mocked sheet rectangle. A phone e2e at 390×667 runs the battery tutorial to a held USB step, and both the "Powered by USB" checkbox and the warnings badge are uncovered.
3. **Servo tutorial copy is accurate about PWM.** The SG90's Signal pin has `needs: ["pwm"]`, so rule 8 warns on a non-PWM pin (ruling R17 keeps PWM hardware-only, cautious). The copy says this is what Vizio checks, and doesn't claim it's a hardware need.
   - **English:** "Vizio's checks look for a PWM pin (marked ~) for a servo's signal, and D9 is one. (Arduino's Servo library can pulse other pins too, but a PWM pin is the safe choice.)"
   - **Chinese:** "Vizio 的检查要求舵机信号接在支持 PWM 的引脚（标有 ~）上，D9 就是。（Arduino 的 Servo 库其实也能用其他数字引脚，但选 PWM 引脚最稳妥。）"
   - D9 comes from the catalog label, as today. This applies to both the click and the touch wording.
4. **The Power tab counts a motor once.** Today a motor whose two terminals sit on drivers fed by two different supplies is listed in both supply blocks, so its peak is counted twice.
   - **Fix:** one shared "motors counted" set across all blocks. The motor counts in the first block in design order.
5. **TB6612 motor B is named after B01.** The budget names a motor after the first driver output it reaches. The TB6612's pins run A01, A02, B02, B01 (silkscreen order), so motor B reads "via … B02".
   - **Fix:** walk outputs in label order (numeric-aware) in `powerBudget.ts`. The part data and the pins snapshot don't change.
   - **Test:** the loose `toContain("… B0")` becomes an exact "… B01".
6. **Chinese spacing in cable messages.** Today `cableAdded` and `cable` hard-code `从 ${a} 到 ${b}`, which puts spaces next to Chinese characters.
   - **Fix:** use `fromToZh`, the same helper the wire messages use. The `到 X` / `已连接到 X` strings use `zhGap`.
   - English doesn't change.
7. **The phone e2e helper `tapPin` reports refused taps.** When a tap gets the "covered" or "can't tell" note, the helper fails at once with an error quoting the note, instead of a 5 s timeout.
8. **Tutorial ground links follow the same idle-port rule as the nets.** `groundLinks` (src/tutorial/steps.ts) and `buildNets` share one helper that says whether a port line is idle (no cable on its port). Nothing shipped is affected today.
   - **Test:** a fixture part with a header GND tied to a port's ground line. Two grounds joined only through an uncabled port are not joined; once the port is cabled, they are.

## The checks

9. **¥ rate.** The source was re-read on 2026-11-08. investingLive's "PBOC sets USD/CNY central rate at 6.7459 (vs. estimate at 6.6989)" is dated 22 September 2026, so R62's figure and date are right.
   - The latest fixing found, 6.7156 on 2026-11-05 (from FXStreet's headline; its page refused a fetch), is about 0.45 % lower. That moves no part by a meaningful amount next to the estimate's known error (street prices differ by tens of percent).
   - **Ruling R71** records this and keeps the rate. *(Claude's call.)*
10. **Chinese review.** A fresh-eyes review of every Chinese string against GLOSSARY.md and the house voice.
    - **What it fixes:** only clear faults:
      - wrong or inconsistent terms
      - grammar errors
      - mistranslations that change the meaning
      - leftover English
      - spacing against the glossary rule
    - Doubtful or stylistic points go into a list in the round's notes, not into the code. English text doesn't change.
    - This is not a native-speaker review, so the README's "written without native review" sentence stays.
11. **Stale backlog tables.** `triage-A.md` and `triage-B.md` get a note at the top. It says the OPEN rows were cleared by the 2026-11-04 backlog round, and only the OWNER-DECISION rows stand.

## Anti-goals

- Changing any part figure, the pins snapshot, or any warning's English text.
- Re-opening owner-decision items.

## Left to the builder

- The exact CSS steps for the top bar, within the tests.
- How the card cap is measured.
