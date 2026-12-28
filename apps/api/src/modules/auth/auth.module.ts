import { Module } from '@nestjs/common';

import { AuditModule } from '../../common/audit/audit.service.js';

import { AuthController } from './auth.controller.js';
import { AuthService } from './auth.service.js';
import { JwtAuthGuard } from './guards/jwt-auth.guard.js';
import { RolesGuard } from './guards/roles.guard.js';
import { IdentityController } from './identities/identity.controller.js';
import { IdentityService } from './identities/identity.service.js';
import { MagicLinkService } from './magic-link/magic-link.service.js';
import { OtpService } from './otp/otp.service.js';
import { SessionService } from './sessions/session.service.js';
import { SmsWebhookController } from './sms/sms-webhook.controller.js';
import { SmsModule } from './sms/sms.module.js';
import { TokenService } from './tokens/token.service.js';

/**
 * Phone OTP and email-link sign-in, identity linking, access/refresh tokens and
 * sessions (blueprint §2.5, §3.2).
 * Exports the guards that AppModule registers globally.
 */
@Module({
  imports: [AuditModule, SmsModule],
  controllers: [AuthController, IdentityController, SmsWebhookController],
  providers: [
    AuthService,
    OtpService,
    MagicLinkService,
    IdentityService,
    TokenService,
    SessionService,
    JwtAuthGuard,
    RolesGuard,
  ],
  exports: [IdentityService, JwtAuthGuard, RolesGuard, TokenService, SessionService, SmsModule],
})
export class AuthModule {}
