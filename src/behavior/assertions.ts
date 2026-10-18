import type { AssertionResult, BehaviorAssertion } from "./types";
import {
  firstSampleAtOrAfter,
  lastSampleAtOrBefore,
  sameSimulationTime,
} from "./time";

const displayTime = (time: number) => String(Number(time.toPrecision(6)));

/** The same sampled-window verdict is used by execution and archive validation. */
export function assessBehaviorAssertion(
  assertion: BehaviorAssertion,
  times: readonly number[],
  values: readonly number[] | undefined,
  stepSize: number,
  sampleCount = times.length,
): AssertionResult {
  const head = {
    id: assertion.id,
    name: assertion.name,
    ...(assertion.requirementId === undefined
      ? {}
      : { requirementId: assertion.requirementId }),
  };
  if (!assertion.blockId)
    return {
      ...head,
      status: "unassessed",
      message: "Assertion is not assigned to a block",
    };
  if (!values)
    return {
      ...head,
      status: "unassessed",
      message: `No recorded signal for the target of "${assertion.name}"`,
    };
  const recorded = Math.min(sampleCount, times.length, values.length);
  const first = firstSampleAtOrAfter(assertion.start, stepSize);
  const last = Math.min(
    lastSampleAtOrBefore(assertion.end, stepSize),
    recorded - 1,
  );
  let count = 0,
    observedMin = Infinity,
    observedMax = -Infinity,
    firstFailureTime: number | undefined;
  for (let index = first; index <= last; index++) {
    const value = values[index];
    if (!Number.isFinite(value))
      return {
        ...head,
        status: "unassessed",
        message: "The signal contains an invalid sample",
      };
    count++;
    observedMin = Math.min(observedMin, value);
    observedMax = Math.max(observedMax, value);
    if (
      firstFailureTime === undefined &&
      (value < assertion.min || value > assertion.max)
    )
      firstFailureTime = times[index];
  }
  if (firstFailureTime !== undefined)
    return {
      ...head,
      status: "failed",
      message: `Value left [${assertion.min}, ${assertion.max}] at t = ${displayTime(firstFailureTime)}`,
      firstFailureTime,
      observedMin,
      observedMax,
    };
  if (!recorded)
    return {
      ...head,
      status: "incomplete",
      message: "No samples recorded yet",
    };
  const reached = times[recorded - 1];
  if (reached < assertion.end && !sameSimulationTime(reached, assertion.end))
    return {
      ...head,
      status: "incomplete",
      message: `Run has reached t = ${displayTime(reached)}; the window ends at t = ${displayTime(assertion.end)}`,
    };
  if (!count)
    return {
      ...head,
      status: "incomplete",
      message: `No samples fall inside t = ${displayTime(assertion.start)} to t = ${displayTime(assertion.end)}`,
    };
  return {
    ...head,
    status: "passed",
    message: `Values stayed within [${assertion.min}, ${assertion.max}] over t = ${displayTime(assertion.start)} to t = ${displayTime(assertion.end)}`,
    observedMin,
    observedMax,
  };
}
