"""Deterministic warehouse simulation: each step() advances the whole fleet by one tick."""

from __future__ import annotations

import random
from collections import deque

from .astar import distance_map, find_path, manhattan
from .collisions import resolve_moves
from .grid import ACTIONS, AISLE, CHARGER, DELTAS, PACKING, Layout
from .metrics import MetricsTracker
from .models import (
    ROBOT_COLORS,
    Cell,
    Hyperparameters,
    Order,
    OrderItem,
    Package,
    Robot,
    SessionConfig,
    Task,
)
from .orders import Inventory, OrderGenerator
from .q_learning import QTableSet, greedy_action, q_update, state_index
from .receiving import Receiving

MOVE_COST = 0.8
WAIT_COST = 0.1
CHARGE_RATE = 5.0
LOW_BATTERY = 20.0
DISPATCH_MIN_BATTERY = 35.0
CRITICAL_BATTERY = 10.0
PICK_TICKS = 1
PACK_TICKS = 3
LOAD_TICKS = 2  # lifting a pallet off the bay floor
SHELVE_TICKS = 2  # putting a pallet's stock on its shelf
STALE_PALLET = 60  # a pallet left this long on the bay floor jumps ahead of new orders
MAX_WAIT = 3
REVISIT_LIMIT = 2  # entering the same cell a third time on one leg means the policy is looping
PREVIEW_STEPS = 30
RECENT_FINISHED = 20
WORKING = ("picking", "packing", "loading", "restocking")
# Degrees clockwise; the UI draws the robot's nose pointing right at 0.
HEADINGS = {(1, 0): 0, (0, 1): 90, (-1, 0): 180, (0, -1): 270}


class Simulator:
    def __init__(self, layout: Layout, config: SessionConfig, qtables: QTableSet | None = None,
                 hyperparameters: Hyperparameters | None = None):
        self.layout = layout
        self.config = config
        self.hp = hyperparameters or Hyperparameters()
        if qtables is not None and (qtables.width, qtables.height) != (layout.width, layout.height):
            qtables = None  # tables from a different grid size cannot be indexed here; every leg uses A*
        if qtables is not None and config.online_learning:
            qtables = qtables.copy()
        self.qtables = qtables
        self.inventory = Inventory(layout.products)
        self.receiving = Receiving(layout, self.inventory, {p.sku: p.capacity for p in layout.products})
        self.generator = OrderGenerator(config.orders, [p.sku for p in layout.products],
                                        random.Random(config.orders.seed))
        self.destinations = set(layout.destinations())
        self.chargers = layout.cells_of(CHARGER)
        self.docks = layout.drop_offs()
        self.stations: dict[Cell, dict] = {c: {"occupant": None, "remaining": 0} for c in layout.cells_of(PACKING)}
        self.robots = self._spawn_robots(config.robot_count)
        self.metrics = MetricsTracker([r.id for r in self.robots])
        self.orders: dict[str, Order] = {}
        self.open_orders: dict[str, Order] = {}
        self.recent_finished: deque[Order] = deque(maxlen=RECENT_FINISHED)
        self.packages: dict[str, Package] = {}
        self.tick = 0
        self.finished = False
        self._order_seq = 0
        self._package_seq = 0
        self._pending: list[Order] = []
        self._dist_cache: dict[Cell, dict[Cell, int]] = {}

    # ------------------------------------------------------------------ public API

    def inject_order(self, items: list[dict] | None = None, priority: str = "normal") -> Order:
        order_id = self._next_order_id()
        if items:
            order = Order(order_id, [OrderItem(str(i["sku"]), int(i["qty"])) for i in items], priority, self.tick)
        else:
            order = self.generator.random_order(self.tick, order_id, priority)
        self._pending.append(order)
        return order

    def stop(self) -> None:
        self.finished = True

    def step(self) -> list[dict]:
        if self.finished:
            return []
        self.tick += 1
        events: list[dict] = []
        self._arrivals(events)
        self.receiving.step(self.tick, {r.pos for r in self.robots}, self._carried(), self._short_skus(), events)
        self._dispatch(events)
        positions = {r.id: r.pos for r in self.robots}
        priority = {r.id: self._priority(r, i) for i, r in enumerate(self.robots)}
        intents: dict[str, Cell] = {}
        for r in self.robots:
            r.q_step = None
            r.move_source = None
            if r.status == "idle" and self._needs_parking(r):
                spot = self._parking_spot(r)
                if spot is not None:
                    self._go(r, "parking", spot)
            nxt = self._plan(r, positions, priority, events)
            if nxt is not None:
                intents[r.id] = nxt
        moves, yielded = resolve_moves(positions, intents, priority)
        for r in self.robots:
            if r.id in moves:
                self._move(r, moves[r.id])
            elif r.id in yielded:
                r.yielding = True
                r.wait_ticks += 1
                r.battery = max(0.0, r.battery - WAIT_COST)
                self.metrics.record_wait()
            else:
                r.yielding = False
        for r in self.robots:
            self._work(r, events)
            self._battery_rules(r, events)
            self.metrics.record_robot_tick(r.id, self._activity(r))
        self._check_stop()
        return events

    def distance(self, a: Cell, b: Cell) -> int:
        dist = self._dist_cache.get(b)
        if dist is None:
            dist = self._dist_cache[b] = distance_map(self.layout, b)
        return dist.get(a, 10**6)

    def live_stats(self) -> dict:
        queued = sum(1 for o in self.open_orders.values() if o.status == "queued")
        return {**self.metrics.live(
            self.tick, queued, len(self.open_orders) - queued,
            sum(r.battery for r in self.robots) / len(self.robots),
            sum(r.status == "charging" for r in self.robots),
            sum(r.status == "idle" for r in self.robots),
        ), "restocked": self.receiving.restocked, "truck_deliveries": self.receiving.deliveries}

    def summary(self) -> dict:
        return {**self.metrics.summary(self.tick), "restocked": self.receiving.restocked,
                "truck_deliveries": self.receiving.deliveries}

    def snapshot(self, events: list[dict] | None = None) -> dict:
        return {
            "tick": self.tick,
            "finished": self.finished,
            "routing_mode": self.config.routing_mode,
            "robots": [self._robot_view(r) for r in self.robots],
            "orders": [o.to_dict() for o in self.open_orders.values()]
            + [o.to_dict() for o in reversed(self.recent_finished)],
            "stations": [{"x": c[0], "y": c[1], "occupant": s["occupant"], "remaining": s["remaining"]}
                         for c, s in self.stations.items()],
            "stock": dict(self.inventory.stock),
            "receiving": self.receiving.view(self._carried()),
            "stats": self.live_stats(),
            "events": list(events or []),
        }

    # ------------------------------------------------------------------ setup & orders

    def _spawn_robots(self, count: int) -> list[Robot]:
        count = max(1, min(len(ROBOT_COLORS), count))
        seen = set(self.chargers)
        queue = deque(self.chargers)
        spots: list[Cell] = []
        while queue and len(spots) < count:
            cell = queue.popleft()
            if self.layout.cell_type(cell) == AISLE and cell not in self.destinations:
                spots.append(cell)
            for n in self.layout.neighbors(cell):
                if n not in seen:
                    seen.add(n)
                    queue.append(n)
        return [Robot(id=f"R{i + 1}", pos=spot, color=ROBOT_COLORS[i]) for i, spot in enumerate(spots)]

    def _next_order_id(self) -> str:
        self._order_seq += 1
        return f"ORD-{self._order_seq:04d}"

    def _arrivals(self, events: list[dict]) -> None:
        new = self.generator.maybe_generate(self.tick, self._next_order_id) + self._pending
        self._pending = []
        for order in new:
            self.orders[order.id] = order
            self.open_orders[order.id] = order
            events.append({"type": "order_created", "order": order.id, "priority": order.priority})

    def _close(self, order: Order) -> None:
        self.open_orders.pop(order.id, None)
        self.recent_finished.append(order)

    def _carried(self) -> list:
        return [r.pallet for r in self.robots if r.pallet is not None and r.pallet.cell is None]

    def _short_skus(self) -> set[str]:
        """Products that waiting orders need more of than the shelves have."""
        return {i.sku for o in self.open_orders.values() if o.waiting_stock for i in o.items
                if self.inventory.available(i.sku) < i.qty}

    def _free_robots(self) -> list[Robot]:
        return [r for r in self.robots if r.status in ("idle", "parking") and r.battery > DISPATCH_MIN_BATTERY]

    def _assign_pallets(self, events: list[dict], urgent_only: bool) -> None:
        """Urgent pallets go before orders: ones that waiting orders need, ones holding up a full bay, and
        ones that have sat too long. The rest go to whoever is still free after the orders."""
        short = self._short_skus()
        jammed = self.receiving.blocked()
        for pallet in sorted(self.receiving.open_pallets(), key=lambda p: (p.sku not in short, p.dropped_tick, p.id)):
            urgent = pallet.sku in short or jammed or self.tick - pallet.dropped_tick >= STALE_PALLET
            if urgent_only and not urgent:
                continue
            free = self._free_robots()
            if not free:
                return
            robot = min(free, key=lambda r: (self.distance(r.pos, pallet.cell), r.id))
            pallet.robot_id = robot.id
            robot.pallet = pallet
            self._go(robot, "to_unload", pallet.cell)
            events.append({"type": "restock_assigned", "robot": robot.id, "pallet": pallet.id, "sku": pallet.sku})

    def _dispatch(self, events: list[dict]) -> None:
        self._assign_pallets(events, urgent_only=True)
        queued = sorted((o for o in self.open_orders.values() if o.status == "queued"),
                        key=lambda o: (o.priority != "rush", o.created_tick, o.id))
        for order in queued:
            if not self.inventory.can_fulfill(order.items) and self.receiving.active:
                if not order.waiting_stock:
                    order.waiting_stock = True
                    events.append({"type": "order_waiting_stock", "order": order.id})
                continue
            if not self.inventory.can_fulfill(order.items):
                order.fail_reason = "out_of_stock"
                order.set_status("failed", self.tick)
                self._close(order)
                self.metrics.record_failure()
                events.append({"type": "order_failed", "order": order.id, "reason": "out_of_stock"})
                continue
            free = self._free_robots()
            if not free:
                continue
            order.waiting_stock = False
            grouped: dict[Cell, list[OrderItem]] = {}
            for item in order.items:
                grouped.setdefault(self.inventory.face[item.sku], []).append(item)
            robot = min(free, key=lambda r: (min(self.distance(r.pos, f) for f in grouped), r.id))
            stops = self._order_stops(robot.pos, grouped)
            self.inventory.reserve(order.items)
            order.robot_id = robot.id
            order.set_status("assigned", self.tick)
            robot.task = Task(order.id, stops)
            self._go(robot, "to_pick", stops[0][0])
            events.append({"type": "order_assigned", "order": order.id, "robot": robot.id})
        self._assign_pallets(events, urgent_only=False)

    def _order_stops(self, start: Cell, grouped: dict[Cell, list[OrderItem]]) -> list[tuple[Cell, list[OrderItem]]]:
        remaining = dict(grouped)
        pos = start
        stops = []
        while remaining:
            face = min(remaining, key=lambda f: (self.distance(pos, f), f))
            stops.append((face, remaining.pop(face)))
            pos = face
        return stops

    # ------------------------------------------------------------------ movement

    def _go(self, r: Robot, status: str, target: Cell | None) -> None:
        r.status = status
        if target != r.target:
            r.target = target
            r.path = []
            r.detour = []
            r.visit_counts = {}
            r.fallback_leg = False
            r.leg_steps = 0
            r.leg_optimal = self.distance(r.pos, target) if target is not None else 0
            r.wait_ticks = 0

    def _priority(self, r: Robot, index: int) -> tuple:
        rush = r.task is not None and self.orders[r.task.order_id].priority == "rush"
        return (r.battery >= CRITICAL_BATTERY, not rush, not (r.carrying or r.package_id or self._loaded(r)), index)

    @staticmethod
    def _loaded(r: Robot) -> bool:
        return r.pallet is not None and r.pallet.cell is None

    def _busy(self, cell: Cell, rid: str) -> bool:
        station = self.stations.get(cell)
        if station is not None and station["occupant"] not in (None, rid):
            return True
        return any(o.id != rid and o.pos == cell and o.status == "charging" for o in self.robots)

    def _patience(self, r: Robot, priority: dict[str, tuple]) -> int:
        """Waits before re-planning. Staggered by collision priority so two blocked robots never back off in
        the same tick (that livelocks): the lowest-priority robot gives way first, higher ones hold their ground."""
        rank = sorted(priority, key=priority.get).index(r.id)  # 0 = highest priority
        return MAX_WAIT + 2 * (len(priority) - 1 - rank)

    def _plan(self, r: Robot, positions: dict[str, Cell], priority: dict[str, tuple],
              events: list[dict]) -> Cell | None:
        if r.target is None or r.pos == r.target or r.status in WORKING or r.status == "charging":
            return None
        if manhattan(r.pos, r.target) == 1 and self._busy(r.target, r.id):
            if r.status == "to_pack":
                r.status = "queued_pack"
            return None
        if r.status == "queued_pack":
            r.status = "to_pack"
        if r.wait_ticks > self._patience(r, priority):
            r.wait_ticks = 0
            r.move_source = "detour"
            return self._detour(r, positions)
        if len(r.detour) > 1 and r.detour[0] == r.pos:
            r.move_source = "detour"
            return r.detour[1]
        nxt = self._route(r, events)
        if nxt is not None:
            r.move_source = "q" if r.q_step is not None else "astar"
            self.metrics.record_planned_step(r.q_step is not None)
        return nxt

    def _table_for(self, target: Cell | None):
        if self.qtables is None or target is None:
            return None
        return self.qtables.get(target)

    def _decide(self, r: Robot, pos: Cell | None = None, check_loops: bool = True) -> tuple[str, int | None, str | None]:
        """Which planner makes the robot's move from `pos` (default: where it stands), without side effects.

        Returns (source, action, fallback_reason): source is "q" (the learned policy's best move, `action`)
        or "astar"; fallback_reason is set when Q-only routing gives up on the policy for the rest of the trip.
          - A*: always A*.
          - Q-only: the policy's best move, unless the destination is untrained or the move hits a wall
            or revisits a cell too often (a loop); then A* takes over for the rest of the trip.
          - Hybrid: the policy's best move only when it is clearly best (its Q-value beats the runner-up by
            at least hybrid_margin) and drivable; otherwise A* takes that one step.
        Used both to move the robot and to show its thought bubble, so the two always agree."""
        mode = self.config.routing_mode
        pos = r.pos if pos is None else pos
        if mode == "astar" or r.target not in self.destinations or r.fallback_leg:
            return "astar", None, None
        table = self._table_for(r.target)
        if table is None:
            return "astar", None, "untrained" if mode == "q_only" else None
        row = table[state_index(pos, self.layout.width)]
        a = greedy_action(row)
        nxt = (pos[0] + DELTAS[a][0], pos[1] + DELTAS[a][1])
        valid = self.layout.driveable(nxt)
        if mode == "hybrid":
            confident = row[a] - sorted(row)[-2] >= self.config.hybrid_margin
            return ("q", a, None) if valid and confident else ("astar", None, None)
        if not valid:
            return "astar", None, "wall"
        if check_loops and r.visit_counts.get(nxt, 0) >= REVISIT_LIMIT:
            return "astar", None, "loop"
        return "q", a, None

    def _route(self, r: Robot, events: list[dict]) -> Cell | None:
        source, a, reason = self._decide(r)
        if reason:
            self._fallback(r, events, reason)
        if source == "astar":
            return self._astar_step(r)
        r.q_step = (state_index(r.pos, self.layout.width), a)
        return (r.pos[0] + DELTAS[a][0], r.pos[1] + DELTAS[a][1])

    def _fallback(self, r: Robot, events: list[dict], reason: str) -> None:
        r.fallback_leg = True
        self.metrics.record_fallback()
        events.append({"type": "fallback", "robot": r.id, "reason": reason, "target": list(r.target)})

    def _astar_step(self, r: Robot) -> Cell | None:
        if not (len(r.path) > 1 and r.path[0] == r.pos and r.path[-1] == r.target):
            r.path = find_path(self.layout, r.pos, r.target) or []
        return r.path[1] if len(r.path) > 1 else None

    def _detour(self, r: Robot, positions: dict[str, Cell]) -> Cell | None:
        """After waiting too long: route around the other robots, or sidestep if fully boxed in.

        A target occupied by another robot counts as blocked too, so the waiting robot backs off
        instead of pushing into it forever (that deadlocks one-wide aisles).
        """
        others = {pos for rid, pos in positions.items() if rid != r.id}
        path = find_path(self.layout, r.pos, r.target, frozenset(others))
        r.path = []
        if path and len(path) > 1:
            r.detour = path
            return path[1]
        r.detour = []
        for dx, dy in DELTAS:
            n = (r.pos[0] + dx, r.pos[1] + dy)
            if self.layout.driveable(n) and n not in others:
                return n
        return None

    def _move(self, r: Robot, nxt: Cell) -> None:
        r.heading = HEADINGS.get((nxt[0] - r.pos[0], nxt[1] - r.pos[1]), r.heading)
        r.pos = nxt
        r.yielding = False
        r.wait_ticks = 0
        r.battery = max(0.0, r.battery - MOVE_COST)
        r.leg_steps += 1
        r.visit_counts[nxt] = r.visit_counts.get(nxt, 0) + 1
        r.path = r.path[1:] if len(r.path) > 1 and r.path[1] == nxt else []
        r.detour = r.detour[1:] if len(r.detour) > 2 and r.detour[1] == nxt else []
        self.metrics.record_move()
        if r.q_step is not None and self.config.online_learning and self.qtables is not None:
            s, a = r.q_step
            done = nxt == r.target
            reward = self.hp.goal_reward if done else self.hp.step_reward
            q_update(self.qtables.get(r.target), s, a, reward, state_index(nxt, self.layout.width), done,
                     self.hp.learning_rate, self.hp.discount_factor)
        if nxt == r.target:
            self.metrics.record_leg(r.leg_steps, r.leg_optimal)

    def _needs_parking(self, r: Robot) -> bool:
        return self.layout.cell_type(r.pos) != AISLE or r.pos in self.destinations

    def _parking_spot(self, r: Robot) -> Cell | None:
        taken = {o.pos for o in self.robots if o.id != r.id}
        taken |= {o.target for o in self.robots if o.id != r.id and o.status == "parking"}
        seen = {r.pos}
        queue = deque([r.pos])
        while queue:
            cell = queue.popleft()
            if self.layout.cell_type(cell) == AISLE and cell not in self.destinations and cell not in taken:
                return cell
            for n in self.layout.neighbors(cell):
                if n not in seen:
                    seen.add(n)
                    queue.append(n)
        return None

    # ------------------------------------------------------------------ work at destinations

    def _work(self, r: Robot, events: list[dict]) -> None:
        if r.status == "to_pick" and r.pos == r.target:
            order = self.orders[r.task.order_id]
            if order.status == "assigned":
                order.set_status("picking", self.tick)
            r.status, r.work_ticks = "picking", PICK_TICKS
        elif r.status == "picking":
            r.work_ticks -= 1
            if r.work_ticks <= 0:
                self._finish_pick(r, events)
        elif r.status == "to_pack" and r.pos == r.target:
            self.stations[r.pos].update(occupant=r.id, remaining=PACK_TICKS)
            r.status, r.work_ticks = "packing", PACK_TICKS
            self.orders[r.task.order_id].set_status("packing", self.tick)
            events.append({"type": "packing_started", "robot": r.id, "order": r.task.order_id, "at": list(r.pos)})
        elif r.status == "packing":
            r.work_ticks -= 1
            self.stations[r.pos]["remaining"] = max(0, r.work_ticks)
            if r.work_ticks <= 0:
                self._finish_pack(r, events)
        elif r.status == "to_dock" and r.pos == r.target:
            self._deliver(r, events)
        elif r.status == "to_charger" and r.pos == r.target:
            r.status = "charging"
            events.append({"type": "charging_started", "robot": r.id, "at": list(r.pos)})
        elif r.status == "charging":
            r.battery = min(100.0, r.battery + CHARGE_RATE)
            if r.battery >= 100.0:
                self._go(r, "idle", None)
                events.append({"type": "charged", "robot": r.id})
        elif r.status == "parking" and r.pos == r.target:
            self._go(r, "idle", None)
        elif r.status == "to_unload" and r.pos == r.target:
            r.status, r.work_ticks = "loading", LOAD_TICKS
        elif r.status == "loading":
            r.work_ticks -= 1
            if r.work_ticks <= 0:
                pallet = self.receiving.pallets.pop(r.pallet.id)
                bay_cell, pallet.cell = pallet.cell, None
                self._go(r, "to_shelf", self.inventory.face[pallet.sku])
                events.append({"type": "pallet_loaded", "robot": r.id, "pallet": pallet.id, "sku": pallet.sku,
                               "qty": pallet.qty, "at": list(bay_cell)})
        elif r.status == "to_shelf" and r.pos == r.target:
            r.status, r.work_ticks = "restocking", SHELVE_TICKS
        elif r.status == "restocking":
            r.work_ticks -= 1
            if r.work_ticks <= 0:
                pallet = r.pallet
                self.inventory.stock[pallet.sku] += pallet.qty
                self.receiving.restocked += pallet.qty
                r.pallet = None
                events.append({"type": "restocked", "robot": r.id, "sku": pallet.sku, "qty": pallet.qty,
                               "at": list(r.pos)})
                self._job_done(r, events)

    def _finish_pick(self, r: Robot, events: list[dict]) -> None:
        face, items = r.task.picks.pop(0)
        self.inventory.pick(items)
        r.carrying.extend(items)
        events.append({"type": "picked", "robot": r.id, "order": r.task.order_id, "at": list(face),
                       "items": [i.to_dict() for i in items]})
        if r.task.picks:
            self._go(r, "to_pick", r.task.picks[0][0])
        else:
            r.task.station = self._choose_station(r)
            self._go(r, "to_pack", r.task.station)

    def _choose_station(self, r: Robot) -> Cell:
        def load(cell: Cell) -> int:
            return sum(1 for o in self.robots if o.id != r.id and o.target == cell
                       and o.status in ("to_pack", "queued_pack", "packing"))
        return min(self.stations, key=lambda c: (load(c), self.distance(r.pos, c), c))

    def _finish_pack(self, r: Robot, events: list[dict]) -> None:
        self.stations[r.pos].update(occupant=None, remaining=0)
        self._package_seq += 1
        package = Package(f"PKG-{self._package_seq:04d}", r.task.order_id, r.pos, self.tick)
        self.packages[package.id] = package
        order = self.orders[r.task.order_id]
        order.package_id = package.id
        order.set_status("shipping", self.tick)
        r.carrying = []
        r.package_id = package.id
        r.task.dock = self._choose_dock(r)
        self._go(r, "to_dock", r.task.dock)
        events.append({"type": "packed", "robot": r.id, "order": order.id, "package": package.id, "at": list(r.pos)})

    def _choose_dock(self, r: Robot) -> Cell:
        """A drop-off square in a shipping zone: the nearest one that no other robot is already heading to
        or standing on, so a zone's squares share the work instead of everyone queueing for one."""
        def load(cell: Cell) -> int:
            return sum(1 for o in self.robots if o.id != r.id and (o.pos == cell or (o.target == cell and o.status == "to_dock")))
        return min(self.docks, key=lambda d: (load(d), self.distance(r.pos, d), d))

    def _deliver(self, r: Robot, events: list[dict]) -> None:
        order = self.orders[r.task.order_id]
        self.packages[r.package_id].delivered_tick = self.tick
        order.set_status("delivered", self.tick)
        self._close(order)
        cycle = self.tick - order.created_tick
        self.metrics.record_delivery(self.tick, cycle)
        events.append({"type": "delivered", "robot": r.id, "order": order.id, "package": r.package_id,
                       "at": list(r.pos), "cycle_time": cycle})
        r.package_id = None
        r.task = None
        self._job_done(r, events)

    def _job_done(self, r: Robot, events: list[dict]) -> None:
        if r.charge_after_task:
            r.charge_after_task = False
            self._send_to_charger(r, events)
        else:
            self._go(r, "idle", None)

    # ------------------------------------------------------------------ battery

    def _battery_rules(self, r: Robot, events: list[dict]) -> None:
        if r.status in ("to_charger", "charging"):
            return
        if r.status in ("idle", "parking") and r.battery < DISPATCH_MIN_BATTERY:
            self._send_to_charger(r, events)
            return
        if r.battery >= LOW_BATTERY or r.charge_after_task:
            return
        if r.carrying or r.package_id or self._loaded(r):
            r.charge_after_task = True
            return
        if r.pallet is not None:  # claimed a pallet but not loaded yet: leave it for someone else
            r.pallet.robot_id = None
            events.append({"type": "restock_requeued", "pallet": r.pallet.id, "robot": r.id})
            r.pallet = None
        if r.task is not None:  # assigned, nothing picked yet: hand the order back
            order = self.orders[r.task.order_id]
            self.inventory.release([i for _, items in r.task.picks for i in items])
            order.robot_id = None
            order.set_status("queued", self.tick)
            events.append({"type": "order_requeued", "order": order.id, "robot": r.id})
            r.task = None
        self._send_to_charger(r, events)

    def _send_to_charger(self, r: Robot, events: list[dict]) -> None:
        def load(cell: Cell) -> int:
            return sum(1 for o in self.robots if o.id != r.id and o.target == cell
                       and o.status in ("to_charger", "charging"))
        charger = min(self.chargers, key=lambda c: (load(c), self.distance(r.pos, c), c))
        self._go(r, "to_charger", charger)
        events.append({"type": "to_charger", "robot": r.id, "battery": round(r.battery, 1)})

    # ------------------------------------------------------------------ bookkeeping & views

    def _activity(self, r: Robot) -> str:
        if r.status in WORKING:
            return "working"
        if r.status == "charging":
            return "charging"
        if r.status == "idle":
            return "idle"
        return "moving"

    def _check_stop(self) -> None:
        stop = self.config.stop
        if stop.type == "ticks" and stop.value and self.tick >= stop.value:
            self.finished = True
        elif stop.type == "orders" and stop.value and self.metrics.delivered >= stop.value:
            self.finished = True

    def _robot_view(self, r: Robot) -> dict:
        path, next_source = self._preview(r)
        table = self._table_for(r.target)
        q_scores = None
        if table is not None:
            row = table[state_index(r.pos, self.layout.width)]
            q_scores = {name: round(float(row[i]), 2) for i, name in enumerate(ACTIONS)}
        return {
            "id": r.id,
            "color": r.color,
            "x": r.pos[0],
            "y": r.pos[1],
            "battery": round(r.battery, 1),
            "status": r.status,
            "yielding": r.yielding,
            "heading": r.heading,
            "target": list(r.target) if r.target else None,
            "order_id": r.task.order_id if r.task else None,
            "carrying": [i.to_dict() for i in r.carrying],
            "package_id": r.package_id,
            "pallet": {"sku": r.pallet.sku, "qty": r.pallet.qty} if self._loaded(r) else None,
            "path": [list(c) for c in path],
            "next_source": next_source,
            "q_scores": q_scores,
            "fallback_leg": r.fallback_leg,
        }

    def _preview(self, r: Robot) -> tuple[list[Cell], str | None]:
        """The next PREVIEW_STEPS cells the robot plans to drive, and which planner makes the first move
        ("q", "astar" or "detour"; None when it isn't going anywhere). Follows _decide step by step, so in
        hybrid mode the line switches between policy and A* exactly where the robot will."""
        if r.target is None or r.pos == r.target:
            return [], None
        if len(r.detour) > 1 and r.detour[0] == r.pos:
            return r.detour[1:PREVIEW_STEPS + 1], "detour"
        cells: list[Cell] = []
        first: str | None = None
        pos, seen = r.pos, {r.pos}
        astar: list[Cell] = []  # A* route currently being followed, starting at pos
        while len(cells) < PREVIEW_STEPS and pos != r.target:
            source, a, reason = self._decide(r, pos, check_loops=not cells)
            if source == "q":
                nxt = (pos[0] + DELTAS[a][0], pos[1] + DELTAS[a][1])
                astar = []
            else:
                if not (len(astar) > 1 and astar[0] == pos):
                    cached = len(r.path) > 1 and r.path[0] == pos and r.path[-1] == r.target
                    astar = r.path if cached else (find_path(self.layout, pos, r.target) or [])
                if len(astar) < 2:
                    break
                if reason or self.config.routing_mode != "hybrid" or self._table_for(r.target) is None:
                    # A* drives the rest of this trip: show its route as is.
                    cells.extend(astar[1:PREVIEW_STEPS + 1 - len(cells)])
                    first = first or "astar"
                    break
                nxt = astar[1]
                astar = astar[1:]
            if nxt in seen:
                break
            first = first or source
            cells.append(nxt)
            seen.add(nxt)
            pos = nxt
        return cells, first
