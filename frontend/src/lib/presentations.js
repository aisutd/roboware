// The six team presentations (RoboWare-Booklets / RoboWare-Vault), each with a live demo tab in the nav.
export const PRESENTATIONS = [
  { id: 'demo-1', part: 1, role: 'World Builder', short: 'World', title: 'The Warehouse World', icon: 'floor' },
  { id: 'demo-2', part: 2, role: 'Navigator', short: 'Navigator', title: 'Pathfinding and Learning', icon: 'paths' },
  { id: 'demo-3', part: 3, role: 'Simulation Engineer', short: 'Engine', title: 'The Simulation Engine', icon: 'step' },
  { id: 'demo-4', part: 4, role: 'Platform Engineer', short: 'Platform', title: 'Backend Platform', icon: 'upload' },
  { id: 'demo-5', part: 5, role: 'Frontend Engineer', short: 'Frontend', title: 'Frontend Application', icon: 'panels' },
  { id: 'demo-6', part: 6, role: 'Experience Engineer', short: 'Experience', title: 'Living Map and Experience', icon: 'music' },
];

export const isPresentation = (view) => PRESENTATIONS.some((p) => p.id === view);
