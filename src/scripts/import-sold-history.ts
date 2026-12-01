// Usage: npx tsx src/scripts/import-sold-history.ts 2024-09-01
import "dotenv/config";
import { importSoldHistory } from "../lib/listings/importSoldHistory";

importSoldHistory({ start: process.argv[2] || "2024-09-01" }).catch((e) => { console.error(e); process.exit(1); });