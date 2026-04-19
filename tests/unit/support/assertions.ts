import { expect } from "bun:test";
import type { McpToolResult } from "../../../src/errors";
import { USER_PRIVACY_FIELDS } from "../../../src/util/privacy";

export type ToolHandler = (args: unknown) => Promise<McpToolResult> | McpToolResult;

export function assertMcpSuccess<T = unknown>(
  result: McpToolResult,
  predicate?: (data: T) => void,
): void {
  expect(result.isError).toBeUndefined();
  expect(result.content[0]?.type).toBe("text");
  if (predicate) predicate(JSON.parse(result.content[0]!.text) as T);
}

export function assertMcpError(result: McpToolResult, expectedCode?: number): void {
  expect(result.isError).toBe(true);
  if (expectedCode !== undefined) {
    expect(result.content[0]?.text).toContain(String(expectedCode));
  }
}

export function assertNoPrivacyFields(user: object): void {
  for (const field of USER_PRIVACY_FIELDS) {
    expect(field in user).toBe(false);
  }
}

export async function assertZodRejection(
  handler: ToolHandler,
  args: unknown,
  fieldName?: string,
): Promise<void> {
  const result = await handler(args);
  assertMcpError(result);
  if (fieldName) expect(result.content[0]?.text).toContain(fieldName);
}
