/** Access and refresh tokens share one secret, so `type` keeps them from replacing each other. */
export type AuthTokenPayload = {
    sub: string;
    email: string;
    type: 'access' | 'refresh';
    /** Refresh tokens only: ties the session to the password it was opened with. */
    passwordVersion?: string;
};
