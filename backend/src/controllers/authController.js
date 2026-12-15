const crypto = require('crypto');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const { z } = require('zod');
const User = require('../models/User');
const Organization = require('../models/Organization');
const env = require('../config/env');
const { csfleService } = require('../crypto/csfleService');
const { appendAuditEvent } = require('../services/auditService');

const registerSchema = z.object({
  email: z.string().email(),
  password: z.string().min(8).max(128),
  fullName: z.string().min(2).max(120),
  role: z.enum(['User', 'Organization', 'Admin']).optional().default('User'),
  nationalId: z.string().max(64).optional(),
  organizationName: z.string().min(2).max(120).optional(),
  organizationDomain: z.string().min(3).max(120).optional(),
  clientPublicKeyJwk: z.any().optional(),
});

const loginSchema = z.object({
  email: z.string().email(),
  password: z.string().min(1),
});

function signTokens(user) {
  const accessToken = jwt.sign(
    {
      sub: String(user._id),
      role: user.role,
      email: user.email,
      organizationId: user.organizationId ? String(user.organizationId) : null,
    },
    env.jwtSecret,
    { expiresIn: env.jwtExpiresIn }
  );

  const refreshToken = jwt.sign(
    {
      sub: String(user._id),
      type: 'refresh',
    },
    env.jwtRefreshSecret,
    { expiresIn: env.jwtRefreshExpiresIn }
  );

  return { accessToken, refreshToken };
}

function hashToken(token) {
  return crypto.createHash('sha256').update(token).digest('hex');
}

async function register(req, res, next) {
  try {
    const parsed = registerSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: parsed.error.errors[0].message });
    }

    const {
      email,
      password,
      fullName,
      role,
      nationalId,
      organizationName,
      organizationDomain,
      clientPublicKeyJwk,
    } = parsed.data;

    const existing = await User.findOne({ email: email.toLowerCase() });
    if (existing) {
      return res.status(409).json({ error: 'An account with this email already exists' });
    }

    // Only allow self-registration as Admin for initial bootstrap when no Admin exists yet
    let assignedRole = role;
    if (role === 'Admin') {
      const adminCount = await User.countDocuments({ role: 'Admin' });
      if (adminCount > 0) {
        return res.status(403).json({
          error: 'Admin self-registration is disabled once an administrator exists',
        });
      }
    }

    let orgId = null;
    if (assignedRole === 'Organization') {
      const orgDomain = (organizationDomain || email.split('@')[1] || 'org.local').toLowerCase();
      const orgName = organizationName || `${fullName} Organization`;
      let org = await Organization.findOne({ domain: orgDomain });
      if (!org) {
        org = await Organization.create({
          name: orgName,
          domain: orgDomain,
          registrationCode: `ORG-${crypto.randomBytes(4).toString('hex').toUpperCase()}`,
          status: 'approved', // Auto-approve initial org for usability; Admin can suspend/elevate
          trustLevel: 'standard',
        });
      }
      orgId = org._id;
    }

    const passwordHash = await bcrypt.hash(password, env.bcryptRounds);

    // Encrypt sensitive user PII fields via MongoDB CSFLE BEFORE storing in MongoDB
    const encryptedFullName = await csfleService.encryptField(
      fullName,
      'AEAD_AES_256_CBC_HMAC_SHA_512-Random'
    );
    const encryptedNationalIdDigest = nationalId
      ? await csfleService.encryptField(
          crypto.createHash('sha256').update(nationalId).digest('hex'),
          'AEAD_AES_256_CBC_HMAC_SHA_512-Deterministic'
        )
      : null;

    const user = await User.create({
      email: email.toLowerCase(),
      passwordHash,
      role: assignedRole,
      organizationId: orgId,
      encryptedFullName,
      encryptedNationalIdDigest,
      clientPublicKeyJwk: clientPublicKeyJwk || null,
      lastLoginAt: new Date(),
    });

    const { accessToken, refreshToken } = signTokens(user);
    user.refreshTokenHash = hashToken(refreshToken);
    await user.save();

    await appendAuditEvent({
      eventType: 'AUTHORIZATION',
      actorId: user._id,
      actorRole: user.role,
      action: 'USER_REGISTERED',
      resourceType: 'User',
      resourceId: user._id,
      metadata: {
        role: user.role,
        csfleEncryptedFields: ['encryptedFullName', ...(encryptedNationalIdDigest ? ['encryptedNationalIdDigest'] : [])],
      },
    });

    return res.status(201).json({
      accessToken,
      refreshToken,
      user: {
        id: String(user._id),
        email: user.email,
        role: user.role,
        fullName,
        organizationId: orgId ? String(orgId) : null,
        csfleProtected: true,
      },
    });
  } catch (err) {
    return next(err);
  }
}

async function login(req, res, next) {
  try {
    const parsed = loginSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: parsed.error.errors[0].message });
    }

    const { email, password } = parsed.data;
    const user = await User.findOne({ email: email.toLowerCase() }).select('+passwordHash +refreshTokenHash');
    if (!user) {
      return res.status(401).json({ error: 'Invalid email or password' });
    }
    if (user.status !== 'active') {
      return res.status(403).json({ error: 'Account is suspended. Contact an administrator.' });
    }

    const valid = await bcrypt.compare(password, user.passwordHash);
    if (!valid) {
      await appendAuditEvent({
        eventType: 'AUTHORIZATION',
        actorId: user._id,
        actorRole: user.role,
        action: 'LOGIN_FAILED',
        resourceType: 'User',
        resourceId: user._id,
        metadata: { reason: 'Invalid credentials' },
      });
      return res.status(401).json({ error: 'Invalid email or password' });
    }

    const { accessToken, refreshToken } = signTokens(user);
    user.refreshTokenHash = hashToken(refreshToken);
    user.lastLoginAt = new Date();
    await user.save();

    const fullName = user.encryptedFullName
      ? await csfleService.decryptField(user.encryptedFullName)
      : 'Vault User';

    await appendAuditEvent({
      eventType: 'AUTHORIZATION',
      actorId: user._id,
      actorRole: user.role,
      action: 'LOGIN_SUCCEEDED',
      resourceType: 'User',
      resourceId: user._id,
      metadata: { role: user.role },
    });

    return res.json({
      accessToken,
      refreshToken,
      user: {
        id: String(user._id),
        email: user.email,
        role: user.role,
        fullName,
        organizationId: user.organizationId ? String(user.organizationId) : null,
        csfleProtected: true,
      },
    });
  } catch (err) {
    return next(err);
  }
}

async function refresh(req, res, next) {
  try {
    const { refreshToken } = req.body || {};
    if (!refreshToken) {
      return res.status(400).json({ error: 'refreshToken is required' });
    }
    const decoded = jwt.verify(refreshToken, env.jwtRefreshSecret);
    const user = await User.findById(decoded.sub).select('+refreshTokenHash');
    if (!user || user.refreshTokenHash !== hashToken(refreshToken)) {
      return res.status(401).json({ error: 'Invalid refresh token' });
    }
    const tokens = signTokens(user);
    user.refreshTokenHash = hashToken(tokens.refreshToken);
    await user.save();
    return res.json(tokens);
  } catch {
    return res.status(401).json({ error: 'Expired or invalid refresh token' });
  }
}

async function logout(req, res, next) {
  try {
    await User.updateOne({ _id: req.user.id }, { $set: { refreshTokenHash: null } });
    await appendAuditEvent({
      eventType: 'AUTHORIZATION',
      actorId: req.user.id,
      actorRole: req.user.role,
      action: 'USER_LOGOUT',
      resourceType: 'User',
      resourceId: req.user.id,
      metadata: {},
    });
    return res.json({ message: 'Logged out successfully' });
  } catch (err) {
    return next(err);
  }
}

async function me(req, res, next) {
  try {
    const user = await User.findById(req.user.id).lean();
    if (!user) return res.status(404).json({ error: 'User not found' });
    const fullName = user.encryptedFullName
      ? await csfleService.decryptField(user.encryptedFullName)
      : 'Vault User';
    return res.json({
      id: String(user._id),
      email: user.email,
      role: user.role,
      status: user.status,
      fullName,
      organizationId: user.organizationId ? String(user.organizationId) : null,
      clientPublicKeyJwk: user.clientPublicKeyJwk,
      lastLoginAt: user.lastLoginAt,
      createdAt: user.createdAt,
    });
  } catch (err) {
    return next(err);
  }
}

async function updateSecuritySettings(req, res, next) {
  try {
    const { currentPassword, newPassword, clientPublicKeyJwk } = req.body || {};
    const user = await User.findById(req.user.id).select('+passwordHash');
    if (!user) return res.status(404).json({ error: 'User not found' });

    if (newPassword) {
      if (!currentPassword) {
        return res.status(400).json({ error: 'currentPassword is required to change password' });
      }
      const match = await bcrypt.compare(currentPassword, user.passwordHash);
      if (!match) {
        return res.status(401).json({ error: 'Current password is incorrect' });
      }
      if (newPassword.length < 8) {
        return res.status(400).json({ error: 'New password must be at least 8 characters' });
      }
      user.passwordHash = await bcrypt.hash(newPassword, env.bcryptRounds);
    }

    if (clientPublicKeyJwk) {
      user.clientPublicKeyJwk = clientPublicKeyJwk;
    }

    await user.save();

    await appendAuditEvent({
      eventType: 'AUTHORIZATION',
      actorId: req.user.id,
      actorRole: req.user.role,
      action: 'SECURITY_SETTINGS_UPDATED',
      resourceType: 'User',
      resourceId: req.user.id,
      metadata: {
        passwordRotated: Boolean(newPassword),
        clientKeyUpdated: Boolean(clientPublicKeyJwk),
      },
    });

    return res.json({ message: 'Security settings updated', clientPublicKeyJwk: user.clientPublicKeyJwk });
  } catch (err) {
    return next(err);
  }
}

module.exports = {
  register,
  login,
  refresh,
  logout,
  me,
  updateSecuritySettings,
};
