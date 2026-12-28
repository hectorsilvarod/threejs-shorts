#!/usr/bin/env node
// Check files that Git tracks, or would track, for private information and secrets.
import fs from "fs";
import path from "path";
import { execFileSync } from "child_process";
import { ROOT } from "../src/runtime.mjs";

const privatePatterns = ["YWN0W1xzXy4tXSpub3JtYWw=","YWN0bm9ybWFs","dHdpc3RbXHNfLi1dKmRlc2s=","Y2xpcFtcc18uLV0qdmF1bHQ=","XC93b3Jrc3BhY2VcLw==","aGVjdG9yb21hcg==","Z2hwXw==","c2tf","cG9zdGl6","ZWxldmVubGFicw==","cWFicmV4","Ym9ybmV3aXRoaXQ=","RGhTNW1ZbFNyV2s=","ZXA5LXlvdS10b28tZGluZXI="].map((s) => Buffer.from(s, "base64").toString("utf8"));

const rules = [
  { name: "private reference", regex: new RegExp(privatePatterns.join("|"), "i") },
  { name: "GitHub token", regex: /(?:github_pat_[A-Za-z0-9_]{20,}|gh[pousr]_[A-Za-z0-9]{20,})/ },
  { name: "API key", regex: /(?:\bsk-[A-Za-z0-9_-]{20,}|\bAKIA[A-Z0-9]{16}\b|\bAIza[A-Za-z0-9_-]{30,}|\bxox[baprs]-[A-Za-z0-9-]{10,})/ },
  { name: "private key", regex: /-----BEGIN (?:RSA |EC |OPENSSH |DSA )?PRIVATE KEY-----/ },
  { name: "local home path", regex: /(?:\/home\/[A-Za-z0-9._-]+\/|\/Users\/[A-Za-z0-9._-]+\/|[A-Z]:\\Users\\[^\\]+\\)/ },
];

const excluded = /(?:^|\/)(?:node_modules|\.venv|output|renders|proofs|qa_proof|__pycache__)(?:\/|$)|(?:^|\/)[^/]*-backup[^/]*(?:\/|$)|(?:^|\/)\.env(?:\.|$)|\.log$/i;
const email = /[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi;

const trackedOnly = process.argv.includes("--tracked");
const gitArgs = trackedOnly
  ? ["ls-files", "-z"]
  : ["ls-files", "-z", "--cached", "--others", "--exclude-standard"];
const files = [...new Set(execFileSync("git", gitArgs, { cwd: ROOT, encoding: "utf8" }).split("\0").filter(Boolean))];
const findings = [];

for (const file of files) {
  const abs = path.join(ROOT, file);
  if (excluded.test(file)) findings.push({ file, rule: "excluded file" });
  const stat = fs.lstatSync(abs);
  if (stat.isSymbolicLink()) { findings.push({ file, rule: "symbolic link" }); continue; }
  if (!stat.isFile()) continue;
  const data = fs.readFileSync(abs);
  const text = data.toString("latin1");
  for (const rule of rules) {
    if (rule.regex.test(file) || rule.regex.test(text)) {
      const index = text.search(rule.regex);
      const line = index >= 0 ? text.slice(0, index).split("\n").length : 0;
      findings.push({ file, rule: rule.name, line });
    }
  }
  if (!data.includes(0)) {
    for (const match of data.toString("utf8").matchAll(email)) {
      const address = match[0].toLowerCase();
      if (address.endsWith("@users.noreply.github.com") || address.endsWith("@example.com")) continue;
      findings.push({ file, rule: "email address" });
    }
  }
}

if (findings.length) {
  for (const f of findings) console.error(f.file + (f.line ? ":" + f.line : "") + ": " + f.rule);
  console.error("Privacy check failed: " + findings.length + " finding(s).");
  process.exit(1);
}
console.log("Privacy check passed: " + files.length + " files, 0 findings.");
