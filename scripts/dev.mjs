import http from 'node:http';
import { existsSync, readFileSync } from 'node:fs';
import { Readable } from 'node:stream';
import { DatabaseSync } from 'node:sqlite';
import worker from '../dist/server/index.js';

function loadEnvLocal() {
  const env = { ...process.env };
  const path = new URL('../.env.local', import.meta.url);
  if (!existsSync(path)) return env;
  for (const rawLine of readFileSync(path, 'utf8').split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;
    const eq = line.indexOf('=');
    if (eq <= 0) continue;
    const key = line.slice(0, eq).trim();
    let value = line.slice(eq + 1).trim();
    if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) {
      value = value.slice(1, -1);
    }
    if (!(key in env)) env[key] = value;
  }
  return env;
}

function createLocalD1() {
  const db = new DatabaseSync(':memory:');
  for (const file of ['0000_ai_budget.sql', '0001_practitioner_quotes.sql', '0002_translation_references.sql', '0003_grounded_translations.sql']) {
    db.exec(readFileSync(new URL('../drizzle/' + file, import.meta.url), 'utf8'));
  }
  return {
    prepare(sql) {
      const statement = db.prepare(sql);
      const bound = values => ({
        bind(...next) { return bound(next); },
        async run() {
          const args = sql.includes('?1')
            ? [Object.fromEntries(values.map((v, i) => [i + 1, v]))]
            : values;
          const { changes } = statement.run(...args);
          return { success: true, meta: { changes } };
        },
        async all() {
          const args = sql.includes('?1')
            ? [Object.fromEntries(values.map((v, i) => [i + 1, v]))]
            : values;
          return { success: true, results: statement.all(...args) };
        },
      });
      return bound([]);
    },
    async batch(statements) {
      db.exec('BEGIN');
      try {
        const results = [];
        for (const statement of statements) results.push(await statement.run());
        db.exec('COMMIT');
        return results;
      } catch (error) {
        db.exec('ROLLBACK');
        throw error;
      }
    },
  };
}

const localEnv = loadEnvLocal();
const workerEnv = {
  OPENAI_API_KEY: localEnv.OPENAI_API_KEY || '',
  CARD_ART_ENABLED: localEnv.CARD_ART_ENABLED || '',
  DB: createLocalD1(),
};

const port = Number(localEnv.PORT || 3000);
const server = http.createServer(async (incoming, outgoing) => {
  try {
    const url = new URL(incoming.url, `http://${incoming.headers.host}`);
    const init = { method: incoming.method, headers: incoming.headers };
    if (!['GET', 'HEAD'].includes(incoming.method)) {
      init.body = Readable.toWeb(incoming);
      init.duplex = 'half';
    }
    const response = await worker.fetch(new Request(url, init), workerEnv);
    outgoing.writeHead(response.status, Object.fromEntries(response.headers));
    if (response.body) Readable.fromWeb(response.body).pipe(outgoing);
    else outgoing.end();
  } catch (error) {
    outgoing.writeHead(500); outgoing.end('Preview request failed.');
  }
});
server.listen(port, '0.0.0.0', () => console.log(`Local: http://localhost:${port} (AI: ${workerEnv.OPENAI_API_KEY ? 'configured' : 'not configured'})`));
