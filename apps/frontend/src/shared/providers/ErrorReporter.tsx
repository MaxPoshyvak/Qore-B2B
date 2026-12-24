'use client';

import { init } from 'hubsnag/browser';

const apiKey = process.env.NEXT_PUBLIC_PROJECT_HUB_KEY;

// Starts browser error tracking once. Safe on the server: init returns a disabled client there.
if (typeof window !== 'undefined' && apiKey) {
    init({
        apiKey,
        endpoint: process.env.NEXT_PUBLIC_PROJECT_HUB_ENDPOINT ?? 'https://project-hub.88-96-34-23.sslip.io/api',
        environment: process.env.NODE_ENV,
        release: process.env.NEXT_PUBLIC_GIT_SHA,
    });
}

export function ErrorReporter() {
    return null;
}
