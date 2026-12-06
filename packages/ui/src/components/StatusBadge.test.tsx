import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { StatusBadge } from './StatusBadge';

describe('StatusBadge', () => {
  it('uses the approved colour', () => {
    const html = renderToStaticMarkup(<StatusBadge status="Approved" />);
    expect(html).toContain('bg-emerald-100');
    expect(html).toContain('approved');
  });

  it('turns snake_case statuses into words', () => {
    expect(renderToStaticMarkup(<StatusBadge status="completed_with_errors" />)).toContain(
      'completed with errors',
    );
  });

  it('falls back to a neutral style for unknown statuses', () => {
    expect(renderToStaticMarkup(<StatusBadge status="mystery" />)).toContain('bg-surface-3');
  });
});
