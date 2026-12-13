import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { init } from 'hubsnag/node';
import { AppModule } from './app.module';
import { env } from './config/env';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import cookieParser from 'cookie-parser';
import { ZodValidationPipe } from 'nestjs-zod';
import { HttpExceptionFilter } from 'src/common/filters/http-exception.filter';

async function bootstrap() {
    if (env.PROJECT_HUB_KEY && env.NODE_ENV === 'production') {
        init({
            apiKey: env.PROJECT_HUB_KEY,
            endpoint: env.PROJECT_HUB_ENDPOINT,
            environment: env.NODE_ENV,
            release: env.GIT_SHA,
        });
    }

    const app = await NestFactory.create<NestExpressApplication>(AppModule, {
        rawBody: true,
    });
    // One reverse proxy in front: take the client IP from X-Forwarded-For, so rate limits are per visitor.
    app.set('trust proxy', 1);
    app.use(cookieParser());
    const allowedOrigins = [
        env.FRONTEND_URL,
        'http://localhost:3000',
        'http://127.0.0.1:3000',
        ...(process.env.ADDITIONAL_ALLOWED_ORIGINS
            ? process.env.ADDITIONAL_ALLOWED_ORIGINS.split(',').map((o) => o.trim())
            : []),
    ].filter(Boolean);

    const isTrustedVercelPreview = (candidateOrigin: string) => {
        if (!env.FRONTEND_URL) return false;
        try {
            const parsed = new URL(env.FRONTEND_URL);
            if (parsed.hostname.endsWith('.vercel.app')) {
                const projectPrefix = parsed.hostname.replace('.vercel.app', '').split('-git-')[0];
                const candidateHost = new URL(candidateOrigin).hostname;
                return (
                    candidateHost.endsWith('.vercel.app') &&
                    (candidateHost === parsed.hostname || candidateHost.startsWith(`${projectPrefix}-`))
                );
            }
        } catch {
            return false;
        }
        return false;
    };

    app.enableCors({
        origin: (
            origin: string | undefined,
            callback: (err: Error | null, allow?: boolean) => void,
        ) => {
            // Allow requests with no origin (e.g., mobile apps, curl, server-to-server)
            if (!origin) return callback(null, true);
            if (
                allowedOrigins.includes(origin) ||
                isTrustedVercelPreview(origin) ||
                process.env.NODE_ENV !== 'production'
            ) {
                return callback(null, true);
            }
            callback(new Error(`Origin ${origin} not allowed by CORS`));
        },
        credentials: true,
    });

    const config = new DocumentBuilder()
        .setTitle('API Documentation')
        .setDescription('The API description')
        .setVersion('1.0')
        .build();

    const document = SwaggerModule.createDocument(app, config);
    SwaggerModule.setup('api-docs', app, document);
    SwaggerModule.setup('api/docs', app, document);
    app.setGlobalPrefix('api');
    app.useGlobalPipes(new ZodValidationPipe());
    app.useGlobalFilters(new HttpExceptionFilter());

    const port = Number(env.PORT) || 4000;
    await app.listen(port, '0.0.0.0', () => {
        console.log(`🚀 Server running on port ${port} | host: 0.0.0.0 | env: ${env.NODE_ENV}`);
    });
}

bootstrap();
