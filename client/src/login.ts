import type { Auth, User } from 'firebase/auth';
import { FIREBASE } from '../../shared/firebase.ts';

// Google login through Firebase. The browser stays signed in; the game server checks a fresh token when a room is entered.
const ON = import.meta.env.VITE_LOGIN !== 'off'; // off: for trying the game alone with fake players

export class Login {
  name = '';
  known = !ON;      // false until Firebase has said who is signed in
  busy = false;
  problem: '' | 'load' | 'popup' | 'domain' | 'other' = '';
  /** Google refuses to work inside the browsers of Facebook, Messenger and Instagram. */
  readonly inApp = /FBAN|FBAV|FB_IAB|Instagram/.test(navigator.userAgent);
  private user: User | null = null;
  private auth?: Auth;
  private sdk?: typeof import('firebase/auth');

  constructor(private onChange: () => void) { if (ON) void this.load(); }

  get signedIn() { return !!this.user; }
  /** True when a room may be entered: signed in, or this build works without login. */
  get ready() { return !ON || !!this.user; }
  /** Proof for the game server; Firebase renews it every hour by itself. */
  async token() { try { return (await this.user?.getIdToken()) ?? ''; } catch { return ''; } }

  private async load() {
    try {
      const [{ initializeApp }, sdk] = await Promise.all([import('firebase/app'), import('firebase/auth')]);
      this.sdk = sdk;
      this.auth = sdk.initializeAuth(initializeApp(FIREBASE), {
        persistence: [sdk.indexedDBLocalPersistence, sdk.browserLocalPersistence], popupRedirectResolver: sdk.browserPopupRedirectResolver,
      });
      sdk.onAuthStateChanged(this.auth, (user) => {
        this.user = user; this.name = user?.displayName?.trim().split(/\s+/)[0] ?? '';
        this.known = true; this.onChange();
      });
    } catch { this.problem = 'load'; this.known = true; this.onChange(); }
  }

  async in() {
    if (!this.auth || !this.sdk || this.busy) return;
    const { GoogleAuthProvider, signInWithPopup } = this.sdk, google = new GoogleAuthProvider();
    google.setCustomParameters({ prompt: 'select_account' }); // shared computers: always ask which account
    this.busy = true; this.problem = ''; this.onChange();
    try { await signInWithPopup(this.auth, google); } catch (e) {
      const code = (e as { code?: string }).code ?? '';
      console.warn('Google login:', code);
      this.problem = /popup-closed|cancelled-popup/.test(code) ? '' : /popup-blocked/.test(code) ? 'popup' : /unauthorized-domain/.test(code) ? 'domain' : 'other';
    }
    this.busy = false; this.onChange();
  }

  async out() { if (this.auth) await this.sdk!.signOut(this.auth); }
}
