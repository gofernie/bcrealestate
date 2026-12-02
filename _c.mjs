import ts from "typescript"; import fs from "fs";
const r = ts.transpileModule(fs.readFileSync("src/middleware.ts","utf8"), { reportDiagnostics: true, compilerOptions: { module: 99, target: 99 } });
console.log(r.diagnostics.length ? r.diagnostics.map(d=>d.messageText) : "middleware OK");
