const fs = require("fs");
const p = "server/index.js";
const s = fs.readFileSync(p, "utf8");
const norm = s.replace(/\r\n/g, "\n");
fs.writeFileSync(p, norm, "utf8");
console.log("normalized, lines:", norm.split("\n").length, "crlf:", norm.includes("\r\n"));