// Google login. The browser gets a signed token from Firebase; here its signature, receiver and age are checked.
// Only the account number is used, and only in memory: no e-mail or real name is stored or sent to other players.
import { ErrorCode, ServerError } from '@colyseus/core';
import { createRemoteJWKSet, jwtVerify } from 'jose';
import { FIREBASE } from '../../shared/firebase.ts';

const OFF = process.env.LOGIN === 'off'; // own computer, fake players and tests
const KEYS = createRemoteJWKSet(new URL(process.env.LOGIN_KEYS_URL || 'https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com')); // other keys only in tests
if (OFF && process.env.RENDER) throw new Error('LOGIN=off is only for your own computer: online, anybody could play without a login.');
if (OFF) console.log('Login is off: anybody can enter');

export interface Account { sub: string }

/** The account behind a token, or `true` when login is switched off. */
export async function checkLogin(token: unknown): Promise<Account | true> {
  if (OFF) return true;
  try {
    if (typeof token !== 'string' || token.length > 8192) throw new Error('no token');
    const { payload } = await jwtVerify(token, KEYS, {
      audience: FIREBASE.projectId, issuer: `https://securetoken.google.com/${FIREBASE.projectId}`, algorithms: ['RS256'], requiredClaims: ['exp', 'sub'], clockTolerance: 30,
    });
    if (!payload.sub || (payload.firebase as { sign_in_provider?: string } | undefined)?.sign_in_provider !== 'google.com') throw new Error('not a Google login');
    return { sub: payload.sub };
  } catch (e) {
    if ((e as { code?: string }).code === 'ERR_JWKS_TIMEOUT' || e instanceof TypeError) console.error('Login keys could not be loaded:', (e as Error).message);
    throw new ServerError(ErrorCode.AUTH_FAILED, 'login needed');
  }
}
