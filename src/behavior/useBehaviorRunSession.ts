import { useCallback, useEffect, useRef, useState } from "react";
import { createBehaviorSimulation } from "./engine";
import type {
  BehaviorModel,
  BehaviorRequirement,
  BehaviorRun,
  BehaviorSimulation,
} from "./types";

export type BehaviorRunStatus =
  "idle" | "running" | "paused" | "completed" | "failed";

/** Wall-clock budget for one synchronous stepping slice, so a run never
 * blocks painting; slices are rescheduled through the task queue. */
const SLICE_BUDGET_MS = 12;
/** Throttle for mid-run result snapshots — `result()` is not free, so it is
 * only pulled when the display actually needs a fresher trace. */
const PUSH_INTERVAL_MS = 180;

/**
 * Owns the live simulation session for exactly one (model, scenario,
 * requirements) combination. Every asynchronous continuation — stepping
 * slices, result pushes — carries a generation number that is bumped when the
 * inputs change, the session is reset, or the owner unmounts, so stale
 * results can never attach to another model.
 */
export function useBehaviorRunSession(
  model: BehaviorModel | null,
  scenarioId: string | null,
  requirements: BehaviorRequirement[],
): BehaviorRunSession {
  const [status, setStatus] = useState<BehaviorRunStatus>("idle");
  const [run, setRun] = useState<BehaviorRun | null>(null);
  const [failure, setFailure] = useState<string | null>(null);
  const sessionRef = useRef<BehaviorSimulation | null>(null);
  const statusRef = useRef<BehaviorRunStatus>("idle");
  const genRef = useRef(0);
  const timerRef = useRef<number | null>(null);
  const lastPushRef = useRef(0);
  const modelRef = useRef(model);
  const scenarioRef = useRef(scenarioId);
  const requirementsRef = useRef(requirements);
  const sliceRef = useRef<(gen: number) => void>(() => {});

  const applyStatus = useCallback((next: BehaviorRunStatus) => {
    statusRef.current = next;
    setStatus(next);
  }, []);

  const clearTimer = useCallback(() => {
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }
  }, []);

  const hardReset = useCallback(() => {
    genRef.current++;
    clearTimer();
    sessionRef.current = null;
    applyStatus("idle");
    setRun(null);
    setFailure(null);
  }, [applyStatus, clearTimer]);

  // Ownership: an in-flight session is aborted the moment any of its inputs
  // is a different object (model edit, scenario switch, project swap).
  useEffect(() => {
    const changed =
      modelRef.current !== model ||
      scenarioRef.current !== scenarioId ||
      requirementsRef.current !== requirements;
    const ownerChanged =
      modelRef.current?.id !== model?.id || scenarioRef.current !== scenarioId;
    modelRef.current = model;
    scenarioRef.current = scenarioId;
    requirementsRef.current = requirements;
    if (
      changed &&
      (ownerChanged ||
        statusRef.current === "running" ||
        statusRef.current === "paused")
    )
      hardReset();
  }, [model, scenarioId, requirements, hardReset]);

  // Unmount ownership: pending slices must not touch state afterwards.
  useEffect(
    () => () => {
      genRef.current++;
      clearTimer();
    },
    [clearTimer],
  );

  const pushResult = useCallback((force: boolean) => {
    const session = sessionRef.current;
    if (!session) return;
    const now = performance.now();
    if (!force && now - lastPushRef.current < PUSH_INTERVAL_MS) return;
    lastPushRef.current = now;
    try {
      setRun(session.result());
    } catch {
      // Mid-flight snapshots are a display optimization; the next slice or
      // the final pull retries.
    }
  }, []);

  const failSession = useCallback(
    (session: BehaviorSimulation, error: unknown) => {
      genRef.current++;
      sessionRef.current = null;
      clearTimer();
      setFailure(
        error instanceof Error
          ? error.message
          : "The simulation stopped before completing.",
      );
      try {
        setRun(session.result());
      } catch {
        setRun(null);
      }
      applyStatus("failed");
    },
    [applyStatus, clearTimer],
  );

  sliceRef.current = (gen: number) => {
    timerRef.current = null;
    const session = sessionRef.current;
    if (!session || gen !== genRef.current || statusRef.current !== "running")
      return;
    const started = performance.now();
    // Failures surface as a stalled session (step() records the error and
    // stops advancing) or, defensively, as a throw; both end the run.
    let stalled = false;
    try {
      while (
        !session.completed &&
        performance.now() - started < SLICE_BUDGET_MS
      ) {
        const before = session.time;
        session.step(64);
        if (!session.completed && session.time === before) {
          stalled = true;
          break;
        }
      }
    } catch (error) {
      failSession(session, error);
      return;
    }
    if (session.completed || stalled) {
      sessionRef.current = null;
      genRef.current++;
      lastPushRef.current = 0;
      try {
        const final = session.result();
        setRun(final);
        if (final.error) {
          setFailure(final.error);
          applyStatus("failed");
        } else applyStatus("completed");
      } catch (error) {
        failSession(session, error);
      }
      return;
    }
    pushResult(false);
    timerRef.current = window.setTimeout(() => sliceRef.current(gen), 0);
  };

  const createSession = useCallback((): BehaviorSimulation | null => {
    if (!model) return null;
    try {
      return createBehaviorSimulation(
        model,
        scenarioId ?? undefined,
        requirementsRef.current,
      );
    } catch (error) {
      sessionRef.current = null;
      setFailure(
        error instanceof Error
          ? error.message
          : "The model could not start simulating.",
      );
      applyStatus("failed");
      return null;
    }
  }, [model, scenarioId, applyStatus]);

  const startOrResume = useCallback(() => {
    if (!model || statusRef.current === "running") return;
    if (statusRef.current === "paused" && sessionRef.current) {
      applyStatus("running");
      const gen = genRef.current;
      lastPushRef.current = 0;
      timerRef.current = window.setTimeout(() => sliceRef.current(gen), 0);
      return;
    }
    genRef.current++;
    clearTimer();
    const session = createSession();
    if (!session) return;
    sessionRef.current = session;
    setFailure(null);
    applyStatus("running");
    lastPushRef.current = 0;
    pushResult(true);
    const gen = genRef.current;
    timerRef.current = window.setTimeout(() => sliceRef.current(gen), 0);
  }, [model, createSession, clearTimer, applyStatus, pushResult]);

  const pause = useCallback(() => {
    if (statusRef.current !== "running") return;
    genRef.current++;
    clearTimer();
    applyStatus("paused");
    pushResult(true);
  }, [clearTimer, applyStatus, pushResult]);

  const stepOnce = useCallback(() => {
    if (
      !model ||
      statusRef.current === "running" ||
      statusRef.current === "completed"
    )
      return;
    let session = sessionRef.current;
    if (!session) {
      genRef.current++;
      clearTimer();
      session = createSession();
      if (!session) return;
      sessionRef.current = session;
      setFailure(null);
    }
    try {
      if (!session.completed) session.step(1);
    } catch (error) {
      failSession(session, error);
      return;
    }
    lastPushRef.current = 0;
    try {
      const snapshot = session.result();
      setRun(snapshot);
      if (snapshot.error) {
        sessionRef.current = null;
        setFailure(snapshot.error);
        applyStatus("failed");
      } else if (session.completed) {
        sessionRef.current = null;
        applyStatus("completed");
      } else applyStatus("paused");
    } catch (error) {
      failSession(session, error);
    }
  }, [model, createSession, clearTimer, failSession, applyStatus]);

  return {
    status,
    run,
    failure,
    /** True while a session owns the model — authoring must be locked. */
    active: status === "running" || status === "paused",
    startOrResume,
    pause,
    stepOnce,
    reset: hardReset,
  };
}

export type BehaviorRunSession = {
  status: BehaviorRunStatus;
  run: BehaviorRun | null;
  failure: string | null;
  /** True while a session owns the model — authoring must be locked. */
  active: boolean;
  startOrResume: () => void;
  pause: () => void;
  stepOnce: () => void;
  reset: () => void;
};
