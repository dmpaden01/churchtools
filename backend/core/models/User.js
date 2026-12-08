import mongoose from 'mongoose';

const { Schema } = mongoose;

// active: normal usable account (admin-created, or self-registered + approved + password set)
// pending_verification: self-registered, hasn't clicked the email verification link yet
// pending_approval: email verified, waiting on an admin to approve or deny
// denied: an admin denied the registration
const STATUSES = ['active', 'pending_verification', 'pending_approval', 'denied'];

const userSchema = new Schema(
  {
    username: { type: String, required: true, unique: true, trim: true, lowercase: true },
    passwordHash: { type: String },
    // Permission keys (see core/permissions.js), e.g. ['admin'] or
    // ['directory.view']. Empty = can sign in but use no tools.
    permissions: { type: [String], default: [] },
    firstName: { type: String, trim: true },
    lastName: { type: String, trim: true },
    status: { type: String, enum: STATUSES, required: true, default: 'active' },
    emailVerifyToken: { type: String },
    emailVerifyTokenExpires: { type: Date },
    passwordSetupToken: { type: String },
    passwordSetupTokenExpires: { type: Date },
    // When the last password reset email went out - throttles the public
    // "forgot password" form so it can't be used to flood someone's inbox.
    passwordResetSentAt: { type: Date },
    // Global admins can opt out of "new registration awaiting approval"
    // emails; new admins default to receiving them.
    receiveAdminNotifications: { type: Boolean, default: true },
  },
  { timestamps: true },
);

export default mongoose.model('User', userSchema);
