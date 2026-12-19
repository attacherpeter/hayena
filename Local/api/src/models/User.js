const mongoose = require('mongoose');
const { ROLES } = require('../utils/constants');

const userSchema = new mongoose.Schema({
  fullName: { type: String, required: true, trim: true, maxlength: 100 },
  email: { type: String, required: true, unique: true, lowercase: true, trim: true, index: true },
  phone: { type: String, trim: true, set: value => value?.trim() || undefined },
  passwordHash: { type: String, required: true, select: false },
  role: { type: String, enum: Object.values(ROLES), default: ROLES.CITIZEN, required: true },
  active: { type: Boolean, default: true }
}, { collection: 'USERS', timestamps: false, versionKey: false, autoIndex: false, autoCreate: false });

module.exports = mongoose.model('User', userSchema);

