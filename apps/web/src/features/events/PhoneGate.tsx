import { useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { Disc } from '../game/Disc';

// Portrait phones by width, landscape phones by a short touch screen. Tablets (768+) pass.
const PHONE = '(max-width: 700px), (max-height: 500px) and (pointer: coarse)';
const KEY = 'chorus-tv-gate';

/** Stands in for a big-screen view on a phone, with a quiet way through for anyone who insists. */
export function PhoneGate({ code, children }: { code: string; children: ReactNode }) {
  const [open, setOpen] = useState(
    () => sessionStorage.getItem(KEY) === '1' || !window.matchMedia?.(PHONE).matches,
  );
  if (open) return children;
  return (
    <main className="flex min-h-dvh flex-col items-center justify-center gap-6 bg-chorusify-bg px-6 py-10 text-center text-white">
      <Disc size={96} arm />
      <h1 className="text-2xl font-extrabold">This screen is made for a TV or laptop</h1>
      {code ? (
        <>
          <p className="font-mono text-5xl font-black tracking-[0.2em] text-chorusify-accent2">
            {code}
          </p>
          <p className="max-w-xs text-sm text-slate-400">
            On a laptop or TV, open {window.location.host}, sign in and press Open screen in this
            event&rsquo;s console. Players join with code {code}.
          </p>
          <Link to={`/room/${code}`} className="btn-primary">
            Join as a player
          </Link>
        </>
      ) : (
        <p className="max-w-xs text-sm text-slate-400">
          Open {window.location.host} on a laptop or TV.
        </p>
      )}
      <button
        type="button"
        onClick={() => {
          sessionStorage.setItem(KEY, '1');
          setOpen(true);
        }}
        className="text-xs text-slate-500 underline-offset-4 hover:text-slate-300 hover:underline"
      >
        Proceed anyway
      </button>
    </main>
  );
}
