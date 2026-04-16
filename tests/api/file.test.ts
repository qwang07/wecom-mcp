import { describe, test, expect, beforeAll, afterAll } from "bun:test";
import { spaceApi, fileApi, ADMIN_USERID } from "../setup";

describe("fileApi (real API)", () => {
  let spaceid: string;
  let folderId: string;
  let docId: string;
  let uploadedFileId: string;

  beforeAll(async () => {
    const result = await spaceApi.create({ space_name: "test-file-api", auth_info: [{ type: 1, userid: ADMIN_USERID, auth: 7 }] });
    spaceid = result.spaceid;
  });

  afterAll(async () => {
    try {
      if (spaceid) {
        await spaceApi.dismiss({ spaceid });
      }
    } catch {
      // best-effort cleanup
    }
  });

  test("create folder", async () => {
    const result = await fileApi.create({
      spaceid,
      fatherid: spaceid,
      file_type: 1,
      file_name: "test-folder",
    });
    folderId = result.fileid;
    expect(folderId).toBeTruthy();
  });

  test("create doc", async () => {
    const result = await fileApi.create({
      spaceid,
      fatherid: spaceid,
      file_type: 3,
      file_name: "test-doc",
    });
    docId = result.fileid;
    expect(docId).toBeTruthy();
  });

  test("list files in space root", async () => {
    const result = await fileApi.list({
      spaceid,
      fatherid: spaceid,
    });
    const fileIds = result.file_list.item.map((f) => f.fileid);
    expect(fileIds).toContain(folderId);
    expect(fileIds).toContain(docId);
  });

  test("file info", async () => {
    const result = await fileApi.info({ fileid: folderId });
    expect(result.file_info.fileid).toBe(folderId);
    expect(result.file_info.file_name).toBe("test-folder");
  });

  test("rename file", async () => {
    const result = await fileApi.rename({
      fileid: folderId,
      new_name: "test-folder-renamed",
    });
    expect(result.errcode).toBe(0);

    // verify via info
    const info = await fileApi.info({ fileid: folderId });
    expect(info.file_info.file_name).toBe("test-folder-renamed");
  });

  test("move doc into folder", async () => {
    const result = await fileApi.move({
      fatherid: folderId,
      fileid: [docId],
    });
    expect(result.file_list.item.length).toBeGreaterThan(0);
  });

  test("upload small file", async () => {
    const content = Buffer.from("hello wecom drive").toString("base64");
    const result = await fileApi.upload({
      spaceid,
      fatherid: spaceid,
      file_name: "test-upload.txt",
      file_base64_content: content,
    });
    uploadedFileId = result.fileid;
    expect(uploadedFileId).toBeTruthy();
  });

  test("download file", async () => {
    const result = await fileApi.download({ fileid: uploadedFileId });
    expect(result.download_url).toBeTruthy();
    expect(result.cookie_name).toBeTruthy();
    expect(result.cookie_value).toBeTruthy();
  });

  test("delete files", async () => {
    const result = await fileApi.delete({ fileid: [uploadedFileId] });
    expect(result.errcode).toBe(0);
  });
});
