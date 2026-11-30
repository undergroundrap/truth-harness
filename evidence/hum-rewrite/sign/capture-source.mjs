import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";

const [original, output] = process.argv.slice(2);
assert.ok(original && output);
const digest = bytes => createHash("sha256").update(bytes).digest("hex");
const source = readFileSync(original, "utf8");
assert.equal(digest(source), "f4bdf1e63946f528072096b3d5f9ca3ad381b6af6e7458ab6f744866dd57a26a");
const marker = '    let code = module.get_finalized_function(function_id);\n'
  + '    if code.is_null() {\n'
  + '        return Err("finalized integer-sign code pointer was null".to_string());\n';
const capture = [
  '    if let Some(path) = std::env::var_os("TH_HUM_SIGN_CODE") {',
  '        let compiled = context.compiled_code().ok_or_else(|| "missing sign code".to_string())?;',
  '        if !compiled.buffer.relocs().is_empty() {',
  '            return Err("unexpected relocation in sign body".to_string());',
  '        }',
  '        std::fs::write(path, compiled.code_buffer()).map_err(|error| error.to_string())?;',
  '    }',
  ''
].join("\n");
assert.equal(source.split(marker).length, 2);
const prepared = source.replace(marker, () => capture + marker);
assert.equal(prepared.replace(capture, ""), source);
writeFileSync(output, prepared, { flag: "wx" });
console.log(JSON.stringify({ originalSha256: digest(source), captureSha256: digest(prepared) }));
