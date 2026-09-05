const crypto = require('crypto');

function generateId() {
  return crypto.randomBytes(12).toString('hex');
}

module.exports = { generateId };
