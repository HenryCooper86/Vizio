// Vite imports the PDF worker as a local asset URL, never as main-thread code.
declare module "pdfjs-dist/build/pdf.worker.min.mjs?url" {
  const workerUrl: string;
  export default workerUrl;
}
