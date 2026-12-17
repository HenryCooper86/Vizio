/** pdfjs-dist's version, defined by vite.config.ts: the folder its CMaps are served from. */
declare const __PDFJS_VERSION__: string;

declare module "mammoth/mammoth.browser.min.js" {
  const mammoth: {
    extractRawText(input: { arrayBuffer: ArrayBuffer }): Promise<{ value: string; messages: { type: string; message: string }[] }>;
  };
  export default mammoth;
}
