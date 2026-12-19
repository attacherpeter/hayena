const router = require('express').Router();
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const { z } = require('zod');
const User = require('../../models/User');
const AppError = require('../../utils/AppError');
const asyncHandler = require('../../utils/asyncHandler');
const { authenticate } = require('../../middleware/auth');
const { ROLES } = require('../../utils/constants');

const registerSchema = z.object({
  fullName: z.string().trim().min(2).max(100),
  email: z.string().email().transform(v => v.toLowerCase()),
  phone: z.string().optional().default(''),
  password: z.string().min(8).max(100)
});
router.post('/register', asyncHandler(async (req, res) => {
  const data = registerSchema.parse(req.body);
  if (await User.exists({ email: data.email })) throw new AppError('Email is already registered', 409);
  const passwordHash = await bcrypt.hash(data.password, 12);
  const user = await User.create({ ...data, passwordHash, role: ROLES.CITIZEN });
  res.status(201).json({ success: true, data: { user: publicUser(user) } });
}));
router.post('/login', asyncHandler(async (req, res) => {
  const email = String(req.body.email || '').toLowerCase().trim();
  const password = String(req.body.password || '');
  const user = await User.findOne({ email }).select('+passwordHash');
  if (!user || !user.active || !(await bcrypt.compare(password, user.passwordHash))) throw new AppError('Invalid email or password', 401);
  const token = jwt.sign({ sub: user._id, role: user.role }, process.env.JWT_SECRET, { expiresIn: process.env.JWT_EXPIRES_IN || '1d' });
  res.json({ success: true, data: { token, user: publicUser(user) } });
}));
router.get('/me', authenticate, (req, res) => res.json({ success: true, data: { user: publicUser(req.user) } }));
function publicUser(user) {
  return { id: user._id, fullName: user.fullName, email: user.email, phone: user.phone, role: user.role, active: user.active };
}
module.exports = router;
