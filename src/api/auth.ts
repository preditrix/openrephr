// Google sign-in (code flow). Used by bg (launchWebAuthFlow) and the side panel (button handler).
// Not imported by the content script.
import {exchangeAuthCode} from './api';
import {AuthRequest, AuthResponse, MT} from '../core/common';

// Google OAuth client of the published extension (forks need their own); the redirect URI
// https://<extension id>.chromiumapp.org must be registered in the Google Cloud console.
const CLIENT_ID = '351753495497-5r35rpkeunjpkda6a5afuu69v65vr0am.apps.googleusercontent.com';
const SCOPES = 'profile email';

/** bg: open the Google consent window → authorization code, or null (cancelled/failed). */
export function launchWebAuthFlow(): Promise<AuthRequest | null> {
  return new Promise((resolve) => {
    // Must match the redirectUri sent to the server: no trailing slash.
    const redirectUri = `https://${chrome.runtime.id}.chromiumapp.org`;
    const url = new URL('https://accounts.google.com/o/oauth2/auth');
    url.searchParams.set('state', crypto.randomUUID());
    url.searchParams.set('client_id', CLIENT_ID);
    url.searchParams.set('redirect_uri', redirectUri);
    url.searchParams.set('scope', SCOPES);
    url.searchParams.set('response_type', 'code');
    url.searchParams.set('access_type', 'offline');
    url.searchParams.set('include_granted_scopes', 'true');
    url.searchParams.set('prompt', 'consent');

    chrome.identity.launchWebAuthFlow({ url: url.href, interactive: true }, (redirectUrl) => {
      if (chrome.runtime.lastError || !redirectUrl) {
        console.warn('[airephr] WebAuthFlow failed:', chrome.runtime.lastError?.message);
        return resolve(null);
      }
      const code = new URL(redirectUrl).searchParams.get('code');
      resolve(code ? { code, redirectUri } : null);
    });
  });
}

/** Side panel: bg runs the Google flow, then the panel exchanges the code with our server. */
export async function signIn(): Promise<AuthResponse | null> {
  const reply = (await chrome.runtime.sendMessage({ type: MT.START_AUTH })) as { result: AuthRequest | null } | undefined;
  if (!reply?.result) return null;
  return exchangeAuthCode(reply.result);
}
