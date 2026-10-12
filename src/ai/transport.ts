import { providerById } from "../../shared/assistant-providers.js";
import { validBase, type RequestSettings } from "./settings";
const MAX_RESPONSE = 2 * 1024 * 1024;
export function validateConnection(
  settings: RequestSettings,
  needsModel = true,
) {
  if (
    location.protocol !== "https:" &&
    !(
      location.protocol === "http:" &&
      ["localhost", "127.0.0.1", "[::1]"].includes(location.hostname)
    )
  )
    throw Error("Open Vizio over HTTPS before connecting an AI provider.");
  const provider = providerById(settings.provider);
  if (!provider) throw Error("Choose a supported provider.");
  if (!validBase(settings.baseUrl))
    throw Error(
      "Enter a valid HTTPS Base URL without credentials, query or fragment.",
    );
  if (
    needsModel &&
    (!settings.model.trim() ||
      settings.model.length > 200 ||
      /\s/.test(settings.model.trim()))
  )
    throw Error("Enter a model ID in assistant settings.");
  if (!/^[\x21-\x7e]{1,4096}$/.test(settings.apiKey.trim()))
    throw Error("Enter an API key in assistant settings.");
  return provider;
}
export async function relayJSON(
  settings: RequestSettings,
  signal: AbortSignal,
  body?: unknown,
): Promise<unknown> {
  const provider = validateConnection(settings, body !== undefined);
  signal.throwIfAborted();
  const encoded = body === undefined ? undefined : JSON.stringify(body);
  if (encoded && new TextEncoder().encode(encoded).byteLength > 1_000_000)
    throw Error(
      "This concept is too large for assistant context. Try a smaller concept.",
    );
  const controller = new AbortController(),
    abort = () => controller.abort();
  signal.addEventListener("abort", abort, { once: true });
  let timedOut = false;
  const timer = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, 100_000);
  try {
    const key = settings.apiKey.trim();
    const response = await fetch(
      body === undefined ? "/api/ai/models" : "/api/ai",
      {
        method: body === undefined ? "GET" : "POST",
        credentials: "same-origin",
        redirect: "error",
        signal: controller.signal,
        headers: {
          "Content-Type": "application/json",
          "x-vizio-client": "1",
          "x-vizio-provider": settings.provider,
          "x-vizio-base-url": settings.baseUrl.replace(/\/+$/, ""),
          ...(provider.adapter === "anthropic"
            ? { "x-api-key": key, "anthropic-version": "2023-06-01" }
            : { Authorization: `Bearer ${key}` }),
        },
        ...(encoded === undefined ? {} : { body: encoded }),
      },
    );
    controller.signal.throwIfAborted();
    if (response.redirected) {
      await response.body?.cancel();
      throw Error(
        "The assistant service redirected this request. Check the Base URL.",
      );
    }
    if (!response.ok) {
      await response.body?.cancel();
      const detail = [401, 403].includes(response.status)
        ? "Check the API key and provider access."
        : response.status === 429
          ? "The provider rate or usage limit was reached. Try again later."
          : response.status === 400
            ? "Check the Base URL and model ID supports tool calling with this provider."
            : "Check the AI service and try again.";
      throw Error(`Assistant request failed (${response.status}). ${detail}`);
    }
    if (!response.headers.get("content-type")?.includes("application/json"))
      throw Error(
        "The assistant service returned an unexpected response. Check that the AI service is running.",
      );
    if (!response.body)
      throw Error("The assistant returned an empty response.");
    const reader = response.body.getReader(),
      decoder = new TextDecoder();
    let size = 0,
      text = "";
    const cancel = () => {
      void reader.cancel().catch(() => {});
    };
    controller.signal.addEventListener("abort", cancel, { once: true });
    try {
      while (true) {
        controller.signal.throwIfAborted();
        const chunk = await reader.read();
        controller.signal.throwIfAborted();
        if (chunk.done) break;
        size += chunk.value.byteLength;
        if (size > MAX_RESPONSE)
          throw Error(
            "The assistant response was too large. Try a smaller request.",
          );
        text += decoder.decode(chunk.value, { stream: true });
      }
      text += decoder.decode();
      try {
        return JSON.parse(text);
      } catch {
        throw Error("The assistant returned invalid JSON. Try again.");
      }
    } finally {
      controller.signal.removeEventListener("abort", cancel);
      await reader.cancel().catch(() => {});
      reader.releaseLock();
    }
  } catch (error) {
    if (timedOut)
      throw Error("The assistant took too long. Try a smaller request.");
    if (signal.aborted)
      throw new DOMException("Request stopped.", "AbortError");
    if (error instanceof TypeError)
      throw Error(
        "Could not reach the assistant service. Check your connection and try again.",
      );
    throw error;
  } finally {
    clearTimeout(timer);
    signal.removeEventListener("abort", abort);
  }
}
