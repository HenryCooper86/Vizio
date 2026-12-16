// The words of rule 4's driver side (motors sharing a driver channel that
// together can draw more than it is rated to give, R212), per language.

import type { Lang } from "../lang";
import { about, cn, joinList, ma, sharedMessages, type Amount } from "./shared";

const zhs = sharedMessages.zh;

export type Shared = {
  driver: string;
  total: Amount;
  /** DC motors, whose worst draw is when they stall. A stepper's is whenever it is powered. */
  stalls: boolean;
};

export interface DriverChannelMessages {
  /** One channel is over. Two motors or fewer are named; more are counted. */
  what(s: Shared & { motors: string[]; outputs: [string, string] }): string;
  /** More than one channel is over: `total` is the worst one's. */
  whatEach(s: Shared & { outputs: [string, string][] }): string;
  why(driver: string, limit: Amount): string;
  /** The driver's other channel is free and can take them. */
  spareFix(motors: string[], outputs: [string, string], driver: string): string;
  /** `more`: they need more than one further driver. */
  secondFix(motors: string[], type: string, more: boolean, total: Amount): string;
}

const who = (motors: string[]) => (motors.length > 2 ? `these ${motors.length} motors` : joinList(motors));
const zhWho = (motors: string[]) => (motors.length > 2 ? `这 ${motors.length} 个电机` : zhs.list(motors));

const en: DriverChannelMessages = {
  what: ({ motors, driver, outputs, total, stalls }) =>
    `${motors.length > 2 ? `${motors.length} motors` : joinList(motors)} share ${driver}'s ${outputs.join("/")} and can draw up to ${about(Boolean(total.estimate))}${ma(total.value)} mA together${stalls ? " when they stall" : ""}, more than one channel can give.`,
  whatEach: ({ driver, outputs, total, stalls }) =>
    `Motors share ${driver}'s ${joinList(outputs.map((o) => o.join("/")))}, and can draw up to ${about(Boolean(total.estimate))}${ma(total.value)} mA from one channel${stalls ? " when they stall" : ""}, more than it can give.`,
  why: (driver, limit) =>
    `Each channel of ${driver} is rated for ${about(Boolean(limit.estimate))}${ma(limit.value)} mA, and drawing more may overheat it, shut it down or leave the motors weak.`,
  spareFix: (motors, outputs, driver) => `Move ${who(motors)} to ${joinList(outputs)}, the free channel on ${driver}.`,
  secondFix: (motors, type, more, total) =>
    `Drive ${who(motors)} from ${more ? `more ${type} boards` : `a second ${type}`}, or use a driver rated for at least ${about(Boolean(total.estimate))}${ma(total.value)} mA a channel.`,
};

const zh: DriverChannelMessages = {
  what: ({ motors, driver, outputs, total, stalls }) =>
    cn`${motors.length > 2 ? `${motors.length} 个电机` : zhs.list(motors)}共用${driver}的${outputs.join("/")}，${stalls ? "堵转时" : ""}加起来最多可能吸取${zhs.mA(total)}，超过了一个通道能提供的电流。`,
  whatEach: ({ driver, outputs, total, stalls }) =>
    cn`${driver}的${zhs.list(outputs.map((o) => o.join("/")))}都由多个电机共用，${stalls ? "堵转时" : ""}一个通道上最多可能吸取${zhs.mA(total)}，超过了它能提供的电流。`,
  why: (driver, limit) => cn`${driver}的每个通道额定电流为${zhs.mA(limit)}，吸取更多电流可能会让它过热或停止工作，或让电机无力。`,
  spareFix: (motors, outputs, driver) => cn`把${zhWho(motors)}改接到${zhs.list(outputs)}，也就是${driver}上空着的那个通道。`,
  secondFix: (motors, type, more, total) =>
    cn`${more ? "再用几个" : "再用一个"}${type}来驱动${zhWho(motors)}，或者换用每个通道至少能提供${zhs.mA(total)}的驱动。`,
};

export const driverChannelMessages: Record<Lang, DriverChannelMessages> = { en, zh };
