/**
 * Tool definitions are re-sent to the model on every turn. The SDK's
 * zod → JSON Schema conversion adds boilerplate the model gains nothing from:
 * a `$schema` URL and `additionalProperties: false` on every object (~80
 * characters per tool). Unknown arguments are dropped by zod on parse
 * anyway, so strip both from tools/list responses on their way out.
 *
 * It also writes a schema object used twice in one tool as a JSON pointer
 * ({"$ref": "#/properties/from"} for browser_drag's `to`). Not every client
 * resolves pointers — Codex passes them through to its model as is, others
 * reject or flatten them — so those are inlined: a few characters more, the
 * same shape everywhere.
 */
import type { Transport } from '@modelcontextprotocol/sdk/shared/transport.js';

export function stripSchemaNoise(schema: unknown): void {
  if (!schema || typeof schema !== 'object') return;
  if (Array.isArray(schema)) {
    for (const v of schema) stripSchemaNoise(v);
    return;
  }
  const o = schema as Record<string, unknown>;
  delete o.$schema;
  if (o.additionalProperties === false) delete o.additionalProperties;
  for (const v of Object.values(o)) stripSchemaNoise(v);
}

/** Replace local `"$ref": "#/…"` pointers with a copy of what they point at. */
export function inlineRefs(root: unknown): unknown {
  const resolve = (pointer: string): unknown => {
    let cur: unknown = root;
    for (const raw of pointer.replace(/^#\/?/, '').split('/').filter(Boolean)) {
      if (!cur || typeof cur !== 'object') return undefined;
      cur = (cur as Record<string, unknown>)[raw.replace(/~1/g, '/').replace(/~0/g, '~')];
    }
    return cur;
  };
  const walk = (node: unknown, depth: number): unknown => {
    // A self-referencing schema would recurse forever; leave it as written.
    if (depth > 32 || !node || typeof node !== 'object') return node;
    if (Array.isArray(node)) return node.map((n) => walk(n, depth + 1));
    const o = node as Record<string, unknown>;
    if (typeof o.$ref === 'string' && o.$ref.startsWith('#')) {
      const target = resolve(o.$ref);
      if (target && typeof target === 'object' && !Array.isArray(target)) {
        const { $ref: _ref, ...siblings } = o;
        void _ref;
        return walk({ ...structuredClone(target), ...siblings }, depth + 1);
      }
    }
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(o)) out[k] = walk(v, depth + 1);
    return out;
  };
  const inlined = walk(root, 0);
  if (inlined && typeof inlined === 'object' && !JSON.stringify(inlined).includes('"$ref"')) {
    delete (inlined as Record<string, unknown>).$defs;
    delete (inlined as Record<string, unknown>).definitions;
  }
  return inlined;
}

export function leanToolList<T extends Transport>(transport: T): T {
  const send = transport.send.bind(transport);
  transport.send = (message, options) => {
    const result = (message as { result?: { tools?: Array<{ inputSchema?: unknown }> } }).result;
    if (result && Array.isArray(result.tools)) {
      for (const t of result.tools) {
        t.inputSchema = inlineRefs(t.inputSchema);
        stripSchemaNoise(t.inputSchema);
      }
    }
    return send(message, options);
  };
  return transport;
}
