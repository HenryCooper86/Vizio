// Quadrature decoding for the KY-040 rotary encoder, the one copy of the
// table. CLK and DT are "90 degrees out of phase" (the part's description,
// from Last Minute Engineers' guide). One detent is one full cycle of the two
// signals. Which way is positive is a convention; this one is the common one in
// encoder code: turning clockwise, CLK changes first.
//
// A state is (CLK << 1) | DT. Resting, both are high (the module pulls them
// up), state 3. One clockwise detent walks 3 -> 1 -> 0 -> 2 -> 3, one
// counter-clockwise detent 3 -> 2 -> 0 -> 1 -> 3.

export type Quadrature = { clk: 0 | 1; dt: 0 | 1 };

/** The states after each of a detent's four steps, clockwise (+1) and counter-clockwise (-1). */
export const QUADRATURE_STEPS: Readonly<Record<1 | -1, readonly Quadrature[]>> = {
  1: [{ clk: 0, dt: 1 }, { clk: 0, dt: 0 }, { clk: 1, dt: 0 }, { clk: 1, dt: 1 }],
  [-1]: [{ clk: 1, dt: 0 }, { clk: 0, dt: 0 }, { clk: 0, dt: 1 }, { clk: 1, dt: 1 }],
};

/** At rest both lines are high. */
export const QUADRATURE_REST: Quadrature = { clk: 1, dt: 1 };

/**
 * How far the knob moved, in quarter detents, for a change from one state to
 * another: index (previous << 2) | next. Zero for no change and for a skipped
 * state, which is an error a decoder cannot tell the direction of.
 */
export const QUADRATURE_TABLE: readonly number[] = (() => {
  const t = new Array<number>(16).fill(0);
  const code = (q: Quadrature) => (q.clk << 1) | q.dt;
  for (const dir of [1, -1] as const) {
    let prev = code(QUADRATURE_REST);
    for (const q of QUADRATURE_STEPS[dir]) {
      t[(prev << 2) | code(q)] = dir;
      prev = code(q);
    }
  }
  return t;
})();

/** Quarter detents in one detent. */
export const STEPS_PER_DETENT = 4;

/** The table as the C initialiser / Python tuple body: "0, -1, ...". */
export const quadratureTableText = (): string => QUADRATURE_TABLE.join(", ");
