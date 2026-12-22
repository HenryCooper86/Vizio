// The words of rule 3's motor side (a brushed motor on far more volts than it
// is rated for, R219), per language.

import type { Lang } from "../lang";
import { about, cn, joinList, sharedMessages, volts, type Amount } from "./shared";

const zhs = sharedMessages.zh;

export interface MotorVoltageMessages {
  /** Two motors or fewer are named; more are counted. `driver`: the one they are all behind. */
  what(s: { motors: string[]; volts: Amount; supply: string; driver?: string; rated: Amount }): string;
  why: string;
  /** Feed the driver from a battery that suits the motors. `now`: the volts they get today. */
  packFix(input: string, pack: string, now: number): string;
  /** The supply is an adjustable converter. */
  converterFix(converter: string, rated: Amount): string;
  fix(rated: Amount, now: number): string;
}

const V = (a: Amount) => `${about(Boolean(a.estimate))}${volts(a.value)} V`;

const en: MotorVoltageMessages = {
  what: ({ motors, volts: v, supply, driver, rated }) => {
    const many = motors.length > 1;
    const who = motors.length > 2 ? `${motors.length} motors` : joinList(motors);
    return `${who} ${many ? "get" : "gets"} ${V(v)} from ${supply}${driver ? ` through ${driver}` : ""}, but ${many ? "are" : "is"} rated for up to ${V(rated)}.`;
  },
  why: "A motor driver passes its supply on to the motor. That far over its rating, a motor overheats, wears out early and can burn out when it stalls.",
  packFix: (input, pack, now) => `Power ${input} from its own ${pack} and join the grounds, or use motors rated for ${volts(now)} V.`,
  converterFix: (converter, rated) => `Set ${converter} to ${volts(rated.value)} V, on its card and with its trimmer.`,
  fix: (rated, now) => `Run the motors from a supply of about ${volts(rated.value)} V, or use motors rated for ${volts(now)} V.`,
};

const zhV = (a: Amount) => `${a.estimate ? "约 " : ""}${volts(a.value)} V`;

const zh: MotorVoltageMessages = {
  what: ({ motors, volts: v, supply, driver, rated }) =>
    cn`${motors.length > 2 ? `${motors.length} 个电机` : zhs.list(motors)}${driver ? cn`经过${driver}` : ""}从${supply}得到 ${zhV(v)}，但额定电压最高只有 ${zhV(rated)}。`,
  why: "电机驱动会把它的电源电压传给电机。电压超出额定值这么多，电机会过热、提前磨损，堵转时还可能烧坏。",
  packFix: (input, pack, now) => cn`用单独的${pack}给${input}供电，并把地线连在一起，或者换用额定 ${volts(now)} V 的电机。`,
  converterFix: (converter, rated) => cn`把${converter}调到 ${volts(rated.value)} V：在它的卡片上设置，并转动模块上的电位器。`,
  fix: (rated, now) => cn`用约 ${volts(rated.value)} V 的电源给电机供电，或者换用额定 ${volts(now)} V 的电机。`,
};

export const motorVoltageMessages: Record<Lang, MotorVoltageMessages> = { en, zh };
