// Small task playbooks for the assistant (R213, after Schematica's
// src/ai/skills.js): chosen by the maker in the panel's Skill picker, or
// matched from the words of their message on Automatic, and also offered to
// the model through the read_skill tool. Model-facing, so English in both
// interface languages; `match` reads English and Chinese.

export type SkillId = "build" | "fix" | "review" | "code" | "part" | "power" | "wire" | "explain";
export type Skill = { id: SkillId; name: string; match: RegExp; instructions: string };

export const SKILLS: readonly Skill[] = [
  {
    id: "build",
    name: "Build from a description",
    match: /\b(build|make me|create|put together|design (a|an|me))\b|搭建|做一个|帮我做|造一个/i,
    instructions: [
      "Build what the maker described from Vizio's catalog.",
      "Use the board already in the design; if there is none, pick one board that fits and say why. Find each part with search_parts by what it does, then get_part for each type you will place, and for the board.",
      "Place every part in one apply_edits batch with a ref each (add_part, near the board).",
      "Then wire each part with connect_for_me, one part at a time; it wires power, ground and signals from Vizio's own pin data and adds a level shifter, supply or driver when one is needed. Use connect operations only for what connect_for_me left, and only between pins get_part listed.",
      "Call run_checks at the end and fix what your changes caused. Say what you assumed (the board, a supply) and what is left.",
    ].join("\n"),
  },
  {
    id: "fix",
    name: "Fix warnings",
    match: /\b(fix|fixes|repair|solve|resolve)\b|修复|修正|解决/i,
    instructions: [
      "Fix the warnings the maker asked about (all of them when they named none). Read each warning's fix and make the smallest change that does it.",
      "Never delete or disconnect the maker's parts or wires to clear a warning unless that warning's own fix says to. Deleting a part is not fixing its warning.",
      "If a fix needs a part the catalog doesn't have, a choice only the maker can make, or a fact you don't have, change nothing for that warning and say what is needed.",
      "Call run_checks after your edits. Say which warnings are fixed, which remain and why, and any new one your change raised.",
    ].join("\n"),
  },
  {
    id: "review",
    name: "Review my wiring",
    match: /\b(review|audit|check (my|the)|look over|is (this|it|my .+) (ok|right|correct|safe))\b|审查|检查一下|看看.*(对|行)|帮我看/i,
    instructions: [
      "Review only: do not call apply_edits or connect_for_me unless the maker asks for changes.",
      "Call run_checks and get_design. Go through power (supplies, grounds, the power budget), logic levels, each part's required pins and the board's pin choices, most serious first.",
      "Name the parts and pins as printed. Separate what Vizio's checks report from your own observations, and say when something needs a meter or the datasheet to confirm. A clean check is not a test on real hardware.",
    ].join("\n"),
  },
  {
    id: "code",
    name: "Write code",
    match: /\b(code|program|sketch|script|firmware|arduino|micropython|python)\b|代码|程序|编程|固件/i,
    instructions: [
      "Start from Vizio's own code so pin numbers come from the design: starter_program for a whole first program, pin_setup_code for the pins alone. Build on what they return; never retype pin numbers from memory.",
      "If starter_program leaves a part out, say why it gave. Keep the code short and commented for a beginner, in the board's language (Arduino C++, MicroPython or Python).",
      "Mention that the Console tab runs the board's code against simulated parts.",
      "Do not change the design unless asked.",
    ].join("\n"),
  },
  {
    id: "part",
    name: "Make a part from a datasheet",
    match: /\b(datasheet|data sheet|make (a|my own) part|own part|custom part|new part)\b|数据手册|规格书|自制元件|新建元件/i,
    instructions: [
      "Make one of the maker's own parts with make_part, only from the attached document (or what the maker typed). Cite the document's filename.",
      "Name each pin exactly as the document prints it. Give a figure (volts, milliamps, logic level) only where the document gives it, and leave every other figure out: blank, never a guess or a typical value from memory.",
      "Use the closest of the seven pin kinds; a pin no kind describes honestly is left out and the description says so.",
      "Search the catalog first: if Vizio already has the part, use it instead and say so.",
      "Afterwards say that an own part's figures are hand-entered estimates the maker must check against the datasheet before trusting a warning about it.",
    ].join("\n"),
  },
  {
    id: "power",
    name: "Plan the power",
    match: /\b(power|battery|batteries|supply|supplies|regulator|voltage|runtime|lipo)\b|电源|供电|电池|稳压|电压|续航/i,
    instructions: [
      "Plan how the design is powered. Read the power budget in the design text and call run_checks.",
      "Motors and servos run from a battery or supply that can give their peak current, never from a board's 5V pin; every supply's ground joins the board's ground. A regulator's input range and output current come from get_part.",
      "Pick supplies and regulators from the catalog (search_parts) and wire their inputs with connect operations or connect_for_me on the loads. Check again and say the expected runtime where Vizio gives one.",
    ].join("\n"),
  },
  {
    id: "wire",
    name: "Wire a part",
    match: /\b(wire|wiring|connect|hook up|hookup)\b|接线|连线|连接|接上/i,
    instructions: [
      "Wire the part the maker named, else the selected part, else ask which one.",
      "Call connect_for_me for it: it plans every wire from Vizio's pin data and the checks, and adds a level shifter, supply or driver when needed. Report each pin it left and why.",
      "Only if the maker wants a different pin, use connect and disconnect operations, naming pins get_part lists. Run the checks after.",
    ].join("\n"),
  },
  {
    id: "explain",
    name: "Explain my design",
    match: /\b(explain|what does|how does|why|teach|understand|describe)\b|解释|说明|讲解|为什么|怎么回事|是什么/i,
    instructions: [
      "Explain the design in plain words for a beginner: what each part does, how power reaches it, what each signal wire carries, and what each warning means.",
      "Do not change the design. Use the parts' names and pin labels as printed. Keep it short.",
    ].join("\n"),
  },
];

export const SKILL_IDS: readonly SkillId[] = SKILLS.map((s) => s.id);
export const isSkillId = (v: unknown): v is SkillId => typeof v === "string" && (SKILL_IDS as readonly string[]).includes(v);

/** The skills for a message: the one the maker picked, or on "auto" every skill its words match. */
export function selectSkills(text: string, explicit: SkillId | "auto"): Skill[] {
  if (explicit !== "auto") return SKILLS.filter((s) => s.id === explicit);
  return SKILLS.filter((s) => s.match.test(text));
}

/** The chosen skills' guidance for the system prompt, or "" when none applies. */
export function skillInstructions(text: string, explicit: SkillId | "auto"): string {
  return selectSkills(text, explicit)
    .map((s) => `Skill: ${s.name}\n${s.instructions}`)
    .join("\n\n");
}

/** One line naming every skill, for the stable system prompt and read_skill's description. */
export const skillCatalogue = (): string => SKILLS.map((s) => `${s.id} (${s.name})`).join("; ");
