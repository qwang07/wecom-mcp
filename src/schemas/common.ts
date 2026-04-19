import { z } from "zod";
import { xorRefinement } from "../util/validators";

export const WeComBaseResponseSchema = z
  .object({
    errcode: z.number(),
    errmsg: z.string(),
  })
  .passthrough();
export type WeComBaseResponse = z.infer<typeof WeComBaseResponseSchema>;

export const LangTextSchema = z.object({
  text: z.string(),
  lang: z.enum(["zh_CN", "en"]),
});
export type LangText = z.infer<typeof LangTextSchema>;

export const PaginationInputSchema = z.object({
  offset: z.number().int().min(0).optional(),
  limit: z.number().int().positive().optional(),
});
export type PaginationInput = z.infer<typeof PaginationInputSchema>;

export const XorDocidFormidSchema = z
  .object({
    docid: z.string().optional(),
    formid: z.string().optional(),
  })
  .superRefine(xorRefinement(["docid", "formid"]));
export type XorDocidFormid = z.infer<typeof XorDocidFormidSchema>;

export const UserOrTmpExternalUseridSchema = z
  .object({
    userid: z.string().optional(),
    tmp_external_userid: z.string().optional(),
  })
  .superRefine(xorRefinement(["userid", "tmp_external_userid"]));
export type UserOrTmpExternalUserid = z.infer<typeof UserOrTmpExternalUseridSchema>;
