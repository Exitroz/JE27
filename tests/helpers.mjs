// Test infrastructure only: a disposable PostgreSQL in Docker and a local mail catcher.
// Nothing here is used by the website itself.
import { execFileSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import pg from "pg";
import { SMTPServer } from "smtp-server";

export const PG_CONTAINER = "je27-test-postgres";
export const PG_PORT = 54329;
const ADMIN_URL = `postgres://postgres:je27-local-test@127.0.0.1:${PG_PORT}/postgres`;

const docker = (...args) => execFileSync("docker", args, { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }).trim();
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export async function waitForPostgres(timeoutMs = 60000) {
  const until = Date.now() + timeoutMs;
  for (;;) {
    const client = new pg.Client({ connectionString: ADMIN_URL, connectionTimeoutMillis: 2000 });
    try {
      await client.connect();
      await client.query("SELECT 1");
      await client.end();
      return;
    } catch {
      await client.end().catch(() => {});
      if (Date.now() > until) throw new Error("PostgreSQL did not become ready.");
      await sleep(500);
    }
  }
}

/** Starts (or reuses) the disposable test PostgreSQL container. */
export async function ensurePostgres() {
  let state = "";
  try {
    state = docker("inspect", "-f", "{{.State.Status}}", PG_CONTAINER);
  } catch {
    docker("run", "-d", "--name", PG_CONTAINER, "-e", "POSTGRES_PASSWORD=je27-local-test", "-p", `127.0.0.1:${PG_PORT}:5432`, "postgres:17-alpine");
  }
  if (state && state !== "running") docker("start", PG_CONTAINER);
  await waitForPostgres();
}

export const stopPostgres = () => docker("stop", "-t", "2", PG_CONTAINER);
export const startPostgres = async () => {
  docker("start", PG_CONTAINER);
  await waitForPostgres();
};

/** A fresh, empty database for one test run. Returns its URL and a cleanup function. */
export async function createTestDatabase() {
  const name = `je27_test_${randomBytes(5).toString("hex")}`;
  const admin = new pg.Client({ connectionString: ADMIN_URL });
  await admin.connect();
  await admin.query(`CREATE DATABASE ${name}`);
  await admin.end();
  return {
    name,
    url: `postgres://postgres:je27-local-test@127.0.0.1:${PG_PORT}/${name}`,
    async drop() {
      const c = new pg.Client({ connectionString: ADMIN_URL });
      await c.connect();
      await c.query(`DROP DATABASE IF EXISTS ${name} WITH (FORCE)`);
      await c.end();
    },
  };
}

/** A mail catcher: an SMTP server on this machine that requires the test login and keeps what it receives. */
export async function startMailCatcher(port, { user = "test-sender@example.test", pass = "test-smtp-secret" } = {}) {
  const messages = [];
  const server = new SMTPServer({
    authOptional: false,
    allowInsecureAuth: true,
    disabledCommands: ["STARTTLS"],
    onAuth(auth, _session, cb) {
      if (auth.username === user && auth.password === pass) cb(null, { user });
      else cb(new Error("Invalid login"));
    },
    onData(stream, session, cb) {
      let raw = "";
      stream.on("data", (chunk) => (raw += chunk));
      stream.on("end", () => {
        const [head, ...rest] = raw.split(/\r?\n\r?\n/);
        const header = (name) => new RegExp(`^${name}: (.*(?:\\r?\\n[ \\t].*)*)`, "im").exec(head)?.[1].replace(/\r?\n[ \t]+/g, " ") ?? "";
        messages.push({ from: session.envelope.mailFrom.address, to: session.envelope.rcptTo.map((r) => r.address), subject: header("Subject"), messageId: header("Message-ID"), text: rest.join("\n\n"), raw });
        cb();
      });
    },
  });
  server.on("error", () => {});
  await new Promise((resolve, reject) => server.listen(port, "127.0.0.1", (e) => (e ? reject(e) : resolve())));
  return { messages, user, pass, port, close: () => new Promise((r) => server.close(r)) };
}
