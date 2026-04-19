/**
 * Batch chunking utility for WeCom API endpoints with per-call size limits.
 * See docs/specs.md §2.8.2.
 */

/**
 * Split an array into chunks of at most `size` elements each.
 * Preserves element order. Does not mutate the input.
 *
 * @throws when `size` is not a positive integer (≥ 1).
 */
export function chunkBatch<T>(items: readonly T[], size: number): T[][] {
  if (!Number.isInteger(size) || size < 1) {
    throw new RangeError(`chunkBatch: size must be a positive integer, got ${size}`);
  }
  const chunks: T[][] = [];
  for (let i = 0; i < items.length; i += size) {
    chunks.push(items.slice(i, i + size));
  }
  return chunks;
}

/**
 * Documented per-endpoint batch limits. Keys match the endpoint / operation
 * names referenced throughout §4 of docs/specs.md. Values are either:
 *   - a positive integer = documented hard cap
 *   - undefined = WeCom docs do not specify a cap (clients should not assume one)
 *
 * Callers apply `chunkBatch(items, BATCH_LIMITS.<name>)` where a numeric cap
 * exists; where `undefined`, callers may still chunk defensively but there is
 * no spec-mandated size.
 */
export const BATCH_LIMITS = {
  approvalApplyEvent: 1,        // Not batch-capable (one instance per call)
  recordAdd: 500,               // Soft cap recommended by WeCom; hard cap not documented
  recordUpdate: 500,
  recordDelete: 500,
  fieldAdd: 150,                // Total fields per sheet ≤ 150 — not strictly a per-call cap
  getFormAnswer: 100,
  driveFileDelete: undefined,   // No explicit cap documented
  driveFileMove: undefined,     // No explicit cap documented
  docFieldGroupUpdate: 100,
  docMemberUpdate: 100,
  docEditContent: 30,           // Atomic batch; see §4.4 doc_edit_content
  docEditSheet: 5,              // Sequential-stop-on-fail; see §4.4 doc_edit_sheet
} as const;
