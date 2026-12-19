import {useStore} from './store';
import {S} from '../core/strings';
import {Spinner} from './Spinner';

/** Header: logo + name, "Sign in" button or the signed-in user with "Sign out". */
export function AccountCard() {
  const userName = useStore((s) => s.prefs.auth?.userName);
  const userEmail = useStore((s) => s.prefs.auth?.userEmail);
  const authInProgress = useStore((s) => s.authInProgress);
  const authFailed = useStore((s) => s.authFailed);
  const signIn = useStore((s) => s.signIn);
  const signOut = useStore((s) => s.signOut);

  const signedIn = userEmail !== undefined;

  return (
    <header class="header">
      <div class="brand">
        <img class="brand-logo" src="images/icon48.png" alt="" width="28" height="28" />
        <h1 class="brand-name">{S.appName}</h1>
      </div>
      <div class="account">
        {signedIn ? (
          <>
            <span class="account-name" title={S.signedInAs(userEmail)} data-testid="user-name">
              {userName || userEmail}
            </span>
            <button type="button" class="btn" onClick={signOut} data-testid="sign-out">
              {S.signOut}
            </button>
          </>
        ) : (
          <button
            type="button"
            class="btn btn-primary"
            onClick={() => void signIn()}
            disabled={authInProgress}
            aria-busy={authInProgress}
            title={S.signInTitle}
            data-testid="sign-in"
          >
            {authInProgress && <Spinner />}
            <span>{authInProgress ? S.signingIn : S.signIn}</span>
          </button>
        )}
      </div>
      {authFailed && (
        <p class="error" role="alert">
          {S.signInFailed}
        </p>
      )}
    </header>
  );
}
