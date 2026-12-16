export const DONATION_KEY_PREFIX = 'DONATION#';
export const MAX_USER_ID_BYTES = 2048;
export const MAX_DONATION_ID_BYTES = 1024 - Buffer.byteLength(DONATION_KEY_PREFIX, 'utf8');
