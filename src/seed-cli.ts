// npm run seed: wipe the demo database and load fresh demo data.
import { getDb, resetDb } from "./db.js";
getDb();
resetDb();
console.log("Demo data reloaded.");
