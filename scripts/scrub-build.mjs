// Next records the build machine's folder in these files. Replace it, so it is not published.
import fs from "node:fs";

for (const file of [".next/required-server-files.json", ".next/required-server-files.js"]) {
  const root = JSON.stringify(process.cwd()).slice(1, -1);
  fs.writeFileSync(file, fs.readFileSync(file, "utf8").replaceAll(root, "."));
}
