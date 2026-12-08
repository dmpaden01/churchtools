import express from 'express';
import mongoose from 'mongoose';
import dotenv from 'dotenv';
import cookieParser from 'cookie-parser';
import modules from './modules/index.js';
import authRouter from './core/routes/auth.js';
import usersRouter from './core/routes/users.js';
import settingsRouter from './core/routes/settings.js';
import { seedAdminUser } from './core/utils/seedAdmin.js';
import { migrateRolesToPermissions } from './core/utils/migratePermissions.js';
import { registerModulePermissions } from './core/permissions.js';

dotenv.config();

const app = express();
const PORT = process.env.PORT || 5000;

// Middleware to parse JSON payloads
app.use(express.json());
app.use(cookieParser());

for (const mod of modules) registerModulePermissions(mod);

// Test API Route
app.get('/api/test', (req, res) => {
  res.json({ message: "Hello from the Node.js backend!" });
});

// Core: sign-in, users and site settings, shared by every tool.
app.use('/api/auth', authRouter);
app.use('/api/users', usersRouter);
// Not gated by requireAuth at the mount level - the favicon GET must be
// public (needed before login); the write routes self-protect inside.
app.use('/api/settings', settingsRouter);

for (const mod of modules) mod.registerRoutes(app);

// Connect to MongoDB, bring the data up to date, then start taking requests
// (so nobody is checked against not-yet-migrated permissions).
mongoose.connect(process.env.MONGO_URI)
  .then(async () => {
    console.log('🍃 MongoDB Connected Successfully');
    await migrateRolesToPermissions();
    await seedAdminUser();
    for (const mod of modules) await mod.onDatabaseReady?.();
    app.listen(PORT, () => {
      console.log(`🚀 Server running on http://localhost:${PORT}`);
    });
  })
  .catch((err) => console.error('❌ MongoDB Connection Error:', err));
