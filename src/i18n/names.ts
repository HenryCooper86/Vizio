// Names given to designs when they are made. They follow the language at that
// moment; once made, a name is the maker's own and never changes with the switch.

import type { TutorialId } from "../tutorial/defs";
import type { Lang } from "./lang";

export const DEFAULT_DESIGN_NAME: Record<Lang, string> = { en: "Untitled robot", zh: "未命名机器人" };
export const CAR_DESIGN_NAME: Record<Lang, string> = { en: "Obstacle-avoiding car", zh: "避障小车" };
export const TUTORIAL_NAME: Record<Lang, string> = { en: "My first robot", zh: "我的第一个机器人" };
/** The design each tutorial makes. */
export const TUTORIAL_NAMES: Record<Lang, Record<TutorialId, string>> = {
  en: {
    "first-wiring": TUTORIAL_NAME.en,
    "drive-motor": "Motor practice",
    "battery-board": "Battery practice",
    servo: "Servo practice",
    "i2c-sensor": "I²C practice",
  },
  zh: {
    "first-wiring": TUTORIAL_NAME.zh,
    "drive-motor": "电机练习",
    "battery-board": "电池练习",
    servo: "舵机练习",
    "i2c-sensor": "I²C 练习",
  },
};
export const CAR_MOTOR_NAMES: Record<Lang, { left: string; right: string }> = {
  en: { left: "Left motor", right: "Right motor" },
  zh: { left: "左电机", right: "右电机" },
};
