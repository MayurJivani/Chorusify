import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { requestMagicLink, verifyMagicLink } from '../api/auth';
import { useSession } from '../hooks/useSession';
import { useToast } from '../hooks/useToast';
import { usePageTitle } from '../hooks/usePageTitle';
import { RequestForm, useHashToken } from './ForgotPasswordPage';

export function MagicLinkPage() {
  usePageTitle('Sign-in Link');

  const token = useHashToken();

  if (token) {
    return <MagicLanding token={token} />;
  }

  return (
    <RequestForm
      title="Email me a sign-in link"
      button="Send sign-in link"
      sentText="If an account exists with that email, you'll receive a sign-in link."
      send={requestMagicLink}
    />
  );
}

function MagicLanding({ token }: { token: string }) {
  const { loading, refreshUser } = useSession();
  const navigate = useNavigate();
  const { toast } = useToast();
  const [error, setError] = useState('');
  // The token works once, so StrictMode's second effect run must not spend it again.
  const started = useRef(false);

  useEffect(() => {
    // Wait for the provider's CSRF prime and first getMe, or the POST lacks its CSRF header and a
    // late getMe with the old guest cookie can replace the new session cookie.
    if (loading || started.current) return;
    started.current = true;
    verifyMagicLink(token)
      .then(async () => {
        await refreshUser();
        toast('Welcome back!', 'success');
        navigate('/', { replace: true });
      })
      .catch((err: unknown) => setError((err as Error).message));
  }, [loading, token, refreshUser, toast, navigate]);

  return (
    <div className="mx-auto flex min-h-full max-w-sm flex-col items-center justify-center gap-4 px-4 py-8 text-center">
      {error ? (
        <>
          <p className="text-sm text-red-400">{error}</p>
          <Link to="/magic-link" className="text-sm text-chorusify-accent hover:underline">
            Send a new link
          </Link>
        </>
      ) : (
        <p className="text-sm text-slate-300">Signing you in...</p>
      )}
    </div>
  );
}
