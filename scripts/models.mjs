import { models, artifacts, modelDir } from "../intelligence/models.ts";
import { createHash } from "node:crypto";
import { mkdir, rename, readFile, writeFile } from "node:fs/promises";
import { dirname } from "node:path";
for (const [model, revision] of Object.values(models)) {
  const root = "https://huggingface.co/";
  const metadata = await fetch(
    root + "api/models/" + model + "/revision/" + revision + "?blobs=true",
  );
  if (!metadata.ok)
    throw Error(
      "Cannot retrieve model manifest " + model + " " + metadata.status,
    );
  const { sha, siblings } = await metadata.json();
  if (sha !== revision) throw Error("Unexpected revision");
  for (const path of artifacts) {
    const file = modelDir + model + "/" + path,
      info = siblings.find((s) => s.rfilename === path);
    if (!info) throw Error("Missing file in manifest " + file);
    const valid = (bytes) =>
      bytes.length === info.size &&
      (info.lfs
        ? createHash("sha256").update(bytes).digest("hex") === info.lfs.sha256
        : createHash("sha1")
            .update("blob " + bytes.length + "\0")
            .update(bytes)
            .digest("hex") === info.blobId);
    if (await readFile(file).then(valid, () => false)) continue;
    console.log("Downloading", model, path, info.size);
    const r = await fetch(root + model + "/resolve/" + revision + "/" + path, {
      signal: AbortSignal.timeout(240000),
    });
    if (!r.ok) throw Error("Download failed " + r.status);
    const bytes = Buffer.from(await r.arrayBuffer());
    if (!valid(bytes)) throw Error("Integrity check failed for " + file);
    await mkdir(dirname(file), { recursive: true });
    await writeFile(file + ".part", bytes);
    await rename(file + ".part", file);
  }
  console.log("Verified", model, revision);
}
