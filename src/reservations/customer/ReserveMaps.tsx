import { useCallback, useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from "react";
import { MoveHorizontal, Users } from "lucide-react";
import {
  LONG_AXIS,
  OBJECT_STRIPE,
  SHORT_AXIS,
  areaBlock,
  lcPolygon,
  normalizeRotation,
  objectZ,
  polygonPath,
  tablesOf,
  type Area,
  type FloorplanLayout,
  type Shape,
  type TableItem,
} from "./reserveModel";

const percent = (value: number) => `${value * 100}%`;

export const hasFloorplan = (areas: Area[], floorplan: FloorplanLayout) =>
  floorplan.items.some((item) => areas.some((area) => area.id === item.areaId));

type FloorplanProps = {
  areas: Area[];
  floorplan: FloorplanLayout;
  selectedAreaId: string;
  partySize: number;
  /** The time already chosen, or "" when the time is chosen after the area. */
  time: string;
  onArea: (id: string) => void;
};

/** The restaurant from above. Tapping a room picks it, the same as its card. */
export function FloorplanPreview({ areas, floorplan, selectedAreaId, partySize, time, onArea }: FloorplanProps) {
  const vertical = floorplan.orientation === "vertical";
  const cols = vertical ? SHORT_AXIS : LONG_AXIS;
  const rows = vertical ? LONG_AXIS : SHORT_AXIS;
  const byId = new Map(areas.map((area) => [area.id, area]));
  const rooms = floorplan.items.filter((item) => byId.has(item.areaId));
  if (!rooms.length) return null;

  return (
    <div
      className="reserve-plan"
      role="group"
      aria-label="Floor plan"
      style={{ aspectRatio: vertical ? "2 / 3" : "3 / 2", maxWidth: vertical ? "calc(min(38vh, 340px) * 2 / 3)" : undefined }}
    >
      {floorplan.background && (
        <img src={floorplan.background} alt="" onError={(event) => { event.currentTarget.hidden = true; }} />
      )}
      {rooms.map((item, index) => {
        const area = byId.get(item.areaId)!;
        return (
          <button
            key={item.id}
            type="button"
            className="reserve-plan-area"
            aria-pressed={selectedAreaId === area.id}
            disabled={Boolean(areaBlock(area, partySize, time))}
            style={{
              left: percent(item.col / cols),
              top: percent(item.row / rows),
              width: percent(item.w / cols),
              height: percent(item.h / rows),
              "--i": index,
            } as CSSProperties}
            onClick={() => onArea(area.id)}
          >
            <span>{area.name}</span>
          </button>
        );
      })}
    </div>
  );
}

/** A typical table is drawn at least this big, so it is easy to tap. */
const TAP_SIZE = 46;
/** Tables are not blown up past this just to fill the screen. */
const COMFY_SIZE = 64;
/** No table is drawn thinner than this, however slim it is on the plan. */
const MIN_SIDE = 40;
/** The map never scrolls further than this many screens. */
const MAX_SCREENS = 2.4;
const MAP_PAD = 22;
const CHAIR_GAP = 7;
const CHAIR_ROOM = 16;
const MAX_CHAIRS = 12;
/** How long the "swipe for more" hint stays if the guest does not swipe. */
const SWIPE_HINT_MS = 5000;
/** The swipe hint is shown once a visit: after that the guest knows the map moves. */
let swipeHintShown = false;

// Pixels per grid cell: big enough to tap the smallest table, small enough to keep the room in view.
function mapScale(tables: TableItem[], cols: number, width: number) {
  const fit = width / Math.max(1, cols);
  if (!tables.length) return fit;
  const smallest = Math.sqrt(Math.min(...tables.map((table) => Math.max(1, table.w) * Math.max(1, table.h))));
  return Math.min(Math.max(TAP_SIZE / smallest, Math.min(fit, COMFY_SIZE / smallest)), fit * MAX_SCREENS);
}

const spread = (count: number, length: number) =>
  Array.from({ length: count }, (_, index) => (length * (index + 0.5)) / count);

// Where the chairs go: around a round table, along the sides of a square one.
function chairSpots(shape: Shape, w: number, h: number, capacity: number) {
  const seats = Math.max(0, Math.min(capacity, MAX_CHAIRS));
  if (shape === "circle") {
    return Array.from({ length: seats }, (_, index) => {
      const angle = (index / seats) * Math.PI * 2 - Math.PI / 2;
      return {
        x: w / 2 + Math.cos(angle) * (w / 2 + CHAIR_GAP),
        y: h / 2 + Math.sin(angle) * (h / 2 + CHAIR_GAP),
      };
    });
  }

  const wide = w >= h;
  const long = wide ? w : h;
  const short = wide ? h : w;
  let sides: [number, number, number, number]; // long, long, end, end
  if (long / short < 1.35 && seats >= 3) {
    const each = Math.floor(seats / 4);
    const extra = seats % 4;
    sides = [each + (extra > 0 ? 1 : 0), each + (extra > 1 ? 1 : 0), each + (extra > 2 ? 1 : 0), each];
  } else {
    const onLong = Math.min(seats, Math.max(1, Math.floor(long / CHAIR_ROOM)) * 2);
    const onEnds = Math.min(seats - onLong, Math.max(1, Math.floor(short / CHAIR_ROOM)) * 2);
    sides = [Math.ceil(onLong / 2), Math.floor(onLong / 2), Math.ceil(onEnds / 2), Math.floor(onEnds / 2)];
  }

  const along = (count: number, far: boolean) =>
    spread(count, long).map((at) => {
      const across = far ? short + CHAIR_GAP : -CHAIR_GAP;
      return wide ? { x: at, y: across } : { x: across, y: at };
    });
  const ends = (count: number, far: boolean) =>
    spread(count, short).map((at) => {
      const across = far ? long + CHAIR_GAP : -CHAIR_GAP;
      return wide ? { x: across, y: at } : { x: at, y: across };
    });
  return [...along(sides[0], false), ...along(sides[1], true), ...ends(sides[2], false), ...ends(sides[3], true)];
}

const SHAKE: Keyframe[] = [
  { transform: "translateX(0)" },
  { transform: "translateX(-6px) rotate(-2deg)" },
  { transform: "translateX(6px) rotate(2deg)" },
  { transform: "translateX(-4px)" },
  { transform: "translateX(4px)" },
  { transform: "translateX(0)" },
];

export type TableNudge = { id: string; count: number };

type TableMapProps = {
  area: Area;
  selectedTableId: string;
  partySize: number;
  checkingTableId: string | null;
  takenTableIds: ReadonlySet<string>;
  /** Tables still being asked about. */
  pendingTableIds: ReadonlySet<string>;
  /** Changes each time a table turns a tap down, so it can shake its head. */
  nudge: TableNudge | null;
  onTable: (table: TableItem) => void;
};

export function TableMap({
  area,
  selectedTableId,
  partySize,
  checkingTableId,
  takenTableIds,
  pendingTableIds,
  nudge,
  onTable,
}: TableMapProps) {
  const scrollRef = useRef<HTMLDivElement>(null);
  const spots = useRef(new Map<string, HTMLDivElement>());
  const [width, setWidth] = useState(0);
  const [more, setMore] = useState({ left: false, right: false });
  const [swiped, setSwiped] = useState(swipeHintShown);

  useLayoutEffect(() => {
    const scroller = scrollRef.current;
    if (!scroller) return;
    const measure = () => {
      const style = getComputedStyle(scroller);
      setWidth(scroller.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight));
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(scroller);
    return () => observer.disconnect();
  }, []);

  const items = area.items;
  const firstCol = Math.min(...items.map((item) => item.col));
  const lastCol = Math.max(...items.map((item) => item.col + item.w));
  const unit = width > 0 ? mapScale(tablesOf(area), lastCol - firstCol, width - MAP_PAD * 2) : 0;

  // Thin tables are padded out around their middle so they stay easy to tap.
  const placed = items.map((item) => {
    const grow = (size: number) => (item.kind === "table" ? Math.max(size, MIN_SIDE) : size);
    const w = grow(item.w * unit);
    const h = grow(item.h * unit);
    return { item, w, h, x: (item.col + item.w / 2) * unit - w / 2, y: (item.row + item.h / 2) * unit - h / 2 };
  });
  const left = Math.min(...placed.map((spot) => spot.x));
  const top = Math.min(...placed.map((spot) => spot.y));
  const stageWidth = Math.max(...placed.map((spot) => spot.x + spot.w)) - left;
  const stageHeight = Math.max(...placed.map((spot) => spot.y + spot.h)) - top;
  // Tables arrive in a wave from the top left corner.
  const wave = [...placed].sort((a, b) => a.x + a.y - (b.x + b.y)).map((spot) => spot.item.id);

  const updateEdges = useCallback(() => {
    const scroller = scrollRef.current;
    if (!scroller) return;
    const next = {
      left: scroller.scrollLeft > 6,
      right: scroller.scrollLeft + scroller.clientWidth < scroller.scrollWidth - 6,
    };
    setMore((previous) => (previous.left === next.left && previous.right === next.right ? previous : next));
  }, []);

  const sized = unit > 0;
  useLayoutEffect(() => {
    if (!sized) return;
    // Coming back to the map, the table picked earlier is brought back into view.
    const scroller = scrollRef.current;
    const spot = spots.current.get(selectedTableId);
    if (scroller && spot) {
      const frame = scroller.getBoundingClientRect();
      const box = spot.getBoundingClientRect();
      scroller.scrollLeft += box.left - frame.left - (frame.width - box.width) / 2;
    }
    updateEdges();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sized, area.id]);
  useLayoutEffect(updateEdges, [updateEdges, stageWidth, width]);

  const hinting = more.right && !swiped;
  useEffect(() => {
    if (!hinting) return;
    swipeHintShown = true;
    const timer = window.setTimeout(() => setSwiped(true), SWIPE_HINT_MS);
    return () => window.clearTimeout(timer);
  }, [hinting]);

  useEffect(() => {
    if (!nudge || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    spots.current.get(nudge.id)?.animate?.(SHAKE, { duration: 420, easing: "ease-in-out" });
  }, [nudge]);

  return (
    <div
      className="reserve-map-wrap"
      data-more-left={more.left || undefined}
      data-more-right={more.right || undefined}
    >
      <div
        ref={scrollRef}
        className="reserve-map-scroll"
        onScroll={(event) => {
          updateEdges();
          if (event.currentTarget.scrollLeft > 24) setSwiped(true);
        }}
      >
        <div className="reserve-map" role="group" aria-label={`Tables in ${area.name}`}>
          <div className="reserve-map-stage" style={{ width: stageWidth || undefined, height: stageHeight || undefined }}>
            {sized &&
              placed.map(({ item, x, y, w, h }) => {
                const frame = {
                  left: x - left,
                  top: y - top,
                  width: w,
                  height: h,
                  zIndex: objectZ(item),
                  "--i": wave.indexOf(item.id),
                } as CSSProperties;
                if (item.kind !== "table") {
                  return (
                    <div key={item.id} className="reserve-spot" style={frame} aria-hidden>
                      <MapObject item={item} />
                    </div>
                  );
                }

                const selected = selectedTableId === item.id;
                const state = selected
                  ? "selected"
                  : checkingTableId === item.id
                    ? "checking"
                    : item.capacity < partySize
                      ? "small"
                      : takenTableIds.has(item.id)
                        ? "taken"
                        : pendingTableIds.has(item.id)
                          ? "pending"
                          : undefined;
                const why =
                  state === "small"
                    ? ", too small for your party"
                    : state === "taken"
                      ? ", not available at this time"
                      : state === "checking" || state === "pending"
                        ? ", checking availability"
                        : "";
                return (
                  <div
                    key={item.id}
                    ref={(node) => {
                      if (node) spots.current.set(item.id, node);
                      else spots.current.delete(item.id);
                    }}
                    className="reserve-spot"
                    data-state={state}
                    style={frame}
                  >
                    {chairSpots(item.shape, w, h, item.capacity).map((chair, index) => (
                      <i key={index} className="reserve-chair" style={{ left: chair.x, top: chair.y }} />
                    ))}
                    <button
                      type="button"
                      className="reserve-table"
                      data-shape={item.shape === "circle" ? "circle" : undefined}
                      data-state={selected ? undefined : state}
                      aria-pressed={selected}
                      aria-disabled={state === "small" || state === "taken" || undefined}
                      aria-label={`${item.name}, seats ${item.capacity}${why}`}
                      onClick={() => onTable(item)}
                    >
                      <span>{item.name}</span>
                      <small>
                        <Users size={10} strokeWidth={3} aria-hidden />
                        {item.capacity}
                      </small>
                    </button>
                  </div>
                );
              })}
          </div>
        </div>
      </div>
      {hinting && (
        <span className="reserve-swipe" aria-hidden>
          <MoveHorizontal size={15} />
          Swipe for more
        </span>
      )}
    </div>
  );
}

// Everything on the map that is not a table: walls, bars, plants, labels.
function MapObject({ item }: { item: TableItem }) {
  if (item.shape === "label") {
    return (
      <div className="reserve-object-label">
        <span>{item.name || ""}</span>
      </div>
    );
  }

  if (item.shape === "image") {
    if (!item.picture) return null;
    return (
      <img
        className="reserve-object"
        src={item.picture}
        alt=""
        style={{ objectFit: "contain", transform: item.rotation ? `rotate(${item.rotation}deg)` : undefined }}
        onError={(event) => { event.currentTarget.hidden = true; }}
      />
    );
  }

  if (item.shape === "separator") {
    const turned = normalizeRotation(item.rotation) === 90 || normalizeRotation(item.rotation) === 270;
    return (
      <div className="reserve-object" style={{ display: "grid", placeItems: "center" }}>
        <div
          style={{
            width: turned ? 4 : "100%",
            height: turned ? "100%" : 4,
            borderRadius: 4,
            backgroundImage: `repeating-linear-gradient(${turned ? "to bottom" : "to right"}, currentColor 0 12px, transparent 12px 18px)`,
          }}
        />
      </div>
    );
  }

  if (item.shape === "l-shape" || item.shape === "c-shape") {
    const stripe = Math.min(OBJECT_STRIPE, item.w, item.h);
    return (
      <svg className="reserve-object" viewBox={`0 0 ${item.w} ${item.h}`} preserveAspectRatio="none">
        <path
          d={polygonPath(lcPolygon(item.shape, item.w, item.h, stripe, item.rotation))}
          fill="currentColor"
          fillOpacity={0.3}
        />
      </svg>
    );
  }

  return (
    <svg className="reserve-object" viewBox="0 0 100 100" preserveAspectRatio="none">
      {item.shape === "circle" ? (
        <ellipse cx="50" cy="50" rx="48" ry="48" fill="currentColor" fillOpacity={0.3} />
      ) : (
        <rect x="2" y="2" width="96" height="96" rx="6" fill="currentColor" fillOpacity={0.3} />
      )}
    </svg>
  );
}
