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

export interface WeComErrorInfo {
  message: string;
  suggestion?: string;
}

export const WECOM_ERROR_CATALOG: Record<number, WeComErrorInfo> = {
  // Token lifecycle (auto-handled by ApiClient retry)
  40014: {
    message: "Invalid access_token",
    suggestion: "Token manager will auto-refresh; if persistent, verify corp secret",
  },
  42001: {
    message: "Access_token expired",
    suggestion: "Token manager will auto-refresh",
  },

  // Deprecated parameters (Drive)
  40203: {
    message: "Deprecated parameter in request (likely top-level userid)",
    suggestion: "Remove userid from request — identity is inferred from access_token",
  },

  // Contact (6xxxx range)
  60011: {
    message: "Caller has no permission to access the requested object (user/department)",
    suggestion: "Verify the department/user is within the app's visible scope in admin console",
  },
  60111: {
    message: "userid not found, or outside the caller's visible scope",
    suggestion: "Check the userid spelling; verify the user is in the app's visible scope",
  },

  // Approval (301xxx range)
  301025: {
    message: "Invalid request parameter",
    suggestion: "Check required fields, enum values, and shape against the template",
  },
  301026: {
    message: "Internal error fetching approval data",
    suggestion: "Transient — retry. If persistent, escalate to WeCom support",
  },
  301055: {
    message: "No approval app permission, or submitter/target outside visible scope",
    suggestion: "Verify app is in '审批-可调用接口的应用'; verify submitter is in visible scope",
  },
  301056: {
    message: "Approval app is disabled",
    suggestion: "Re-enable the approval app in the admin console",
  },
  301057: {
    message: "Internal error during approval submission",
    suggestion: "Transient — retry. If persistent, reduce apply_data payload or escalate",
  },
  301079: {
    message: "Attendance time conflicts with existing approval",
    suggestion:
      "Query existing Vacation/Attendance instances for the same user and adjust the time range",
  },
  301086: {
    message: "Approval control parameter error",
    suggestion: "Review the failing control's `config` shape against §4.2 per-control spec",
  },
  301087: {
    message: "Enterprise template count exceeds limit",
    suggestion: "Delete unused templates from the admin console before creating new ones",
  },
  301088: {
    message: "App lacks approval permission",
    suggestion: "Grant approval permission to the app in the admin console",
  },
  301112: {
    message: "Time range too wide for batch query",
    suggestion: "Narrow the range (≤31 days) and retry",
  },
  301115: {
    message: "Template has a custom print format; cannot be modified via API",
    suggestion: "Edit the template in the admin console, or remove the custom print format first",
  },

  // Drive (640xxx range)
  640016: {
    message: "Watermark setting not supported for this account tier",
    suggestion:
      "enable_watermark is a Professional-edition feature; skip this setting for Standard accounts",
  },

  // Generic
  [-1]: {
    message: "Unknown WeCom internal error",
    suggestion: "Transient — retry once. If persistent, report the full errmsg to WeCom support",
  },
  620004: {
    message: "Server internal error",
    suggestion: "Transient — retry. If persistent, escalate",
  },
};

export type McpToolResult = {
  isError?: true;
  content: Array<{ type: "text"; text: string }>;
};

export function formatMcpError(err: unknown): McpToolResult {
  if (err instanceof WeComApiError) {
    const entry = WECOM_ERROR_CATALOG[err.errcode];
    if (entry) {
      const base = `${err.errmsg} (errcode=${err.errcode}): ${entry.message}`;
      const text = entry.suggestion ? `${base}. Suggestion: ${entry.suggestion}` : base;
      return { isError: true, content: [{ type: "text", text }] };
    }
    return { isError: true, content: [{ type: "text", text: err.message }] };
  }
  const message = err instanceof Error ? err.message : String(err);
  return { isError: true, content: [{ type: "text", text: message }] };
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
