export interface Mail {
  subject: string;
  html: string;
  text: string;
}
export interface Button {
  label: string;
  url: string;
}
export interface LayoutParts {
  app: string;
  subject: string;
  title?: string;
  lines?: string[];
  button?: Button;
  note?: string;
  image?: string;
  preheader?: string;
  unsubscribe?: boolean;
}

export interface Theme {
  dark?: boolean;
  caps?: boolean;
  /** Logo PNG file under assets/mail/ and its width at 32px tall. */
  logo: [string, number];
  /** Google Fonts css2 family specs. */
  fonts?: string[];
  bg: string;
  card: string;
  ink: string;
  muted: string;
  accent: string;
  accentInk: string;
  stripe?: string;
  font: string;
  display: string;
}
/** Keyed by the `app` name; unknown apps use `default`. */
export const THEMES: Record<string, Theme>;

export const DEFAULT_FROM: string;
export function parseSender(from: string): { name?: string; email: string };
export function layout(parts: LayoutParts): Mail;

export function passwordReset(o: { app: string; url: string; minutes?: number }): Mail;
export function verifyEmail(o: { app: string; url: string; hours?: number }): Mail;
export function update(o: { app: string; subject: string; title?: string; lines: string[]; button?: Button; note?: string; image?: string }): Mail;
export function postcard(o: { app: string; image: string; message: string; from: string; subject?: string }): Mail;

export interface Mailer {
  enabled: boolean;
  send(to: string | string[], mail: Mail, opts?: { replyTo?: string; tags?: string[] }): Promise<string | null>;
  campaign(o: { name?: string; listIds: number[]; scheduledAt?: Date | string } & (Mail | Omit<LayoutParts, 'app'>)): Promise<number>;
}
export function createMailer(o?: { apiKey?: string; from?: string; app?: string; log?: { warn?: (msg: string) => void } }): Mailer;
