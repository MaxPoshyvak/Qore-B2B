import { Injectable, Logger, UnauthorizedException, ConflictException, BadRequestException, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { JwtService } from '@nestjs/jwt';
import { MailerService } from '../mailer/mailer.service';
import * as bcrypt from 'bcrypt';
import * as crypto from 'crypto';
import { RegisterDto, LoginDto, VerifyOtpDto, ResendCodeDto, ForgotPasswordDto, ResetPasswordDto } from './dto/auth.dto';
import { env } from '../../config/env';
import { AuthSuccessResponse, VerificationSentResponse } from '@my-app/types';
import { User } from '@my-app/database';
import { AuthTokenPayload } from './auth-token';

const RESET_TTL_MS = 15 * 60 * 1000;

const VERIFICATION_TTL_MS = 15 * 60 * 1000;

@Injectable()
export class AuthService {
    private readonly logger = new Logger(AuthService.name);
    private readonly otpAttempts = new Map<string, number>();

    constructor(
        private readonly prisma: PrismaService,
        private readonly jwtService: JwtService,
        private readonly mailer: MailerService,
    ) {}

    private async generateTokens(user: Pick<User, 'id' | 'email' | 'password'>) {
        const accessPayload: AuthTokenPayload = { sub: user.id, email: user.email, type: 'access' };
        const refreshPayload: AuthTokenPayload = {
            sub: user.id,
            email: user.email,
            type: 'refresh',
            passwordVersion: this.getPasswordVersion(user.password),
        };
        const [accessToken, refreshToken] = await Promise.all([
            this.jwtService.signAsync(accessPayload, { secret: env.JWT_SECRET, expiresIn: '15m' }),
            this.jwtService.signAsync(refreshPayload, { secret: env.JWT_SECRET, expiresIn: '30d' }),
        ]);
        return { accessToken, refreshToken };
    }

    /** Changes together with the password, so a new password ends every older session. */
    private getPasswordVersion(passwordHash: string | null): string {
        return crypto
            .createHmac('sha256', env.JWT_SECRET)
            .update(`password-version:${passwordHash ?? ''}`)
            .digest('base64url')
            .slice(0, 22);
    }

    async register(dto: RegisterDto): Promise<AuthSuccessResponse> {
        const existingUser = await this.prisma.user.findUnique({ where: { email: dto.email } });
        if (existingUser) throw new ConflictException('User with this email already exists');

        const hashedPassword = await bcrypt.hash(dto.password, 10);
        const user = await this.prisma.user.create({
            data: { email: dto.email, password: hashedPassword, name: dto.name },
        });

        await this.issueAndSendVerification(user.id, user.email, user.name);

        const tokens = await this.generateTokens(user);

        return {
            success: true,
            data: {
                user: { id: user.id, name: user.name, email: user.email, image: user.image },
                accessToken: tokens.accessToken,
                refreshToken: tokens.refreshToken,
            },
        };
    }

    async login(dto: LoginDto): Promise<AuthSuccessResponse> {
        const user = await this.prisma.user.findUnique({ where: { email: dto.email } });
        if (!user || !user.password) throw new UnauthorizedException('Invalid credentials');

        const isPasswordValid = await bcrypt.compare(dto.password, user.password);
        if (!isPasswordValid) throw new UnauthorizedException('Invalid credentials');

        const tokens = await this.generateTokens(user);

        return {
            success: true,
            data: {
                user: { id: user.id, name: user.name, email: user.email, image: user.image },
                accessToken: tokens.accessToken,
                refreshToken: tokens.refreshToken,
            },
        };
    }

    // Для рефрешу можна створити окремий тип, наприклад RefreshSuccessResponse в @my-app/types
    async refreshTokens(refreshToken: string) {
        try {
            const payload = await this.jwtService.verifyAsync<AuthTokenPayload>(refreshToken, {
                secret: env.JWT_SECRET,
            });
            if (payload.type !== 'refresh') throw new UnauthorizedException('Invalid refresh token');

            const user = await this.prisma.user.findUnique({ where: { id: payload.sub } });
            if (!user || payload.passwordVersion !== this.getPasswordVersion(user.password)) {
                throw new UnauthorizedException('Invalid refresh token');
            }

            const tokens = await this.generateTokens(user);
            return { success: true, data: tokens };
        } catch (e) {
            throw new UnauthorizedException('Invalid refresh token');
        }
    }

    private generateOtp(): string {
        return String(crypto.randomInt(0, 1_000_000)).padStart(6, '0');
    }

    private generateMagicToken(): string {
        return crypto.randomBytes(32).toString('hex');
    }

    private async issueAndSendVerification(userId: string, email: string, name: string | null) {
        const otp = this.generateOtp();
        const token = this.generateMagicToken();
        const expiresAt = new Date(Date.now() + VERIFICATION_TTL_MS);

        await this.prisma.user.update({
            where: { id: userId },
            data: {
                emailVerifyOtp: otp,
                emailVerifyToken: token,
                emailVerifyExpiresAt: expiresAt,
            },
        });

        this.otpAttempts.delete(email.toLowerCase());

        const magicLink = `${env.FRONTEND_URL}/api/auth/verify-link?token=${token}`;

        // Fire-and-forget in background so register & resend-code HTTP responses return instantly
        this.mailer.sendVerificationEmail({ email, name, otp, magicLink }).catch((err) => {
            this.logger.error(`Failed to send verification email: ${err.message}`);
        });
    }

    async verifyOtp(dto: VerifyOtpDto): Promise<AuthSuccessResponse> {
        const user = await this.prisma.user.findUnique({ where: { email: dto.email } });
        if (!user) throw new NotFoundException('Account not found');

        // Tokens are only ever issued for a valid code. A verified account must log in with its password.
        if (user.isEmailVerified) {
            throw new BadRequestException('This email is already verified. Please log in.');
        }

        if (!user.emailVerifyOtp || !user.emailVerifyExpiresAt) {
            throw new BadRequestException('No verification code requested. Please resend.');
        }

        if (user.emailVerifyExpiresAt < new Date()) {
            throw new BadRequestException('Verification code expired. Please resend a new one.');
        }

        const normalizedEmail = user.email.toLowerCase();

        if (user.emailVerifyOtp !== dto.code) {
            const currentAttempts = (this.otpAttempts.get(normalizedEmail) || 0) + 1;
            this.otpAttempts.set(normalizedEmail, currentAttempts);

            if (currentAttempts >= 5) {
                this.otpAttempts.delete(normalizedEmail);
                await this.prisma.user.update({
                    where: { id: user.id },
                    data: {
                        emailVerifyOtp: null,
                        emailVerifyToken: null,
                        emailVerifyExpiresAt: null,
                    },
                });
                throw new BadRequestException(
                    'Too many invalid attempts. Your verification code has been invalidated for security. Please request a new code.',
                );
            }

            const remaining = 5 - currentAttempts;
            throw new BadRequestException(`Invalid verification code. ${remaining} attempt(s) remaining.`);
        }

        this.otpAttempts.delete(normalizedEmail);

        await this.prisma.user.update({
            where: { id: user.id },
            data: {
                isEmailVerified: true,
                emailVerifyOtp: null,
                emailVerifyToken: null,
                emailVerifyExpiresAt: null,
            },
        });

        const tokens = await this.generateTokens(user);
        return {
            success: true,
            data: {
                user: { id: user.id, name: user.name, email: user.email, image: user.image },
                accessToken: tokens.accessToken,
                refreshToken: tokens.refreshToken,
            },
        };
    }

    async verifyLink(token: string): Promise<string> {
        const user = await this.prisma.user.findFirst({ where: { emailVerifyToken: token } });
        if (!user) throw new BadRequestException('Invalid or already used verification link');

        if (!user.emailVerifyExpiresAt || user.emailVerifyExpiresAt < new Date()) {
            throw new BadRequestException('Verification link expired. Please request a new one.');
        }

        await this.prisma.user.update({
            where: { id: user.id },
            data: {
                isEmailVerified: true,
                emailVerifyOtp: null,
                emailVerifyToken: null,
                emailVerifyExpiresAt: null,
            },
        });

        return user.email;
    }

    async resendCode(dto: ResendCodeDto): Promise<VerificationSentResponse> {
        const user = await this.prisma.user.findUnique({ where: { email: dto.email } });
        if (!user) throw new NotFoundException('Account not found');
        if (user.isEmailVerified) {
            throw new BadRequestException('This email is already verified');
        }

        await this.issueAndSendVerification(user.id, user.email, user.name);

        return { success: true, message: 'A new verification code has been sent to your inbox.' };
    }

    private generateResetToken(): string {
        return crypto.randomBytes(32).toString('hex');
    }

    private hashToken(token: string): string {
        return crypto.createHash('sha256').update(token).digest('hex');
    }

    async forgotPassword(dto: ForgotPasswordDto): Promise<VerificationSentResponse> {
        // Always respond with success to prevent email enumeration.
        const user = await this.prisma.user.findUnique({ where: { email: dto.email } });

        if (user) {
            const rawToken = this.generateResetToken();
            const expiresAt = new Date(Date.now() + RESET_TTL_MS);

            await this.prisma.passwordResetToken.create({
                data: {
                    token: this.hashToken(rawToken),
                    userId: user.id,
                    expiresAt,
                },
            });

            const resetLink = `${env.FRONTEND_URL}/api/auth/reset-link?token=${rawToken}`;
            this.mailer.sendPasswordResetEmail({ email: user.email, name: user.name, resetLink }).catch((err) => {
                this.logger.error(`Failed to send password reset email: ${err.message}`);
            });
        }

        return {
            success: true,
            message: 'If an account exists for that email, a reset link is on its way.',
        };
    }

    async resetPassword(dto: ResetPasswordDto): Promise<VerificationSentResponse> {
        const record = await this.prisma.passwordResetToken.findUnique({
            where: { token: this.hashToken(dto.token) },
        });

        if (!record || record.expiresAt < new Date()) {
            throw new BadRequestException('This reset link is invalid or has expired.');
        }

        const hashedPassword = await bcrypt.hash(dto.newPassword, 10);

        await this.prisma.$transaction([
            this.prisma.user.update({
                where: { id: record.userId },
                data: { password: hashedPassword },
            }),
            // Older reset links must not outlive the change either.
            this.prisma.passwordResetToken.deleteMany({ where: { userId: record.userId } }),
        ]);

        return { success: true, message: 'Your password has been reset. You can now log in.' };
    }
}

