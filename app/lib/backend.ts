/**
 * Whether the AWS backend (API Gateway, DynamoDB, Cognito) is reachable.
 *
 * The account behind the API went away: every route and the Cognito user pool
 * answer 404, so signing in, saving transcripts, the saved grade-scale library
 * and the dashboard cannot work. While this is `false` the site runs as an
 * offline GPA calculator: anything that would call AWS is blurred and inert,
 * and work is kept by downloading it to the computer instead.
 *
 * Flip it back to `true` when the backend is restored. Nothing else needs
 * changing; every control reads this one value.
 */
export const BACKEND_ENABLED = false;

/** Shown on controls that need the backend. */
export const OFFLINE_REASON =
  "Unavailable: the AWS backend is offline. Download your work to this computer instead.";
