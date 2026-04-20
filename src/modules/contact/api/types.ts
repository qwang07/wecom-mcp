import { z } from "zod";
import type { WeComBaseResponse } from "../../../api/types";
export type { WeComBaseResponse };

// --- Department ---

export const DepartmentSchema = z.object({
  id: z.number(),
  name: z.string(),
  name_en: z.string(),
  department_leader: z.array(z.string()),
  parentid: z.number(),
  order: z.number(),
});
export type Department = z.infer<typeof DepartmentSchema>;

// --- User ---

// status: 1=activated, 2=disabled, 4=not_activated, 5=left
export const UserStatusSchema = z.union([
  z.literal(1),
  z.literal(2),
  z.literal(4),
  z.literal(5),
]);
export type UserStatus = z.infer<typeof UserStatusSchema>;

// Note: schema is passthrough. WeCom API may return privacy-sensitive fields
// (mobile, email, avatar, etc.); the tool handler applies stripUserPrivacy
// (src/util/privacy.ts) before returning to the MCP caller. Keeping passthrough
// here lets raw parse-then-strip flow cleanly; the returned Omit<User, privacy>
// shape is produced by the privacy helper, not by this schema.
export const UserSchema = z
  .object({
    userid: z.string(),
    name: z.string(),
    department: z.array(z.number()),
    order: z.array(z.number()),
    is_leader_in_dept: z.array(z.number()),
    direct_leader: z.array(z.string()),
    main_department: z.number().optional(),
    status: UserStatusSchema,
  })
  .passthrough();
export type User = z.infer<typeof UserSchema>;

// --- Request / response shapes ---

export interface ContactListDepartmentsRequest {
  id?: number;
}
export interface ContactListDepartmentsResponse extends WeComBaseResponse {
  department: Department[];
}

export interface ContactListUsersRequest {
  department_id: number;
}
export interface ContactListUsersResponse extends WeComBaseResponse {
  userlist: User[];
}

export interface ContactGetUserRequest {
  userid: string;
}
// Response shape: WeComBaseResponse envelope + User fields (flat, not nested).
export type ContactGetUserResponse = WeComBaseResponse & User;
