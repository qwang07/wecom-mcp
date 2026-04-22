#!/usr/bin/env bun
/**
 * Step 2 live smoke — read-only calls against real WeCom.
 *
 * Contact is the only module whose read-only API surface is self-contained
 * (needs a department_id which defaults to root). Drive / Approval / Doc
 * read APIs all need a pre-existing spaceid / template_id / docid — those
 * are covered in Step 3 after the caller provides or agrees to create one.
 *
 * Requires .env with WECOM_CORP_ID / WECOM_CORP_SECRET / WECOM_ADMIN_USERID.
 * Optional: TEST_DEPARTMENT_ID (defaults to 1 = root).
 */
import { loadConfig } from "../src/config";
import { createTokenManager } from "../src/auth/token-manager";
import { CONTACT_BASE_URL, createApiClient } from "../src/api/client";
import { createDepartmentApi } from "../src/modules/contact/api/department";
import { createUserApi } from "../src/modules/contact/api/user";
import { WeComApiError } from "../src/errors";

const config = loadConfig();
const tm = createTokenManager(config);
const contactClient = createApiClient(tm, { baseUrl: CONTACT_BASE_URL });

const TEST_DEPT = Number(process.env.TEST_DEPARTMENT_ID ?? "1");

type StepResult = { name: string; ok: boolean; detail: string };
const results: StepResult[] = [];

async function step(name: string, fn: () => Promise<string>): Promise<void> {
  try {
    const detail = await fn();
    results.push({ name, ok: true, detail });
    console.log(`  ✓ ${name}: ${detail}`);
  } catch (err) {
    const msg =
      err instanceof WeComApiError
        ? `WeComApiError ${err.errcode}: ${err.errmsg}`
        : err instanceof Error
          ? err.message
          : String(err);
    results.push({ name, ok: false, detail: msg });
    console.error(`  ✗ ${name}: ${msg}`);
  }
}

console.log(`[live-smoke] corp=${config.corpId}, admin=${config.adminUserid}, dept=${TEST_DEPT}\n`);

// --- CONTACT module ---
console.log("CONTACT:");
const departmentApi = createDepartmentApi(contactClient);
const userApi = createUserApi(contactClient);

await step("listDepartments(root)", async () => {
  const res = await departmentApi.listDepartments({ id: TEST_DEPT });
  const names = res.department.map((d) => `${d.id}:${d.name}`).slice(0, 3).join(", ");
  return `${res.department.length} depts [${names}${res.department.length > 3 ? "..." : ""}]`;
});

await step(`listUsers(dept=${TEST_DEPT})`, async () => {
  const res = await userApi.listUsers({
    department_id: TEST_DEPT,
    fetch_child: 1,
  });
  return `${res.userlist?.length ?? 0} users`;
});

if (config.adminUserid) {
  await step(`getUser(${config.adminUserid})`, async () => {
    const res = await userApi.getUser({ userid: config.adminUserid! });
    return `userid=${res.userid}, name=${res.name ?? "(hidden)"}`;
  });
}

// --- Summary ---
console.log("\n=== Summary ===");
const passed = results.filter((r) => r.ok).length;
const failed = results.length - passed;
console.log(`${passed} passed, ${failed} failed out of ${results.length}`);
if (failed > 0) {
  console.log("\nNext: inspect failures above. Once Contact is green, Step 3");
  console.log("exercises Drive/Doc/Approval — needs a test space + template + doc.");
  process.exit(1);
}
console.log("\nContact module connectivity ✓.");
console.log("Step 3 next (Drive/Doc/Approval) needs either:");
console.log("  (a) Pre-existing TEST_SPACEID / TEST_DOCID / TEST_APPROVAL_TEMPLATE_ID, OR");
console.log("  (b) Permission to create a throwaway space/doc/template for the test run.");
