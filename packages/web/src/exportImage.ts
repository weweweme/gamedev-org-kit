import { getViewportForBounds, type Rect } from "@xyflow/react";

/**
 * Image export for the org chart (React Flow canvas) and the process view (plain HTML).
 * html-to-image is pinned to 1.11.11: later versions break React Flow exports. It is loaded on
 * the first export, not with the app.
 */
const renderer = () => import("html-to-image");

export type ImageFormat = "png" | "svg";

const PADDING = 40;
/** Interactive bits (collapse toggles, etc.) carry this class and are left out of images. */
const EXPORT_HIDE = "export-hide";

const keep = (node: HTMLElement) => !node.classList?.contains(EXPORT_HIDE);

/** Downloads via a Blob URL: large SVG data URLs are slow, and some browsers drop the name. */
async function download(dataUrl: string, fileName: string) {
  downloadBlob(await (await fetch(dataUrl)).blob(), fileName);
}

/** Downloads a blob under a file name. */
export function downloadBlob(blob: Blob, fileName: string) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.download = fileName;
  link.href = url;
  // Attached to the document so every browser honors the download name.
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/** Safe file name from a chart or process name. */
export const fileBase = (name: string) =>
  name
    .replace(/[\\/:*?"<>|]+/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 80) || "gamedev-org-kit";

/**
 * Renders all chart nodes (not just what is on screen) at full size, whatever the zoom.
 * `bounds` must come from React Flow's own getNodesBounds, which knows measured node sizes.
 */
export async function exportOrgChart(bounds: Rect, format: ImageFormat, name: string) {
  const viewport = document.querySelector<HTMLElement>(".react-flow__viewport");
  if (!viewport || bounds.width === 0) return;
  const width = Math.ceil(bounds.width + PADDING * 2);
  const height = Math.ceil(bounds.height + PADDING * 2);
  const { x, y, zoom } = getViewportForBounds(bounds, width, height, 1, 1, 0);
  const options = {
    backgroundColor: "#ffffff",
    width,
    height,
    filter: keep,
    style: {
      width: `${width}px`,
      height: `${height}px`,
      transform: `translate(${x}px, ${y}px) scale(${zoom})`,
    },
  };
  const { toPng, toSvg } = await renderer();
  const dataUrl =
    format === "png"
      ? await toPng(viewport, { ...options, pixelRatio: 2 })
      : await toSvg(viewport, options);
  await download(dataUrl, `${fileBase(name)}.${format}`);
}

/**
 * Renders an HTML element at its full scroll size. While capturing, the element gets the
 * `exporting` class so scrolled rows (like the phase cards) lay out in full.
 */
export async function exportElement(element: HTMLElement, format: ImageFormat, name: string) {
  element.classList.add("exporting");
  try {
    const width = element.scrollWidth;
    const height = element.scrollHeight;
    const options = {
      backgroundColor: "#f8fafc",
      width,
      height,
      filter: keep,
      style: { width: `${width}px`, height: `${height}px`, overflow: "visible" },
    };
    const { toPng, toSvg } = await renderer();
    const dataUrl =
      format === "png"
        ? await toPng(element, { ...options, pixelRatio: 2 })
        : await toSvg(element, options);
    await download(dataUrl, `${fileBase(name)}.${format}`);
  } finally {
    element.classList.remove("exporting");
  }
}
