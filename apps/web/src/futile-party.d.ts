/** https://club.futile.studio/party.js. Absent when that host is unreachable. */
interface Window {
  FutileParty?: {
    active: boolean;
    isHost: boolean;
    name: string | null;
    code: string | null;
    room(code: string): void;
    caps(list: string[]): void;
    on(cmd: string, fn: (arg?: unknown) => void): void;
    results(
      rows: { name: string; score: number; team?: string; role?: string }[],
      opts?: { rounds?: number; highlights?: string[]; over?: boolean },
    ): void;
    back(): void;
  };
}
