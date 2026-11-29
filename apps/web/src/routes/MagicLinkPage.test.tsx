import { describe, it, expect, vi } from 'vitest';
import { render } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { MagicLinkPage } from './MagicLinkPage';

const session = vi.hoisted(() => ({ loading: true, refreshUser: vi.fn(async () => {}) }));
const verifyMagicLink = vi.hoisted(() => vi.fn(async () => ({})));

vi.mock('../hooks/useSession', () => ({ useSession: () => session }));
vi.mock('../hooks/useToast', () => ({ useToast: () => ({ toast: vi.fn() }) }));
vi.mock('../api/auth', () => ({ verifyMagicLink, requestMagicLink: vi.fn() }));

describe('MagicLinkPage', () => {
  it('spends the token only after the session has loaded', () => {
    window.location.hash = '#tok';
    const page = () => (
      <MemoryRouter>
        <MagicLinkPage />
      </MemoryRouter>
    );
    const { rerender } = render(page());
    expect(verifyMagicLink).not.toHaveBeenCalled();

    session.loading = false;
    rerender(page());
    expect(verifyMagicLink).toHaveBeenCalledExactlyOnceWith('tok');
  });
});
