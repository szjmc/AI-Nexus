// Local document reader. The WeakMap never keeps a discarded File alive;
// re-selecting another file with the same name cannot reuse earlier text.
const complete = new WeakMap<File, string>();
const MAX_FILE = 10 * 1024 * 1024;
const MAX_TEXT = 1_000_000;
const MAX_PAGES = 300;

function checkText(length: number) {
  if (length > MAX_TEXT)
    throw Error("提取内容超过 100 万字符，请按章节拆分文件");
}

async function loadPdf() {
  const api = await import("pdfjs-dist/legacy/build/pdf.mjs");
  api.GlobalWorkerOptions.workerSrc = new URL(
    "pdfjs-dist/build/pdf.worker.min.mjs",
    import.meta.url,
  ).toString();
  // Reuse the live worker, so parsing another document does not need to
  // download a new JS entry point if the browser goes offline.
  const worker = new api.PDFWorker();
  await worker.promise;
  return { api, worker };
}
let pdfReady: ReturnType<typeof loadPdf> | undefined;
function pdfEngine() {
  return (pdfReady ??= loadPdf().catch((e) => {
    pdfReady = undefined;
    throw e;
  }));
}
const wordEngine = () => import("mammoth");
export async function warmFiles() {
  await Promise.all([pdfEngine(), wordEngine()]);
}

async function pdfText(file: File, signal: AbortSignal) {
  const { api, worker } = await pdfEngine();
  signal.throwIfAborted();
  const data = new Uint8Array(await file.arrayBuffer());
  signal.throwIfAborted();
  const task = api.getDocument({
    data,
    worker,
    useWorkerFetch: false,
    useWasm: false,
    disableFontFace: true,
  });
  let closing: Promise<void> | undefined;
  const close = () => {
    closing ??= task.destroy().catch(() => {});
  };
  signal.addEventListener("abort", close, { once: true });
  try {
    const pdf = await task.promise;
    if (pdf.numPages > MAX_PAGES) throw Error("PDF 超过 300 页，请拆分后导入");
    const lines: string[] = [];
    let length = 0;
    for (let n = 1; n <= pdf.numPages; n++) {
      signal.throwIfAborted();
      const page = await pdf.getPage(n);
      try {
        const stream = page.streamTextContent().getReader();
        const parts: string[] = [];
        while (true) {
          signal.throwIfAborted();
          const { done, value } = await stream.read();
          if (done) break;
          for (const item of value.items) {
            if (!("str" in item)) continue;
            length += item.str.length + 1;
            checkText(length);
            parts.push(item.str, item.hasEOL ? "\n" : " ");
          }
        }
        const text = parts.join("").trim();
        if (text) lines.push("## 第 " + n + " 页\n" + text);
      } finally {
        page.cleanup();
      }
    }
    return lines.join("\n\n");
  } finally {
    signal.removeEventListener("abort", close);
    close();
    await closing;
  }
}

// Check the DOCX central directory before decompression. Reject oversized,
// encrypted, malformed or ZIP64 archives instead of trying to expand them.
function inspectArchive(buf: ArrayBuffer) {
  const view = new DataView(buf);
  const invalid = () => Error("DOCX 结构不受支持，请另存为未加密的 .docx 文件");
  let offset = view.byteLength - 22;
  const start = Math.max(0, offset - 65535);
  while (offset >= start && view.getUint32(offset, true) !== 0x06054b50)
    offset--;
  if (offset < start) throw invalid();
  const count = view.getUint16(offset + 10, true);
  if (!count || count > 2000) throw invalid();
  let position = view.getUint32(offset + 16, true),
    total = 0;
  for (let i = 0; i < count; i++) {
    if (
      position + 46 > offset ||
      view.getUint32(position, true) !== 0x02014b50 ||
      view.getUint16(position + 8, true) & 1
    )
      throw invalid();
    total += view.getUint32(position + 24, true);
    if (total > 40 * 1024 * 1024)
      throw Error("DOCX 解压后超过 40 MiB，请拆分或移除大图");
    position +=
      46 +
      view.getUint16(position + 28, true) +
      view.getUint16(position + 30, true) +
      view.getUint16(position + 32, true);
  }
}
async function wordText(file: File, signal: AbortSignal) {
  const word = await wordEngine();
  const arrayBuffer = await file.arrayBuffer();
  signal.throwIfAborted();
  inspectArchive(arrayBuffer);
  const result = await word.extractRawText({ arrayBuffer });
  return result.value;
}
async function plainText(file: File, signal: AbortSignal) {
  const decoder = new TextDecoder("utf-8", { fatal: true });
  let text = "";
  // Incremental UTF-8 decoding also handles multi-byte characters split
  // between two Blob slices.
  const piece = 64 * 1024;
  for (let pos = 0; pos < file.size; pos += piece) {
    signal.throwIfAborted();
    const part = await file.slice(pos, pos + piece).arrayBuffer();
    try {
      text += decoder.decode(part, { stream: pos + piece < file.size });
    } catch {
      throw Error("无法读取文本，请使用 UTF-8 编码");
    }
    checkText(text.length);
  }
  if (text.includes("\0")) throw Error("文件含二进制内容，请上传 UTF-8 文本");
  return text;
}

export async function readDocument(
  file: File,
  signal: AbortSignal,
): Promise<string> {
  signal.throwIfAborted();
  if (!file.size) throw Error("上传文件为空");
  if (file.size > MAX_FILE) throw Error("浏览器导入上限为 10 MiB，请拆分文件");
  const ext = file.name.split(".").pop()?.toLowerCase();
  if (
    !ext ||
    !["pdf", "docx", "md", "markdown", "txt", "csv", "json", "jsonl"].includes(
      ext,
    )
  )
    throw Error("支持 PDF、DOCX、Markdown、TXT、CSV、JSON 和 JSONL");
  const cached = complete.get(file);
  if (cached !== undefined) return cached;
  const parse = ext === "pdf" ? pdfText : ext === "docx" ? wordText : plainText;
  try {
    const raw = await parse(file, signal);
    signal.throwIfAborted();
    checkText(raw.length);
    const text = raw.replace(/\r\n?/g, "\n");
    if (!text.trim()) throw Error("文件中没有可提取文本。扫描件需要另行 OCR。");
    complete.set(file, text);
    return text;
  } catch (e) {
    signal.throwIfAborted();
    throw e;
  }
}
