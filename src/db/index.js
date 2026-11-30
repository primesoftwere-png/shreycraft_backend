import { env as defaultEnv } from '../config/env.js';
import { createMongoAdapter } from './mongodb.js';
import { createSqliteAdapter } from './sqlite.js';

/**
 * Initializes the configured database adapter (MongoDB when MONGODB_URI is set, else SQLite).
 */
export async function initDatabase(config = defaultEnv) {
  if (config.MONGODB_URI) {
    return createMongoAdapter(config);
  }
  return createSqliteAdapter(config);
}
