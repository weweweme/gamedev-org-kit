import type { Org } from "@gamedev-org-kit/schema";

/**
 * Share links: the whole chart goes in the URL fragment (#share=...), compressed, so it never
 * reaches a server. Format: "1." + base64url(deflate-raw(JSON)). The prefix is a version.
 */

export const SHARE_PARAM = "share";
/** Fragment parameter for a shared plan bundle (#plan=...). */
export const PLAN_SHARE_PARAM = "plan";
const VERSION = "1";

/** True when any node lists people. */
export function hasPeople(org: Org): boolean {
  const walk = (nodes: Org["nodes"]): boolean =>
    nodes.some((node) => (node.people?.length ?? 0) > 0 || walk(node.children ?? []));
  return walk(org.nodes);
}

/** A copy without people on any node. */
export function stripPeople(org: Org): Org {
  const strip = (nodes: Org["nodes"]): Org["nodes"] =>
    nodes.map(({ people: _people, children, ...node }) =>
      children ? { ...node, children: strip(children) } : node,
    );
  return { ...org, nodes: strip(org.nodes) };
}

async function pipe(bytes: Uint8Array, stream: CompressionStream | DecompressionStream) {
  const output = new Blob([bytes.buffer as ArrayBuffer]).stream().pipeThrough(stream);
  return new Uint8Array(await new Response(output).arrayBuffer());
}

function toBase64Url(bytes: Uint8Array): string {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function fromBase64Url(text: string): Uint8Array {
  const base64 = text.replace(/-/g, "+").replace(/_/g, "/");
  const binary = atob(base64 + "=".repeat((4 - (base64.length % 4)) % 4));
  return Uint8Array.from(binary, (char) => char.charCodeAt(0));
}

export async function encodeShare(org: Org): Promise<string> {
  return encodeShareData(org);
}

/** Encodes any JSON value in the share token format (used for org charts and plans). */
export async function encodeShareData(data: unknown): Promise<string> {
  const json = new TextEncoder().encode(JSON.stringify(data));
  return `${VERSION}.${toBase64Url(await pipe(json, new CompressionStream("deflate-raw")))}`;
}

/** Decodes a share token to plain data. Validate the result before trusting it as an Org. */
export async function decodeShare(token: string): Promise<unknown> {
  const dot = token.indexOf(".");
  if (dot < 0 || token.slice(0, dot) !== VERSION) {
    throw new Error("Unsupported share link version");
  }
  const bytes = await pipe(
    fromBase64Url(token.slice(dot + 1)),
    new DecompressionStream("deflate-raw"),
  );
  return JSON.parse(new TextDecoder().decode(bytes));
}

/** The share token in a URL fragment like "#share=1.abc", if any. */
export function shareTokenFromHash(hash: string, param = SHARE_PARAM): string | undefined {
  const params = new URLSearchParams(hash.replace(/^#/, ""));
  return params.get(param) ?? undefined;
}
