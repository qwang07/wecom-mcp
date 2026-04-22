import { z } from "zod";
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { wrapToolHandler } from "../../../errors";
import type { ImageApi } from "../api/image";

export function registerImageTools(server: McpServer, imageApi: ImageApi): void {
  server.registerTool(
    "doc_upload_image",
    {
      description:
        "Upload an image to a WeCom document. Returns the image URL which is passed to doc_edit_content's InsertImage.image_id for embedding. base64_content is the RAW base64 of the image bytes — DO NOT include any `data:image/...;base64,` URI prefix (zod rejects prefixed payloads). Endpoint path is `image_upload` (NOT `upload_doc_image`). Response: `url` (string) plus `height`/`width`/`size` all as numbers — WeCom's parameter table mistakenly labels the dimensions as string, but the JSON example and live responses return integers; the TS shape follows the example per spec §4.4.",
      inputSchema: {
        docid: z
          .string()
          .min(1)
          .describe("Target document ID (doc_type 3 rich-text)"),
        base64_content: z
          .string()
          .min(1)
          .refine(
            (s) => !s.startsWith("data:"),
            "base64_content must be bare base64 WITHOUT any `data:image/...;base64,` URI prefix",
          )
          .describe(
            "Raw base64-encoded image bytes, no data-URI prefix. Pair with doc_edit_content InsertImage.image_id to embed",
          ),
      },
    },
    wrapToolHandler((args) =>
      imageApi.uploadImage({
        docid: args.docid,
        base64_content: args.base64_content,
      }),
    ),
  );
}
