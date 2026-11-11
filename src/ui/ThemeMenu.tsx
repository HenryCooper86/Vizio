// The theme choice: Light, Dark or Match system. On a desktop it is an
// icon-only button in the top bar (the icon shows the current choice) that
// moves to the next choice at each press; on a phone More lists the three.

import { Check, Monitor, Moon, Sun } from "lucide-react";
import { useUi } from "../i18n/LangProvider";
import type { ThemeChoice } from "./theme";
import { useTheme } from "./ThemeProvider";

const CHOICES: ThemeChoice[] = ["light", "dark", "system"];
const ICON = { light: Sun, dark: Moon, system: Monitor } as const;

/** The three menuitemradio rows; `onPick` runs after the choice is set. */
export function ThemeRows({ onPick }: { onPick?(c: ThemeChoice): void }) {
  const { choice, setChoice } = useTheme();
  const t = useUi().topBar;
  return (
    <>
      {CHOICES.map((c) => {
        const Icon = ICON[c];
        return (
          <button
            key={c}
            type="button"
            role="menuitemradio"
            aria-checked={choice === c}
            tabIndex={-1}
            data-theme-choice={c}
            onClick={() => {
              setChoice(c);
              onPick?.(c);
            }}
          >
            <Icon aria-hidden size={16} />
            {t.themeChoices[c]}
            {choice === c && <Check aria-hidden size={16} className="menu-check" data-checked-mark="" />}
          </button>
        );
      })}
    </>
  );
}

/**
 * The top-bar button (desktop): one press moves to the next choice, Light,
 * then Dark, then Match system. Its icon shows the current choice; its name
 * says it, and its tooltip also says what the next press gives. No menu:
 * three choices are three presses at most, and the page shows each at once.
 */
export function ThemeMenu() {
  const { choice, setChoice } = useTheme();
  const t = useUi().topBar;
  const label = t.themeButton(t.themeChoices[choice]);
  const next = CHOICES[(CHOICES.indexOf(choice) + 1) % CHOICES.length];
  const Icon = ICON[choice];
  return (
    <>
      <button
        type="button"
        className="icon-btn"
        aria-label={label}
        title={t.themeTitle(t.themeChoices[choice], t.themeChoices[next])}
        data-theme-btn=""
        data-theme-next={next}
        onClick={() => setChoice(next)}
      >
        <Icon aria-hidden size={16} />
      </button>
      <span className="sr-only" aria-live="polite">{label}</span>
    </>
  );
}
