import type { Instrumentation } from 'next';

// Reports server-side render and route handler errors to Project Hub.
export const onRequestError: Instrumentation.onRequestError = async (error, request) => {
    if (process.env.NEXT_RUNTIME !== 'nodejs' || !process.env.PROJECT_HUB_KEY) return;
    const { init, captureException, flush } = await import('hubsnag/node');
    init({
        apiKey: process.env.PROJECT_HUB_KEY,
        endpoint: process.env.PROJECT_HUB_ENDPOINT ?? 'https://project-hub.88-96-34-23.sslip.io/api',
        environment: process.env.NODE_ENV,
        release: process.env.VERCEL_GIT_COMMIT_SHA,
        captureGlobalErrors: false,
    });
    captureException(error, { path: request.path.split('?')[0], method: request.method });
    // Serverless functions can freeze right after the response.
    await flush(2000);
};
