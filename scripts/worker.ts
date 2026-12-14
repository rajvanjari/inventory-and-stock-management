import { store } from "../src/server/db.ts";
import { processImport } from "../src/server/csv.ts";

const db = store();
let delay = 1500;
while (true) {
  try {
    const result = processImport(db, undefined, 250);
    delay = 1500;
    if (result) {
      if (result.processed === result.total) console.log("Import processed", { created: result.created, updated: result.updated, skipped: result.skipped, failed: result.failed });
      await new Promise(resolve => setTimeout(resolve, 100));
      continue;
    }
  } catch (error) {
    delay = Math.min(delay * 2, 60_000);
    console.error("Import worker retry scheduled", error instanceof Error ? error.name : "Unknown error");
  }
  await new Promise(resolve => setTimeout(resolve, delay));
}
