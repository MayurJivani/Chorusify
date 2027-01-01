/** The host's "<name> wants their seat back" card: someone typed a dropped player's name on a new device. */
export function RejoinPrompt({
  requests,
  onAnswer,
}: {
  requests: { id: string; name: string }[];
  onAnswer: (requestId: string, allow: boolean) => void;
}) {
  if (requests.length === 0) return null;
  return (
    <div className="fixed inset-x-0 top-4 z-50 flex flex-col items-center gap-2 px-4">
      {requests.map((r) => (
        <div
          key={r.id}
          role="alertdialog"
          aria-label={`${r.name} wants their seat back`}
          className="glass flex w-full max-w-sm flex-col gap-3 rounded-2xl p-4 text-center"
        >
          <p className="text-sm text-white">
            <span className="font-bold">{r.name}</span> wants their seat back
          </p>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => onAnswer(r.id, false)}
              className="btn-secondary flex-1"
            >
              Deny
            </button>
            <button
              type="button"
              onClick={() => onAnswer(r.id, true)}
              className="btn-primary flex-1 !rounded-xl"
            >
              Allow
            </button>
          </div>
        </div>
      ))}
    </div>
  );
}
