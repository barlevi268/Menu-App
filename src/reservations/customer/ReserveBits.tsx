import { Fragment, type CSSProperties, type ReactNode } from "react";
import { MotionConfig } from "framer-motion";
import { ArrowRight, Loader2, type LucideIcon } from "lucide-react";
import { cx, formatDateLabel, formatTimeLabel, type Step } from "./reserveModel";
import type { ReserveBrand } from "./useReserveBrand";
import "./reserve.css";

/** The page frame: Orda's look in the restaurant's colour, dark mode and paper view. */
export function ReserveFrame({ brand, children }: { brand: ReserveBrand; children: ReactNode }) {
  return (
    <div
      className={cx("reserve-flow", brand.dark && "dark")}
      data-paper={brand.paper ? "" : undefined}
      style={{ "--brand-color": brand.color, "--brand-foreground": brand.foreground } as CSSProperties}
    >
      <MotionConfig reducedMotion="user">
        <div className="reserve-shell">{children}</div>
      </MotionConfig>
    </div>
  );
}

// Orda's mark: an ice pop that is also a speech bubble. Its three dots bounce while it thinks.
function PopArt() {
  return (
    <g transform="rotate(-10 100 104)">
      <rect className="reserve-pop-stick" x="89" y="124" width="22" height="66" rx="11" />
      <path className="reserve-pop-body" d="M50 74a50 50 0 0 1 100 0v48.5a21 21 0 0 1-21 21H71a21 21 0 0 1-21-21z" />
      <circle className="reserve-pop-dot" cx="74" cy="90" r="10" />
      <circle className="reserve-pop-dot" cx="99" cy="89.6" r="10" />
      <circle className="reserve-pop-dot" cx="124" cy="89.6" r="10" />
    </g>
  );
}

export function OrdaPop({ thinking }: { thinking?: boolean }) {
  return (
    <svg className="reserve-pop" viewBox="34 14 132 186" data-thinking={thinking || undefined} aria-hidden>
      <PopArt />
    </svg>
  );
}

export function PoweredByOrda() {
  return (
    <a className="reserve-powered" href="https://orda.co" target="_blank" rel="noreferrer">
      Powered by
      <svg viewBox="34 14 132 186" aria-hidden><PopArt /></svg>
      <b>Orda</b>
    </a>
  );
}

type StateProps = {
  title: string;
  copy?: ReactNode;
  /** Orda's pop keeps the guest company; `thinking` bounces its dots. */
  thinking?: boolean;
  compact?: boolean;
  children?: ReactNode;
};

export function StateScreen({ title, copy, thinking, compact, children }: StateProps) {
  const Heading = compact ? "h2" : "h1";
  return (
    <div className="reserve-state" data-compact={compact || undefined} role={thinking ? "status" : undefined}>
      <OrdaPop thinking={thinking} />
      <Heading className="reserve-title">
        <span key={title} className="reserve-value">{title}</span>
      </Heading>
      {copy && <p>{copy}</p>}
      {children}
    </div>
  );
}

export function Confetti({ burst }: { burst: number }) {
  if (!burst) return null;
  return (
    <div key={burst} className="reserve-confetti" aria-hidden>
      {Array.from({ length: 32 }, (_, index) => (
        <i
          key={index}
          style={{
            left: `${(index * 37) % 100}%`,
            animationDelay: `${(index * 53) % 460}ms`,
            "--drift": `${((index * 29) % 90) - 45}px`,
          } as CSSProperties}
        />
      ))}
    </div>
  );
}

/** A heading whose words land one after the other. */
export function Words({ text }: { text: string }) {
  return (
    <>
      <span className="sr-only">{text}</span>
      <span aria-hidden>
        {text.split(" ").map((word, index) => (
          <Fragment key={index}>
            <span className="reserve-word" style={{ animationDelay: `${index * 70 + 260}ms` }}>{word}</span>{" "}
          </Fragment>
        ))}
      </span>
    </>
  );
}

const TABLE_CENTER = { x: 100, y: 78 };
const MAX_CHAIRS = 12;

/** The party size as a table: every guest pulls up a chair. */
export function PartyTable({ count }: { count: number }) {
  const chairs = Math.min(count, MAX_CHAIRS);
  return (
    <svg className="reserve-party-art" viewBox="0 0 200 156" aria-hidden>
      {Array.from({ length: chairs }, (_, index) => (
        <g
          key={index}
          style={{
            transform: `rotate(${(index / chairs) * 360}deg)`,
            transformOrigin: `${TABLE_CENTER.x}px ${TABLE_CENTER.y}px`,
            transition: "transform .5s var(--spring)",
          }}
        >
          <rect className="reserve-party-chair" x={TABLE_CENTER.x - 13} y={TABLE_CENTER.y - 71} width="26" height="14" rx="7" />
        </g>
      ))}
      <circle className="reserve-party-top" cx={TABLE_CENTER.x} cy={TABLE_CENTER.y} r="46" />
      <text key={count} x={TABLE_CENTER.x} y={TABLE_CENTER.y + 2} textAnchor="middle" dominantBaseline="central">
        {count}
      </text>
    </svg>
  );
}

export type SummaryChip = {
  key: string;
  step: Step;
  icon: LucideIcon;
  label: string;
  hint: string;
};

export function SummaryChips({ chips, onEdit }: { chips: SummaryChip[]; onEdit: (step: Step) => void }) {
  if (!chips.length) return null;
  return (
    <div className="reserve-chips">
      {chips.map((chip, index) => (
        <button
          key={chip.key}
          type="button"
          className="reserve-chip"
          style={{ "--i": index } as CSSProperties}
          aria-label={`${chip.label}. ${chip.hint}`}
          onClick={() => onEdit(chip.step)}
        >
          <chip.icon size={15} aria-hidden />
          <span>{chip.label}</span>
        </button>
      ))}
    </div>
  );
}

type TicketProps = {
  company?: string | null;
  photo?: string | null;
  date?: string | null;
  time?: string | null;
  guests?: number | null;
  /** What the ticket is for. A table reservation unless told otherwise. */
  eyebrow?: string;
  /** The headline facts, in place of the date, time and guests. The first one takes a line of its own. */
  facts?: Array<[label: string, value: string]>;
  rows: Array<[label: string, value: string | null | undefined]>;
  stamp?: string | null;
  children?: ReactNode;
};

export function Ticket({ company, photo, date, time, guests, eyebrow, facts, rows, stamp, children }: TicketProps) {
  const details = rows.filter((row): row is [string, string] => Boolean(row[1]));
  // A date or time in a shape this page does not know is shown as it came.
  const safely = (format: (value: string) => string, value: string) => {
    try {
      return format(value);
    } catch {
      return value;
    }
  };
  return (
    <div className="reserve-card reserve-ticket">
      {photo && <img src={photo} alt="" onError={(event) => { event.currentTarget.hidden = true; }} />}
      <div className="reserve-ticket-head" data-stamped={stamp ? "" : undefined}>
        {stamp && <span className="reserve-stamp">{stamp}</span>}
        <p className="reserve-eyebrow">{eyebrow ?? "Reservation"}</p>
        {company && <p className="reserve-ticket-name">{company}</p>}
        <dl className="reserve-ticket-facts" data-own={facts ? "" : undefined}>
          {facts?.map(([label, value]) => (
            <div key={label}>
              <dt className="reserve-eyebrow">{label}</dt>
              <dd>{value}</dd>
            </div>
          ))}
          {!facts && date && (
            <div>
              <dt className="reserve-eyebrow">Date</dt>
              <dd>{safely(formatDateLabel, date)}</dd>
            </div>
          )}
          {!facts && time && (
            <div>
              <dt className="reserve-eyebrow">Time</dt>
              <dd>{safely(formatTimeLabel, time)}</dd>
            </div>
          )}
          {!facts && guests != null && (
            <div>
              <dt className="reserve-eyebrow">Guests</dt>
              <dd>{guests}</dd>
            </div>
          )}
        </dl>
      </div>
      {(details.length > 0 || children) && (
        <>
          <div className="reserve-ticket-cut" />
          <div className="reserve-ticket-body">
            <dl className="reserve-rows">
              {details.map(([label, value]) => (
                <div key={label}>
                  <dt>{label}</dt>
                  <dd>{value}</dd>
                </div>
              ))}
            </dl>
            {children}
          </div>
        </>
      )}
    </div>
  );
}

type CtaProps = {
  label: string;
  disabled?: boolean;
  loading?: boolean;
  onPress?: () => void;
  children?: ReactNode;
};

export function ReserveCta({ label, disabled, loading, onPress, children }: CtaProps) {
  return (
    <div className="reserve-cta">
      {children}
      <button type="button" className="reserve-primary" disabled={disabled || loading} onClick={onPress}>
        {loading && <Loader2 size={20} className="reserve-spin" aria-hidden />}
        <span className="reserve-value" key={label}>{label}</span>
        {!disabled && !loading && <ArrowRight size={20} aria-hidden />}
      </button>
      <PoweredByOrda />
    </div>
  );
}
