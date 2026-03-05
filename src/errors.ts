const TOKEN_EXPIRED_CODES = new Set([40014, 42001]);

export class WeComApiError extends Error {
  readonly errcode: number;
  readonly errmsg: string;

  constructor(errcode: number, errmsg: string) {
    super(`WeCom API error ${errcode}: ${errmsg}`);
    this.errcode = errcode;
    this.errmsg = errmsg;
  }

  get isTokenExpired(): boolean {
    return TOKEN_EXPIRED_CODES.has(this.errcode);
  }
}

type McpToolResult = {
  isError?: true;
  content: Array<{ type: "text"; text: string }>;
};

export function formatMcpError(err: unknown): McpToolResult {
  const message = err instanceof Error ? err.message : String(err);
  return {
    isError: true,
    content: [{ type: "text", text: message }],
  };
}

export function formatMcpResult(data: unknown): McpToolResult {
  return {
    content: [{ type: "text", text: JSON.stringify(data, null, 2) }],
  };
}

export function wrapToolHandler<T>(
  fn: (args: T) => Promise<unknown>,
  formatResult?: (result: unknown, args: T) => string,
): (args: T) => Promise<McpToolResult> {
  return async (args: T) => {
    try {
      const result = await fn(args);
      const text = formatResult
        ? formatResult(result, args)
        : JSON.stringify(result, null, 2);
      return { content: [{ type: "text", text }] };
    } catch (err) {
      return formatMcpError(err);
    }
  };
}
