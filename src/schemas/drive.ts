import { z } from "zod";

export const FileTypeSchema = z.union([
  z.literal(1),
  z.literal(2),
  z.literal(3),
  z.literal(4),
  z.literal(5),
  z.literal(6),
]);
export type FileType = z.infer<typeof FileTypeSchema>;

export const FileCreateTypeSchema = z.union([z.literal(1), z.literal(3), z.literal(4)]);
export type FileCreateType = z.infer<typeof FileCreateTypeSchema>;

export const FileStatusSchema = z.union([z.literal(1), z.literal(2)]);
export type FileStatus = z.infer<typeof FileStatusSchema>;

export const FileSortTypeSchema = z.union([
  z.literal(1),
  z.literal(2),
  z.literal(3),
  z.literal(4),
  z.literal(5),
  z.literal(6),
]);
export type FileSortType = z.infer<typeof FileSortTypeSchema>;

export const FileAuthScopeSchema = z.union([
  z.literal(1),
  z.literal(2),
  z.literal(3),
  z.literal(4),
  z.literal(5),
]);
export type FileAuthScope = z.infer<typeof FileAuthScopeSchema>;

export const ShareUrlAuthSchema = z.union([
  z.literal(1),
  z.literal(2),
  z.literal(4),
  z.literal(5),
  z.literal(200),
]);
export type ShareUrlAuth = z.infer<typeof ShareUrlAuthSchema>;

export const SpaceSecureSettingSchema = z.object({
  enable_watermark: z.boolean(),
  add_member_only_admin: z.boolean(),
  enable_share_url: z.boolean(),
  share_url_no_approve: z.boolean(),
  share_url_no_approve_default_auth: ShareUrlAuthSchema,
  enable_share_external: z.boolean(),
  enable_share_external_admin: z.boolean(),
  enable_space_add_external_member: z.boolean(),
  enable_space_add_external_member_admin: z.boolean(),
  enable_confidential_mode: z.boolean(),
  default_file_scope: z.union([z.literal(1), z.literal(2)]),
  create_file_only_admin: z.boolean(),
});
export type SpaceSecureSetting = z.infer<typeof SpaceSecureSettingSchema>;
