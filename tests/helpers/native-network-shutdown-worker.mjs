import { writeFileSync, renameSync } from "node:fs";
const path = process.argv.find(value => value.startsWith("--heartbeat=")).slice("--heartbeat=".length);
let count = 0;
setInterval(() => { writeFileSync(path + ".pending", String(++count)); renameSync(path + ".pending", path); }, 50);
