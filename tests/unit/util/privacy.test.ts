import { describe, expect, test } from "bun:test";
import {
  USER_PRIVACY_FIELDS,
  stripUserListPrivacy,
  stripUserPrivacy,
} from "../../../src/util/privacy";

const fullUser = {
  userid: "u1",
  name: "Alice",
  department: [1, 2],
  mobile: "13800000000",
  email: "a@example.com",
  biz_mail: "a@biz.example.com",
  avatar: "http://a.png",
  thumb_avatar: "http://t.png",
  gender: "1",
  qr_code: "http://q.png",
  address: "somewhere",
  position: "engineer",
  telephone: "555",
  alias: "ali",
  extattr: { attrs: [] },
  external_position: "ext",
  external_profile: { external_corp_name: "x" },
};

describe("USER_PRIVACY_FIELDS", () => {
  test("matches spec §2.8.4 exactly", () => {
    expect([...USER_PRIVACY_FIELDS]).toEqual([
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
    ]);
  });
});

describe("stripUserPrivacy", () => {
  test("removes every privacy field", () => {
    const stripped = stripUserPrivacy(fullUser);
    for (const field of USER_PRIVACY_FIELDS) {
      expect(field in stripped).toBe(false);
    }
  });

  test("preserves non-privacy fields", () => {
    const stripped = stripUserPrivacy(fullUser) as Record<string, unknown>;
    expect(stripped.userid).toBe("u1");
    expect(stripped.name).toBe("Alice");
    expect(stripped.department).toEqual([1, 2]);
  });

  test("does not mutate the input", () => {
    const copy = { ...fullUser };
    stripUserPrivacy(copy);
    expect("mobile" in copy).toBe(true);
  });
});

describe("stripUserListPrivacy", () => {
  test("applies strip to every user", () => {
    const users = [fullUser, { ...fullUser, userid: "u2" }];
    const stripped = stripUserListPrivacy(users);
    expect(stripped).toHaveLength(2);
    for (const u of stripped) {
      for (const f of USER_PRIVACY_FIELDS) {
        expect(f in u).toBe(false);
      }
    }
  });
});
