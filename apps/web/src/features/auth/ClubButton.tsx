import { useLocation } from 'react-router-dom';
import { useSession } from '../../hooks/useSession';

/** Nil, the Futile Club cat ("face" pose from Club's Cat.astro). */
function NilCat() {
  return (
    <svg viewBox="0 0 100 100" aria-hidden="true" className="club-record__cat">
      <path
        fill="#ff2d87"
        stroke="#f7f1e6"
        strokeWidth="4"
        strokeLinejoin="round"
        paintOrder="stroke"
        d="M18 6 L35 30 Q50 25 65 30 L82 6 L86 40 Q93 52 87 63 L96 66 L85 71 L90 81 L77 79 L71 93 L61 83 L50 96 L39 83 L29 93 L23 79 L10 81 L15 71 L4 66 L13 63 Q7 52 14 40 Z"
      />
      <path fill="#ffffff" opacity="0.35" d="M22 16 L31 30 Q26 33 23 38 Z" />
      <g fill="none" stroke="#0e0b12" strokeWidth="3.2" strokeLinecap="round">
        <path d="M28 50 Q35 45 42 50" />
        <path d="M42 61 Q46 66 50 62 Q54 66 58 61" />
        <path d="M24 60 L6 57 M24 64 L7 66 M76 60 L94 57 M76 64 L93 66" />
      </g>
      <path fill="#0e0b12" d="M47 56 L53 56 L50 59 Z" />
      <path
        className="club-record__star"
        fill="#0e0b12"
        d="M65 37 L68 45 L76 45 L70 50 L72 58 L65 53 L58 58 L60 50 L54 45 L62 45 Z"
      />
    </svg>
  );
}

/** "Sign in with Futile Club" as a vinyl single with Nil on the label; the linked name once signed in. */
export function ClubButton({
  label = 'Sign in with Futile Club',
  returnTo,
}: {
  label?: string;
  returnTo?: string;
}) {
  const { user } = useSession();
  const { pathname, search } = useLocation();

  if (user?.club) {
    return (
      <p className="club-record club-record--on">
        <span className="club-record__disc">
          <NilCat />
        </span>
        <span>
          {user.displayName} · <span className="club-record__brand">Futile Club</span>
        </span>
      </p>
    );
  }
  return (
    <a
      href={`/auth/club/start?return=${encodeURIComponent(returnTo ?? pathname + search)}`}
      className="club-record"
    >
      <span className="club-record__disc">
        <NilCat />
      </span>
      {label}
    </a>
  );
}
