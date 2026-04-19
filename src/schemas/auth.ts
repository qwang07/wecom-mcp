import { z } from "zod";
import { xorRefinement } from "../util/validators";

export const AuthInfoSchema = z
  .object({
    type: z.union([z.literal(1), z.literal(2)]),
    userid: z.string().optional(),
    departmentid: z.number().int().nonnegative().optional(),
    auth: z.number().int(),
  })
  .superRefine(xorRefinement(["userid", "departmentid"]));
export type AuthInfo = z.infer<typeof AuthInfoSchema>;

export const SpaceAclDelEntrySchema = z
  .object({
    type: z.union([z.literal(1), z.literal(2)]),
    userid: z.string().optional(),
    departmentid: z.number().int().nonnegative().optional(),
  })
  .superRefine(xorRefinement(["userid", "departmentid"]));
export type SpaceAclDelEntry = z.infer<typeof SpaceAclDelEntrySchema>;

export const FileAclEntrySchema = z.object({
  type: z.union([z.literal(1), z.literal(2)]),
  userid: z.string().min(1),
  departmentid: z.number().int().nonnegative().optional(),
  auth: z.literal(1),
});
export type FileAclEntry = z.infer<typeof FileAclEntrySchema>;

export const FileAclDelEntrySchema = z.object({
  type: z.union([z.literal(1), z.literal(2)]),
  userid: z.string().min(1),
  departmentid: z.number().int().nonnegative().optional(),
});
export type FileAclDelEntry = z.infer<typeof FileAclDelEntrySchema>;

export const DocAuthSchema = z.union([z.literal(1), z.literal(2), z.literal(7)]);
export type DocAuth = z.infer<typeof DocAuthSchema>;

export const DocCorpAuthSchema = z.union([z.literal(1), z.literal(2)]);
export type DocCorpAuth = z.infer<typeof DocCorpAuthSchema>;

export const DocMemberEntrySchema = z
  .object({
    type: z.literal(1),
    userid: z.string().optional(),
    tmp_external_userid: z.string().optional(),
    auth: DocAuthSchema,
  })
  .superRefine(xorRefinement(["userid", "tmp_external_userid"]));
export type DocMemberEntry = z.infer<typeof DocMemberEntrySchema>;

export const DocDeptAuthEntrySchema = z.object({
  type: z.literal(2),
  departmentid: z.number().int().nonnegative(),
  auth: DocCorpAuthSchema,
});
export type DocDeptAuthEntry = z.infer<typeof DocDeptAuthEntrySchema>;
