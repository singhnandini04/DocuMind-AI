import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, writeFile, unlink, rmdir } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { parseOffice } from "officeparser";
import { extractText } from "../utils/extractText.js";
import { validateConfig } from "../config/env.js";

for (const [ext, mime] of Object.entries({
  pptx: "application/vnd.openxmlformats-officedocument.presentationml.presentation",
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  pdf: "application/pdf",
})) {
  test(ext + " extraction returns document content without parser metadata", async () => {
    const tree = await parseOffice(Buffer.from("# Weekly report\n\nThe library opened on Tuesday morning."), { fileType: "md" });
    const { value } = await tree.to(ext, { pdfConfig: { engine: "native" } });
    const folder = await mkdtemp(join(tmpdir(), "documind-test-"));
    const path = join(folder, "report." + ext);
    await writeFile(path, value);
    try {
      const text = await extractText(path, mime);
      assert.match(text, /Tuesday/);
      assert.doesNotMatch(text, /"metadata"|"attachments"/);
    } finally {
      await unlink(path);
      await rmdir(folder);
    }
  });
}

test("configuration fails closed when identity or key secrets are absent", () => {
  assert.throws(() => validateConfig({}), /GOOGLE_CLIENT_ID.*KEY_FINGERPRINT_SECRET/);
});
