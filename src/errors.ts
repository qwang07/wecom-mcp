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

export function formatMcpError(err: unknown): {
  isError: true;
  content: Array<{ type: "text"; text: string }>;
} {
  const message = err instanceof Error ? err.message : String(err);
  return {
    isError: true,
    content: [{ type: "text", text: message }],
  };
}
