import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { CompactDock } from './CompactDock';

describe('compact panel dock', () => {
  const render = (props = {}) => renderToStaticMarkup(createElement(CompactDock, {
    robots: [{ id: 'R1' }, { id: 'R2' }, { id: 'R3' }],
    orders: [{ id: 'A', status: 'queued' }, { id: 'B', status: 'delivered' }, { id: 'C', status: 'failed' }, { id: 'D', status: 'packing' }],
    onOpen: () => {}, onExpand: () => {}, ...props,
  }));

  it('offers an expand button and one button per panel', () => {
    const html = render();
    expect(html).toContain('aria-label="Expand panels"');
    expect(html).toContain('aria-label="Open stats"');
    expect(html).toContain('aria-label="Open robots, 3 robots"');
    expect(html).toContain('aria-label="Open orders, 2 open orders"');
  });

  it('counts only open orders', () => {
    const html = render();
    expect([...html.matchAll(/class="win-count">(\d+)</g)].map((m) => m[1])).toEqual(['3', '2']);
  });
});
