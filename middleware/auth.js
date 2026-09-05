const jwt = require('jsonwebtoken');

// Change this before you ever deploy this anywhere public.
const JWT_SECRET = process.env.JWT_SECRET || 'change-this-secret-in-production';

function authenticateToken(req, res, next) {
  const authHeader = req.headers['authorization'];
  const token = authHeader && authHeader.split(' ')[1];
  if (!token) return res.status(401).json({ error: 'No token provided' });

  jwt.verify(token, JWT_SECRET, (err, user) => {
    if (err) return res.status(403).json({ error: 'Invalid or expired token' });
    req.user = user;
    next();
  });
}

module.exports = { authenticateToken, JWT_SECRET };
