import { PixelIcon } from './PixelIcon';

const isOpen = (o) => o.status !== 'delivered' && o.status !== 'failed';

// The stats, robots and orders panels compressed into a slim icon strip on the right edge, so the
// warehouse gets nearly the whole screen. Each icon brings the panels back with that one unfolded.
export function CompactDock({ robots = [], orders = [], onOpen, onExpand }) {
  const openOrders = orders.filter(isOpen).length;
  const items = [
    { key: 'stats', icon: 'stats', label: 'Open stats', title: 'Stats' },
    { key: 'robots', icon: 'robot', label: `Open robots, ${robots.length} robots`, title: 'Robots', count: robots.length },
    { key: 'orders', icon: 'ticket', label: `Open orders, ${openOrders} open orders`, title: 'Orders', count: openOrders },
  ];
  return (
    <div className="compact-dock">
      <button type="button" className="dock-btn dock-expand" onClick={onExpand} aria-label="Expand panels" title="Expand panels (C)">
        <PixelIcon name="chevron" className="dock-expand-icon" />
      </button>
      {items.map(({ key, icon, label, title, count }) => (
        <button key={key} type="button" className="dock-btn" onClick={() => onOpen(key)} aria-label={label} title={title}>
          <PixelIcon name={icon} />
          {count != null && <span className="win-count">{count}</span>}
        </button>
      ))}
    </div>
  );
}
