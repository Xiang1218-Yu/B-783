import JSZip from "jszip";
import MarkdownIt from "markdown-it";
import * as mammoth from "mammoth/mammoth.browser";
import { GlobalWorkerOptions, getDocument } from "pdfjs-dist";
import type { PDFDocumentProxy } from "pdfjs-dist/types/src/display/api";

export type DocumentKind = "pdf" | "docx" | "markdown" | "txt" | "unknown";

export type TextSize = "xs" | "sm" | "md" | "lg" | "xl";

export type TextStyle = {
  bold?: boolean;
  italic?: boolean;
  size?: TextSize;
};

export type TextRun = {
  text: string;
  style?: TextStyle;
};

export type BlockType =
  | "paragraph"
  | "heading"
  | "list"
  | "table"
  | "image"
  | "code"
  | "html"
  | "unknown";

export type Block = {
  id: string;
  type: BlockType;
  textRuns?: TextRun[];
  text?: string;
  html?: string;
  level?: number;
};

export type Page = {
  id: string;
  blocks: Block[];
  pageNumber?: number;
  width?: number;
  height?: number;
  textItems?: PdfTextItem[];
};

export type PdfTextItem = {
  id: string;
  text: string;
  x: number;
  y: number;
  fontSize: number;
  width: number;
  height: number;
  bounds: { x: number; y: number; width: number; height: number };
  transform: [number, number, number, number, number, number];
  bold?: boolean;
  italic?: boolean;
};

export type PdfMeta = {
  doc: PDFDocumentProxy;
  scale: number;
};

export type ParsedDocument = {
  kind: DocumentKind;
  name: string;
  pages: Page[];
  pdf?: PdfMeta;
  isLarge?: boolean;
};

export type ParseStage = "idle" | "loading" | "parsing" | "done";

export type ParseProgress = {
  stage: ParseStage;
  progress: number;
  message?: string;
};

export type ParseOptions = {
  onProgress?: (progress: ParseProgress) => void;
};

const markdownParser = new MarkdownIt({
  html: false,
  linkify: true,
  breaks: true,
});

const DEFAULT_PDF_SCALE = 1.4;
const TXT_LARGE_THRESHOLD = 50_000;
const DOCX_LARGE_THRESHOLD_BYTES = 2 * 1024 * 1024;
const TXT_BLOCKS_PER_PAGE = 40;
const HTML_NODES_PER_PAGE = 18;
const WORD_NS = "http://schemas.openxmlformats.org/wordprocessingml/2006/main";

GlobalWorkerOptions.workerSrc = new URL(
  "pdfjs-dist/build/pdf.worker.min.mjs",
  import.meta.url
).toString();

export const parseDocument = async (
  file: File,
  options: ParseOptions = {}
): Promise<ParsedDocument> => {
  const { onProgress } = options;
  const kind = detectDocumentKind(file);

  if (onProgress) {
    onProgress({ stage: "loading", progress: 0, message: "等待中" });
  }

  if (kind === "txt") {
    return parseTxt(file, onProgress);
  }

  if (kind === "markdown") {
    return parseMarkdown(file, onProgress);
  }

  if (kind === "pdf") {
    return parsePdf(file, onProgress);
  }

  if (kind === "docx") {
    return parseDocx(file, onProgress);
  }

  if (onProgress) {
    onProgress({ stage: "done", progress: 100, message: "暂无解析器" });
  }

  return {
    kind,
    name: file.name,
    pages: [],
  };
};

export const detectDocumentKind = (file: File): DocumentKind => {
  const name = file.name.toLowerCase();

  if (name.endsWith(".pdf")) {
    return "pdf";
  }

  if (name.endsWith(".docx")) {
    return "docx";
  }

  if (name.endsWith(".md") || name.endsWith(".markdown")) {
    return "markdown";
  }

  if (name.endsWith(".txt")) {
    return "txt";
  }

  return "unknown";
};

type PdfJsTextItem = {
  str: string;
  transform: number[];
  width: number;
  height: number;
  fontName: string;
};

type PdfJsTextContent = {
  items: Array<PdfJsTextItem | { type: string }>;
  styles: Record<string, { fontFamily?: string }>;
};

const parseTxt = async (
  file: File,
  onProgress?: (progress: ParseProgress) => void
): Promise<ParsedDocument> => {
  if (onProgress) {
    onProgress({ stage: "loading", progress: 10, message: "读取文件" });
  }

  const text = await file.text();
  const isLarge = text.length > TXT_LARGE_THRESHOLD;

  if (onProgress) {
    onProgress({ stage: "parsing", progress: 25, message: "解析文本" });
  }

  const lines = text.split(/\r?\n/);
  const pages: Page[] = [];
  let blocks: Block[] = [];
  let blockIndex = 0;
  let pageIndex = 0;
  const totalLines = lines.length || 1;

  const pushPage = () => {
    pages.push({
      id: `page-${pageIndex + 1}`,
      pageNumber: pageIndex + 1,
      blocks,
    });
    pageIndex += 1;
    blocks = [];
  };

  for (let i = 0; i < lines.length; i += 1) {
    const trimmed = lines[i].trimEnd();
    if (trimmed.length === 0) {
      continue;
    }

    blocks.push({
      id: `block-${blockIndex++}`,
      type: "paragraph",
      text: trimmed,
    });

    if (blocks.length >= TXT_BLOCKS_PER_PAGE) {
      pushPage();
    }

    if (onProgress && (isLarge ? i % 200 === 0 : i % 1000 === 0)) {
      const ratio = (i + 1) / totalLines;
      onProgress({
        stage: "parsing",
        progress: 25 + Math.round(ratio * 60),
        message: "解析文本",
      });
    }

    if (isLarge && i % 400 === 0) {
      await yieldToMain();
    }
  }

  if (blocks.length > 0 || pages.length === 0) {
    pushPage();
  }

  if (onProgress) {
    onProgress({ stage: "done", progress: 100, message: "TXT 已完成" });
  }

  return {
    kind: "txt",
    name: file.name,
    pages,
    isLarge,
  };
};

const parseMarkdown = async (
  file: File,
  onProgress?: (progress: ParseProgress) => void
): Promise<ParsedDocument> => {
  if (onProgress) {
    onProgress({ stage: "loading", progress: 10, message: "读取文件" });
  }

  const text = await file.text();
  const isLarge = text.length > TXT_LARGE_THRESHOLD;

  if (onProgress) {
    onProgress({ stage: "parsing", progress: 60, message: "渲染 Markdown" });
  }

  const html = markdownParser.render(text);
  const pages = await splitHtmlIntoPages(
    html,
    HTML_NODES_PER_PAGE,
    onProgress,
    isLarge,
    "分段 Markdown"
  );

  if (onProgress) {
    onProgress({ stage: "done", progress: 100, message: "Markdown 已完成" });
  }

  return {
    kind: "markdown",
    name: file.name,
    pages,
    isLarge,
  };
};

const parseDocx = async (
  file: File,
  onProgress?: (progress: ParseProgress) => void
): Promise<ParsedDocument> => {
  if (onProgress) {
    onProgress({ stage: "loading", progress: 10, message: "读取文件" });
  }

  const arrayBuffer = await file.arrayBuffer();
  const isLarge = file.size > DOCX_LARGE_THRESHOLD_BYTES;
  const pageBreakToken = "__DOCX_PAGE_BREAK__";
  const pageBreakAnchors = await extractDocxPageBreakAnchors(arrayBuffer);

  if (onProgress) {
    onProgress({ stage: "parsing", progress: 60, message: "解析 DOCX" });
  }

  const transformDocument = buildDocxPageBreakTransform(pageBreakToken);
  const docxOptions = {
    convertImage: mammoth.images.inline(async (image) => {
      const base64 = await image.read("base64");
      return {
        src: `data:${image.contentType};base64,${base64}`,
      };
    }),
    ...(transformDocument ? { transformDocument } : {}),
  };

  let html = "";

  try {
    const result = await mammoth.convertToHtml({ arrayBuffer }, docxOptions);
    html = result.value;
  } catch (error) {
    const result = await mammoth.convertToHtml({ arrayBuffer }, {
      convertImage: docxOptions.convertImage,
    });
    html = result.value;
  }

  if (pageBreakAnchors.length > 0) {
    html = insertDocxPageBreaksByAnchor(html, pageBreakAnchors);
  } else {
    html = injectDocxPageBreaks(html, pageBreakToken);
  }
  const pages = await splitHtmlIntoPages(
    html,
    HTML_NODES_PER_PAGE,
    onProgress,
    isLarge,
    "分段 DOCX"
  );

  if (onProgress) {
    onProgress({ stage: "done", progress: 100, message: "DOCX 已完成" });
  }

  return {
    kind: "docx",
    name: file.name,
    pages,
    isLarge,
  };
};

const splitHtmlIntoPages = async (
  html: string,
  nodesPerPage: number,
  onProgress?: (progress: ParseProgress) => void,
  isLarge?: boolean,
  message?: string
): Promise<Page[]> => {
  const parser = new DOMParser();
  const doc = parser.parseFromString(html, "text/html");
  const nodes = Array.from(doc.body.childNodes).filter((node) => {
    if (node.nodeType === Node.TEXT_NODE) {
      return Boolean(node.textContent && node.textContent.trim());
    }
    return true;
  });

  if (nodes.length === 0) {
    return [
      {
        id: "page-1",
        blocks: [
          {
            id: "block-0",
            type: "html",
            html: "",
          },
        ],
      },
    ];
  }

  const pages: Page[] = [];
  let pageIndex = 0;
  let nodeCount = 0;
  let processed = 0;
  let container = doc.createElement("div");

  const pushPage = (force: boolean) => {
    if (!force && container.childNodes.length === 0) {
      return;
    }

    pages.push({
      id: `page-${pageIndex + 1}`,
      pageNumber: pageIndex + 1,
      blocks: [
        {
          id: `block-${pageIndex}`,
          type: "html",
          html: container.innerHTML,
        },
      ],
    });
    pageIndex += 1;
    container = doc.createElement("div");
    nodeCount = 0;
  };

  for (const node of nodes) {
    processed += 1;

    if (isDocxPageBreakNode(node)) {
      pushPage(true);
    } else {
      container.appendChild(node.cloneNode(true));
      nodeCount += 1;
    }

    if (nodeCount >= nodesPerPage) {
      pushPage(false);
    }

    if (onProgress) {
      const ratio = Math.min(1, processed / nodes.length);
      onProgress({
        stage: "parsing",
        progress: 70 + Math.round(ratio * 20),
        message: message ?? "内容分段",
      });
    }

    if (isLarge && processed % (nodesPerPage * 2) === 0) {
      await yieldToMain();
    }
  }

  pushPage(pages.length === 0);

  return pages;
};

const parsePdf = async (
  file: File,
  onProgress?: (progress: ParseProgress) => void
): Promise<ParsedDocument> => {
  if (onProgress) {
    onProgress({ stage: "loading", progress: 5, message: "加载 PDF" });
  }

  const data = new Uint8Array(await file.arrayBuffer());
  const loadingTask = getDocument({ data });
  const pdfDoc = await loadingTask.promise;
  const totalPages = pdfDoc.numPages;
  const isLarge = totalPages > 20;
  const pages: Page[] = [];

  for (let pageNumber = 1; pageNumber <= totalPages; pageNumber += 1) {
    if (onProgress) {
      const progress = Math.round(10 + (pageNumber / totalPages) * 80);
      onProgress({
        stage: "parsing",
        progress,
        message: `解析第 ${pageNumber}/${totalPages} 页`,
      });
    }

    const page = await pdfDoc.getPage(pageNumber);
    const viewport = page.getViewport({ scale: DEFAULT_PDF_SCALE });
    const textContent = (await page.getTextContent()) as PdfJsTextContent;
    const textItems: PdfTextItem[] = [];
    let textIndex = 0;

    for (const item of textContent.items) {
      if (!isPdfTextItem(item)) {
        continue;
      }

      const {
        x,
        y,
        fontSize,
        width,
        height,
        bounds,
        transform,
        bold,
        italic,
      } = mapPdfTextItem(item, viewport.transform, textContent.styles);

      if (!item.str) {
        continue;
      }

      textItems.push({
        id: `page-${pageNumber}-text-${textIndex++}`,
        text: item.str,
        x,
        y,
        fontSize,
        width,
        height,
        bounds,
        transform,
        bold,
        italic,
      });
    }

    pages.push({
      id: `page-${pageNumber}`,
      pageNumber,
      blocks: [],
      width: viewport.width,
      height: viewport.height,
      textItems: dedupePdfTextItems(textItems),
    });

    if (isLarge && pageNumber % 2 === 0) {
      await yieldToMain();
    }
  }

  if (onProgress) {
    onProgress({ stage: "done", progress: 100, message: "PDF 已完成" });
  }

  return {
    kind: "pdf",
    name: file.name,
    pages,
    isLarge,
    pdf: {
      doc: pdfDoc as PDFDocumentProxy,
      scale: DEFAULT_PDF_SCALE,
    },
  };
};

const dedupePdfTextItems = (items: PdfTextItem[]) => {
  const result: PdfTextItem[] = [];
  const seen = new Set<string>();

  for (const item of items) {
    const key = [
      item.text,
      quantize(item.x, 1),
      quantize(item.y, 1),
      quantize(item.fontSize, 0.5),
    ].join("|");

    if (seen.has(key)) {
      continue;
    }

    seen.add(key);
    result.push(item);
  }

  return result;
};

const quantize = (value: number, step: number) => {
  if (!Number.isFinite(value) || step <= 0) {
    return value;
  }
  return Math.round(value / step) * step;
};

const isPdfTextItem = (
  item: PdfJsTextContent["items"][number]
): item is PdfJsTextItem => {
  return typeof (item as PdfJsTextItem).str === "string";
};

const mapPdfTextItem = (
  item: PdfJsTextItem,
  viewportTransform: number[],
  styles: PdfJsTextContent["styles"]
) => {
  const transform = multiplyTransforms(viewportTransform, item.transform);
  const fontSize = Math.hypot(transform[1], transform[3]);
  const width = Math.abs(item.width) || Math.max(1, item.str.length * 0.5);
  const height = Math.abs(item.height) || Math.max(1, fontSize);
  const bounds = computePdfTextBounds(transform, width, height);
  const fontName = styles[item.fontName]?.fontFamily ?? item.fontName;
  const normalized = fontName.toLowerCase();

  return {
    x: transform[4],
    y: transform[5],
    fontSize,
    width,
    height,
    bounds,
    transform,
    bold: normalized.includes("bold"),
    italic: normalized.includes("italic") || normalized.includes("oblique"),
  };
};

const multiplyTransforms = (
  m1: number[],
  m2: number[]
): [number, number, number, number, number, number] => {
  const [a1 = 1, b1 = 0, c1 = 0, d1 = 1, e1 = 0, f1 = 0] = m1;
  const [a2 = 1, b2 = 0, c2 = 0, d2 = 1, e2 = 0, f2 = 0] = m2;

  return [
    a1 * a2 + c1 * b2,
    b1 * a2 + d1 * b2,
    a1 * c2 + c1 * d2,
    b1 * c2 + d1 * d2,
    a1 * e2 + c1 * f2 + e1,
    b1 * e2 + d1 * f2 + f1,
  ];
};

const computePdfTextBounds = (
  transform: [number, number, number, number, number, number],
  width: number,
  height: number
) => {
  const points = [
    applyTransform(transform, 0, 0),
    applyTransform(transform, width, 0),
    applyTransform(transform, 0, height),
    applyTransform(transform, width, height),
  ];
  const xs = points.map((point) => point.x);
  const ys = points.map((point) => point.y);
  const minX = Math.min(...xs);
  const maxX = Math.max(...xs);
  const minY = Math.min(...ys);
  const maxY = Math.max(...ys);

  return {
    x: minX,
    y: minY,
    width: maxX - minX,
    height: maxY - minY,
  };
};

const applyTransform = (
  transform: [number, number, number, number, number, number],
  x: number,
  y: number
) => {
  return {
    x: transform[0] * x + transform[2] * y + transform[4],
    y: transform[1] * x + transform[3] * y + transform[5],
  };
};

const buildDocxPageBreakTransform = (token: string) => {
  const transforms = (mammoth as unknown as { transforms?: any }).transforms;
  if (!transforms) {
    return undefined;
  }

  const replaceBreaks = (children: any[]) => {
    let replaced = false;
    const nextChildren = children.flatMap((child) => {
      if (!child) {
        return [child];
      }

      if (child.type === "break") {
        const breakType = `${child.breakType ?? ""}`.toLowerCase();
        if (breakType === "page" || breakType === "pagebreak") {
          replaced = true;
          return [{ type: "text", value: token }];
        }
      }

      if (child.type === "pageBreak" || child.type === "page_break") {
        replaced = true;
        return [{ type: "text", value: token }];
      }

      if (child.type === "text") {
        const value = `${child.value ?? ""}`;
        if (value === "\f" || value === "\u000c") {
          replaced = true;
          return [{ type: "text", value: token }];
        }
      }

      return [child];
    });

    return { replaced, children: nextChildren };
  };

  const transformRun = (run: { children?: any[] }) => {
    if (!run.children) {
      return run;
    }

    const { replaced, children } = replaceBreaks(run.children);
    if (!replaced) {
      return run;
    }

    return {
      ...run,
      children,
    };
  };

  if (typeof transforms.paragraph === "function") {
    return transforms.paragraph(
      (paragraph: { children?: any[]; pageBreakBefore?: boolean; styleName?: string }) => {
        if (!paragraph.children) {
          return paragraph;
        }

        const { replaced, children } = replaceBreaks(paragraph.children);
        const styleName = `${paragraph.styleName ?? ""}`.toLowerCase();
        const shouldInsertBreak =
          replaced ||
          Boolean((paragraph as { pageBreakBefore?: boolean }).pageBreakBefore) ||
          styleName.includes("page break") ||
          styleName.includes("page-break");

        if (!shouldInsertBreak) {
          return paragraph;
        }

        return {
          ...paragraph,
          children: [{ type: "text", value: token }, ...children],
        };
      }
    );
  }

  if (typeof transforms.run === "function") {
    return transforms.run(transformRun);
  }

  return undefined;
};

const extractDocxPageBreakAnchors = async (
  arrayBuffer: ArrayBuffer
): Promise<string[]> => {
  try {
    const zip = await JSZip.loadAsync(arrayBuffer);
    const xmlFile = zip.file("word/document.xml");
    if (!xmlFile) {
      return [];
    }

    const xml = await xmlFile.async("string");
    const xmlDoc = new DOMParser().parseFromString(xml, "application/xml");
    const paragraphs = Array.from(
      xmlDoc.getElementsByTagNameNS(WORD_NS, "p")
    );
    const paragraphsText = paragraphs.map((paragraph) =>
      extractParagraphText(paragraph)
    );
    const anchors: string[] = [];

    paragraphs.forEach((paragraph, index) => {
      if (!paragraphHasPageBreak(paragraph)) {
        return;
      }

      for (let next = index + 1; next < paragraphs.length; next += 1) {
        const text = paragraphsText[next].trim();
        if (text.length > 0) {
          anchors.push(text);
          break;
        }
      }
    });

    return anchors;
  } catch (error) {
    return [];
  }
};

const insertDocxPageBreaksByAnchor = (
  html: string,
  anchors: string[]
) => {
  if (anchors.length === 0) {
    return html;
  }

  const parser = new DOMParser();
  const doc = parser.parseFromString(html, "text/html");
  const markers = collectDocxBlockMarkers(doc.body);
  const inserted = new Set<Element>();
  const normalizedTexts = markers.map((marker) =>
    normalizeDocxText(marker.element.textContent ?? "")
  );
  let searchStart = 0;

  for (const anchor of anchors) {
    const normalizedAnchor = normalizeDocxText(anchor);
    if (!normalizedAnchor) {
      continue;
    }

    const anchorKey =
      normalizedAnchor.length > 24
        ? normalizedAnchor.slice(0, 24)
        : normalizedAnchor;
    let targetIndex = -1;

    for (let i = searchStart; i < markers.length; i += 1) {
      if (normalizedTexts[i].includes(anchorKey)) {
        targetIndex = i;
        break;
      }
    }

    if (targetIndex === -1) {
      continue;
    }

    const target = markers[targetIndex].topLevel;
    if (target && !inserted.has(target)) {
      const breakElement = createDocxPageBreakElement(doc);
      if (isEmptyBlock(target)) {
        target.replaceWith(breakElement);
      } else {
        target.insertAdjacentElement("beforebegin", breakElement);
      }
      inserted.add(target);
    }

    searchStart = targetIndex + 1;
  }

  return doc.body.innerHTML;
};

const injectDocxPageBreaks = (html: string, token: string) => {
  const normalized = html
    .replace(/\f/g, token)
    .replace(/&#x0C;|&#12;|&#x0c;/g, token);

  if (!normalized.includes(token)) {
    return normalized;
  }

  const parser = new DOMParser();
  const doc = parser.parseFromString(normalized, "text/html");
  const elements = Array.from(doc.body.querySelectorAll("*"));

  for (const element of elements) {
    if (!element.textContent || !element.textContent.includes(token)) {
      continue;
    }

    const cleaned = element.textContent.replace(token, "").trim();
    if (cleaned.length === 0) {
      element.replaceWith(createDocxPageBreakElement(doc));
    } else {
      element.textContent = element.textContent.replaceAll(token, "");
    }
  }

  return doc.body.innerHTML;
};

type DocxBlockMarker = {
  element: Element;
  topLevel: Element;
};

const collectDocxBlockMarkers = (root: HTMLElement): DocxBlockMarker[] => {
  const selector =
    "p, h1, h2, h3, h4, h5, h6, li, table, pre, blockquote";
  const elements = Array.from(root.querySelectorAll(selector));

  return elements.map((element) => ({
    element,
    topLevel: getTopLevelAncestor(element, root),
  }));
};

const getTopLevelAncestor = (element: Element, root: HTMLElement) => {
  let current: Element = element;

  while (current.parentElement && current.parentElement !== root) {
    current = current.parentElement;
  }

  return current;
};

const extractParagraphText = (paragraph: Element) => {
  const texts = Array.from(paragraph.getElementsByTagNameNS(WORD_NS, "t"));
  return texts.map((node) => node.textContent ?? "").join("");
};

const paragraphHasPageBreak = (paragraph: Element) => {
  const breaks = Array.from(paragraph.getElementsByTagNameNS(WORD_NS, "br"));
  return breaks.some((br) => {
    const breakType =
      br.getAttributeNS(WORD_NS, "type") ||
      br.getAttribute("w:type") ||
      br.getAttribute("type");
    return breakType === "page";
  });
};

const normalizeDocxText = (text: string) =>
  text.replace(/\s+/g, "").replace(/\u00a0/g, "").trim();

const isEmptyBlock = (element: Element) => {
  if (element.querySelector("img, table, ul, ol")) {
    return false;
  }

  const text = element.textContent?.replace(/\s+/g, "").trim() ?? "";
  return text.length === 0;
};

const createDocxPageBreakElement = (doc: Document) => {
  const marker = doc.createElement("div");
  marker.className = "docx-page-break";
  marker.setAttribute("data-page-break", "true");
  return marker;
};

const isDocxPageBreakNode = (node: Node) => {
  if (node.nodeType !== Node.ELEMENT_NODE) {
    return false;
  }

  const element = node as HTMLElement;
  if (element.classList.contains("docx-page-break")) {
    return true;
  }

  if (element.getAttribute("data-page-break") === "true") {
    return true;
  }

  const style = (element.getAttribute("style") ?? "").toLowerCase();
  if (
    style.includes("page-break-before") ||
    style.includes("page-break-after") ||
    style.includes("break-before") ||
    style.includes("break-after")
  ) {
    return true;
  }

  return false;
};

const yieldToMain = (): Promise<void> =>
  new Promise((resolve) => {
    setTimeout(resolve, 0);
  });
