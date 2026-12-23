// Run on the operator's machine. No HTTP handler can read, close or act on a case.
import {readFileSync} from "node:fs";
import {DatabaseSync} from "node:sqlite";
import {Client} from "pg";

class OperatorError extends Error {}

async function connect(mode) {
  if (mode === "--sqlite") {
    const file = process.env.CRICKET_DB_PATH;
    if (!file) throw new OperatorError("Set CRICKET_DB_PATH to the local SQLite leaderboard.");
    const db = new DatabaseSync(file, {timeout: 5000});
    return {
      pg: false,
      async query(sql, args = []) {
        const statement = db.prepare(sql);
        if (sql.startsWith("SELECT")) return {rows: statement.all(...args)};
        return {rowCount: Number(statement.run(...args).changes)};
      },
      close: () => db.close(),
    };
  }
  let config;
  if (mode === "--local") {
    const port = Number(readFileSync(".local/stack/pg/postmaster.pid", "utf8").split("\n")[3]);
    const password = readFileSync(".local/stack/passwords", "utf8").split("\n")[1];
    if (!Number.isInteger(port) || port < 1 || port > 65535 || !/^[a-f0-9]{64}$/.test(password)) {
      throw new OperatorError("Start the local PostgreSQL preview first.");
    }
    config = {host: "127.0.0.1", port, user: "cricket_app", password, database: "cricket"};
  } else {
    const url = URL.parse(process.env.CRICKET_OPERATOR_DATABASE_URL);
    if (!url?.hostname || !["postgres:", "postgresql:"].includes(url.protocol) ||
        (url.search || !["localhost","127.0.0.1","[::1]"].includes(url.hostname)) && url.search !== "?sslmode=verify-full") {
      throw new OperatorError("Use --local, --sqlite or provide CRICKET_OPERATOR_DATABASE_URL with verified TLS for remote access.");
    }
    config = {connectionString: url.href};
  }
  const db = new Client({...config, connectionTimeoutMillis: 5000, statement_timeout: 8000});
  await db.connect();
  return {
    pg: true,
    query(sql, args = []) {
      let n = 0;
      return db.query(sql.replaceAll("?", () => "$" + ++n), args);
    },
    close: () => db.end(),
  };
}

async function inbox(args) {
  const mode = args[0]?.startsWith("--") ? args.shift() : undefined;
  const [action = "list", id] = args;
  if (mode && !["--local", "--sqlite"].includes(mode) || args.length > 2 ||
      !(action === "list" && !id || ["resolve", "remove"].includes(action) &&
        /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/.test(id))) {
    throw new OperatorError("Usage: node ops/inbox.mjs [--local|--sqlite] list | resolve <id> | remove <id>");
  }
  const {query, pg, close} = await connect(mode);
  const reports = pg ? "cricket.reports" : "reports";
  try {
    if (action === "list") {
      const {rows} = await query(`SELECT id, created, kind, board, day, team_name, matched_browser <> '' AS matched
        FROM ${reports} ORDER BY created, id LIMIT 100`);
      return rows.map(row => ({...row, matched: Boolean(row.matched), created: new Date(Number(row.created)).toISOString()}));
    }
    await query(pg ? "BEGIN" : "BEGIN IMMEDIATE");
    try {
      const {rows: [item]} = await query(`SELECT * FROM ${reports} WHERE id=?` + (pg ? " FOR UPDATE" : ""), [id]);
      if (!item) throw new OperatorError("No pending case with that ID.");
      if (action === "remove") {
        if (item.kind !== "remove" || !item.matched_browser) throw new OperatorError("No verified removal request.");
        const today = new Date(Date.now() + 330 * 60000).toISOString().slice(0, 10);
        if (item.day >= today) throw new OperatorError("Wait until the draw closes at midnight in India.");
        const old = item.board === "previous";
        const table = old ? (pg ? "cricket.previous" : "entries") : (pg ? "cricket.runs" : "league_entries");
        const result = await query(`DELETE FROM ${table} WHERE day=? AND team_name=? AND browser=?` +
          (old ? "" : " AND version=?"), [item.day, item.team_name, item.matched_browser, ...(old ? [] : [item.version])]);
        if (result.rowCount !== 1) throw new OperatorError("Entry changed or already removed. Review before resolving.");
      }
      await query(`DELETE FROM ${reports} WHERE id=?`, [id]);
      await query("COMMIT");
      return {resolved: true, removed: action === "remove"};
    } catch (error) {
      await query("ROLLBACK");
      throw error;
    }
  } finally { await close(); }
}

try {
  console.log(JSON.stringify(await inbox(process.argv.slice(2)), null, 2));
} catch (error) {
  console.error(error instanceof OperatorError ? error.message : "Inbox unavailable. Check permissions and the database connection.");
  process.exitCode = 1;
}
