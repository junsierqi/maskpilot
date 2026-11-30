import { appendFileSync } from "node:fs";
const path = process.argv.find(value => value.startsWith("--heartbeat=")).slice("--heartbeat=".length);
let count = 0;
setInterval(() => { appendFileSync(path, String(++count) + "\n"); }, 50);
