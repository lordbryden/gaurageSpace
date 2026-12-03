const jwt = require('jsonwebtoken');
const User = require('../models/user.model');

// Attach the current user when a valid session is supplied, while allowing
// public read endpoints to continue for guests.
module.exports = async(req, res, next) => {
    try {
        const authHeader = req.header('Authorization');
        const token = authHeader ? authHeader.replace('Bearer ', '') : null;
        if (!token) return next();

        const decoded = jwt.verify(token, process.env.JWT_SECRET);
        const user = await User.findById(decoded.id).select('-password');
        if (user && user.activeToken === token) req.user = user;
    } catch (_error) {
        // Treat missing, invalid, or expired sessions as an anonymous request.
    }
    next();
};
