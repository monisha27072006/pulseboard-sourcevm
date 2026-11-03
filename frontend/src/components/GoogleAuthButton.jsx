import { useEffect, useRef } from 'react';
import { GoogleMark } from './AuthShell';

const GOOGLE_SCRIPT_ID = 'google-identity-services';

function loadGoogleIdentity() {
  if (window.google?.accounts?.id) return Promise.resolve();

  return new Promise((resolve, reject) => {
    let script = document.getElementById(GOOGLE_SCRIPT_ID);
    if (!script) {
      script = document.createElement('script');
      script.id = GOOGLE_SCRIPT_ID;
      script.src = 'https://accounts.google.com/gsi/client';
      script.async = true;
      script.defer = true;
      document.head.appendChild(script);
    }

    script.addEventListener('load', resolve, { once: true });
    script.addEventListener('error', () => reject(new Error('Google sign-in could not be loaded.')), { once: true });
    if (window.google?.accounts?.id) resolve();
  });
}

export default function GoogleAuthButton({ onCredential, onError, onMissingConfig }) {
  const buttonRef = useRef(null);
  const callbacks = useRef({ onCredential, onError });
  const clientId = import.meta.env.VITE_GOOGLE_CLIENT_ID;

  callbacks.current = { onCredential, onError };

  useEffect(() => {
    if (!clientId || !buttonRef.current) return undefined;

    let mounted = true;
    loadGoogleIdentity()
      .then(() => {
        if (!mounted || !buttonRef.current) return;
        window.google.accounts.id.initialize({
          client_id: clientId,
          callback: (response) => {
            if (!response?.credential) {
              callbacks.current.onError(new Error('Google did not return an identity token.'));
              return;
            }
            callbacks.current.onCredential(response.credential);
          },
        });
        window.google.accounts.id.renderButton(buttonRef.current, {
          type: 'standard',
          theme: 'outline',
          size: 'large',
          text: 'continue_with',
          shape: 'rectangular',
          width: Math.max(240, Math.floor(buttonRef.current.clientWidth)),
          logo_alignment: 'left',
        });
      })
      .catch((error) => callbacks.current.onError(error));

    return () => { mounted = false; };
  }, [clientId]);

  if (!clientId) {
    return (
      <button className="auth-google-button" type="button" onClick={onMissingConfig}>
        <GoogleMark />
        Continue with Google
      </button>
    );
  }

  return <div className="google-auth-button" ref={buttonRef} />;
}
