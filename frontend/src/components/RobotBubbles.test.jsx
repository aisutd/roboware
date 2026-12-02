import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { ThoughtBubble } from './RobotBubbles';

const robot = (patch) => ({ id: 'R1', x: 3, y: 3, path: [[4, 3]], q_scores: { up: 1, down: 0, left: 0, right: 2 }, fallback_leg: false, ...patch });
const tag = (props) => renderToStaticMarkup(createElement(ThoughtBubble, props)).match(/thought-source is-(\w+)">([^<]+)</).slice(1);

describe('thought bubble', () => {
  it('names the planner the backend actually chose, even in hybrid mode', () => {
    expect(tag({ robot: robot({ next_source: 'q' }), routingMode: 'hybrid' })).toEqual(['q', 'Q']);
    expect(tag({ robot: robot({ next_source: 'astar' }), routingMode: 'hybrid' })).toEqual(['astar', 'A*']);
    expect(tag({ robot: robot({ next_source: 'detour' }), routingMode: 'q_only' })).toEqual(['astar', 'A*']);
  });

  it('points the arrow at the next cell', () => {
    expect(renderToStaticMarkup(createElement(ThoughtBubble, { robot: robot({ next_source: 'q' }), routingMode: 'hybrid' }))).toContain('M6 3h1v1h-1z');
  });

  it('shows nothing when the robot is not going anywhere', () => {
    expect(renderToStaticMarkup(createElement(ThoughtBubble, { robot: robot({ path: [], next_source: null }), routingMode: 'hybrid' }))).toBe('');
  });
});
