import {parseArgs} from "node:util";
import {migratePostgres} from "./pg-schema";

const {values} = parseArgs({options: {sqlite: {type: "string"}}});
const url = process.env.CRICKET_DATABASE_URL;
if (!url) throw new Error("Set CRICKET_DATABASE_URL to the dedicated PostgreSQL database");
migratePostgres(url, values.sqlite).then((counts) => console.log("Leaderboard schema ready", counts))
  .catch((error) => {console.error(error.message); process.exitCode = 1;});
