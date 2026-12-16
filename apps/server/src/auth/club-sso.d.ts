export declare const CALLBACK_PATH: '/auth/club/callback';
export declare const STATE_COOKIE: 'club_sso_state';
export type ClubPlayer = { sub: string; email: string; name: string | null };
export declare function createClubSso(o: {
  client: string;
  publicUrl: string;
  clubUrl?: string;
  fetchKeys?: () => Promise<unknown>;
}): {
  callback: string;
  start(o?: { silent?: boolean }): { url: string; state: string };
  finish(query: Record<string, unknown>, stateCookie: string | undefined): Promise<ClubPlayer>;
};
