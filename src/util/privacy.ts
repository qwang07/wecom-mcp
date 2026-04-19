export const USER_PRIVACY_FIELDS = [
  "mobile",
  "email",
  "biz_mail",
  "avatar",
  "thumb_avatar",
  "gender",
  "qr_code",
  "address",
  "position",
  "telephone",
  "alias",
  "extattr",
  "external_position",
  "external_profile",
] as const;

export type UserPrivacyField = (typeof USER_PRIVACY_FIELDS)[number];

export function stripUserPrivacy<T extends object>(
  user: T
): Omit<T, UserPrivacyField> {
  const out: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(user)) {
    if ((USER_PRIVACY_FIELDS as readonly string[]).includes(key)) continue;
    out[key] = value;
  }
  return out as Omit<T, UserPrivacyField>;
}

export function stripUserListPrivacy<T extends object>(
  users: T[]
): Array<Omit<T, UserPrivacyField>> {
  return users.map(stripUserPrivacy);
}
