import type { ApprovalApi } from "../../../src/modules/approval/api/approval";
import type { TemplateApi } from "../../../src/modules/approval/api/template";

const notMocked = async (): Promise<never> => {
  throw new Error("Approval API method not mocked for this test");
};
const unmocked = notMocked as unknown;

export function stubTemplateApi(overrides: Partial<TemplateApi>): TemplateApi {
  return {
    createTemplate: unmocked as TemplateApi["createTemplate"],
    updateTemplate: unmocked as TemplateApi["updateTemplate"],
    getTemplateDetail: unmocked as TemplateApi["getTemplateDetail"],
    ...overrides,
  };
}

export function stubApprovalApi(overrides: Partial<ApprovalApi>): ApprovalApi {
  return {
    applyEvent: unmocked as ApprovalApi["applyEvent"],
    getApprovalDetail: unmocked as ApprovalApi["getApprovalDetail"],
    getApprovalInfo: unmocked as ApprovalApi["getApprovalInfo"],
    ...overrides,
  };
}

export {
  getRegisteredTool,
  makeServer,
  type ToolView,
} from "./drive-test-helpers";
