const fs = require('fs');
const path = require('path');
const { query, pool } = require('../db.postgres');

async function initDatabase() {
  try {
    const schemaPath = path.join(__dirname, 'schema.sql');
    const schema = fs.readFileSync(schemaPath, 'utf8');

    await query(schema);

    console.log('PostgreSQL database initialized successfully.');
  } catch (error) {
    console.error('PostgreSQL initialization failed:');
    console.error(error.message);
    process.exitCode = 1;
  } finally {
    await pool.end();
  }
}

initDatabase();