import { z } from "zod";
import { providerById } from "../../shared/assistant-providers.js";
import type { RequestSettings } from "./settings";
import { relayJSON } from "./transport";
export async function listModels(
  settings: RequestSettings,
  signal: AbortSignal,
): Promise<string[]> {
  if (!providerById(settings.provider)?.modelList)
    throw Error("Enter a model ID manually for this provider.");
  const data = await relayJSON(settings, signal);
  const parsed = z
    .object({
      data: z
        .array(
          z.object({
            id: z
              .string()
              .min(1)
              .max(200)
              .refine((id) => !/[\s\u0000-\u001f\u007f]/.test(id)),
          }),
        )
        .max(20_000),
    })
    .safeParse(data);
  if (!parsed.success)
    throw Error(
      "The provider returned an invalid model list. Enter a model ID manually.",
    );
  return [...new Set(parsed.data.data.map((m) => m.id))].slice(0, 1000);
}
const parameters = {
  type: "object",
  properties: {},
  additionalProperties: false,
};
const probeTool = {
  name: "ping",
  description: "Reply with pong.",
  input_schema: parameters,
};
export async function testConnection(
  settings: RequestSettings,
  signal: AbortSignal,
): Promise<{ tools: boolean }> {
  const anthropic = providerById(settings.provider)?.adapter === "anthropic";
  const data = await relayJSON(settings, signal, {
    model: settings.model.trim(),
    max_tokens: 256,
    stream: false,
    messages: [
      {
        role: "user",
        content: "Call the ping tool once with an empty object.",
      },
    ],
    ...providerById(settings.provider)?.requestOptions,
    tools: anthropic
      ? [probeTool]
      : [
          {
            type: "function",
            function: {
              name: "ping",
              description: probeTool.description,
              parameters,
            },
          },
        ],
    ...(anthropic ? {} : { tool_choice: "auto" }),
  });
  const bad = () => {
    throw Error(
      "The provider returned an incomplete or invalid tool probe. Choose another model or retry.",
    );
  };
  if (anthropic) {
    const parsed = z
      .object({
        stop_reason: z.enum(["end_turn", "tool_use"]),
        content: z
          .array(
            z.union([
              z.object({
                type: z.literal("text"),
                text: z.string().max(100_000),
              }),
              z.object({
                type: z.literal("tool_use"),
                name: z.literal("ping"),
                input: z.object({}).strict(),
              }),
              z.object({ type: z.enum(["thinking", "redacted_thinking"]) }),
            ]),
          )
          .max(20),
      })
      .safeParse(data);
    if (!parsed.success) return bad();
    const calls = parsed.data.content.filter((c) => c.type === "tool_use");
    if (
      calls.length > 1 ||
      (calls.length === 1) !== (parsed.data.stop_reason === "tool_use")
    )
      return bad();
    if (
      !calls.length &&
      !parsed.data.content.some((c) => c.type === "text" && c.text.trim())
    )
      return bad();
    return { tools: calls.length === 1 };
  }
  const parsed = z
    .object({
      choices: z
        .array(
          z.object({
            finish_reason: z.enum(["stop", "tool_calls"]),
            message: z.object({
              content: z.string().max(100_000).nullable().optional(),
              refusal: z.string().nullable().optional(),
              tool_calls: z
                .array(
                  z.object({
                    type: z.literal("function"),
                    function: z.object({
                      name: z.literal("ping"),
                      arguments: z.string().max(200),
                    }),
                  }),
                )
                .max(1)
                .nullable()
                .optional(),
            }),
          }),
        )
        .length(1),
    })
    .safeParse(data);
  if (!parsed.success) return bad();
  const { message, finish_reason } = parsed.data.choices[0],
    call = message.tool_calls?.[0];
  if (message.refusal || !!call !== (finish_reason === "tool_calls"))
    return bad();
  if (call) {
    try {
      z.object({}).strict().parse(JSON.parse(call.function.arguments));
    } catch {
      return bad();
    }
  } else if (!message.content?.trim()) return bad();
  return { tools: !!call };
}
