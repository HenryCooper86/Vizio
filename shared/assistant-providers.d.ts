export type ProviderSpec = {
  id: string;
  name: string;
  adapter: "openai" | "anthropic";
  baseUrl: string;
  baseUrls: readonly string[];
  models: readonly string[];
  modelList: boolean;
  help: string;
  docsUrl: string;
  requestOptions?: { reasoning_split: boolean };
};
export const PROVIDERS: readonly ProviderSpec[];
export function providerById(id: string): ProviderSpec | undefined;
