import { Fragment, useEffect, useRef, useState, type CSSProperties } from 'react';
import { Bike, ChefHat, ClipboardList, Heart, ShoppingBag, ThumbsUp } from 'lucide-react';
import { getOrderProgress, isStoppedOrder, type OrderScene } from '../utils/orderStatus';
import BagStage, { canUse3D } from './BagStage';
import './OrderTracker.css';

type Props = {
  status: string | null;
  dispatchType: string | null;
  /** The AI note. Undefined until the first answer from the server. */
  message?: string | null;
  failed: boolean;
  /** Celebrate on arrival, right after the order was placed. */
  justPlaced: boolean;
  brand: string;
  dark: boolean;
};

type Mood = OrderScene | 'waiting' | 'stopped';

// The bag's own words, for restaurants without AI notes. Like the AI, it never states facts.
const bagLines: Record<Mood, string> = {
  waiting: 'Hang on, let me look around…',
  ticket: 'Ooh, great choice. I’m a little jealous.',
  confirmed: 'Welcome aboard! I’ll keep you company.',
  kitchen: 'It smells amazing back here. I’m trying not to peek.',
  ready: 'Look at me, all packed and pretty!',
  travel: 'Wheee! Hold on to your napkins!',
  finish: 'My work here is done. Save me a bite?',
  stopped: 'Oh crumbs. I was looking forward to this one.',
};

const snacks = ['🍕', '🍩', '🥑', '🧀', '🍓', '🥐', '🌮', '🍪'];
const snackLines = ['Nom!', 'Ooh, another!', 'Crunchy. I like it.', 'You have good aim!', 'Okay, saving room for your order…'];

const stepIcons: Record<string, typeof Heart> = {
  Placed: ClipboardList, Confirmed: ThumbsUp, Preparing: ChefHat, Ready: ShoppingBag, 'On the way': Bike,
};

function Prop({ mood }: { mood: Mood }) {
  switch (mood) {
    case 'ticket':
      return (
        <g className="bag-receipt">
          <path d="M137 26h46v58l-6-4-6 4-6-4-5 4-6-4-6 4-6-4-5 4z" fill="#fff" stroke="#d6d3d1" />
          <path d="M146 37h28M146 47h20M146 57h24" stroke="#a8a29e" strokeWidth="3" strokeLinecap="round" />
        </g>
      );
    case 'confirmed':
      return (
        <g className="bag-stamp">
          <circle cx="222" cy="66" r="21" fill="var(--action)" />
          <path d="m212 66 7 7 13-14" fill="none" stroke="var(--on-action)" strokeWidth="5" strokeLinecap="round" strokeLinejoin="round" />
        </g>
      );
    case 'kitchen':
      return (
        <>
          <g className="bag-steam" fill="none" stroke="var(--muted)" strokeWidth="4" strokeLinecap="round" opacity=".5">
            <path d="M236 96q-7-8 0-16t0-16" />
            <path d="M252 96q-7-8 0-16t0-16" />
          </g>
          <g className="bag-egg">
            <path d="M229 127c-4-9 6-14 13-11 6-5 19-1 17 7 6 6-3 11-10 9-8 5-19 2-20-5z" fill="#fff" stroke="#e7e5e4" />
            <circle cx="244" cy="124" r="6" fill="#fbbf24" />
          </g>
          <g className="bag-pan">
            <path d="M199 132h26" stroke="#78716c" strokeWidth="7" strokeLinecap="round" />
            <path d="M221 128h48q-2 17-14 17h-20q-12 0-14-17z" fill="#44403c" />
          </g>
          <path className="bag-flame" d="M245 151q11 9 5 17h-11q-6-8 6-17z" fill="#f97316" />
        </>
      );
    case 'ready':
      return (
        <g className="bag-bell">
          <path d="M213 156q1-23 23-23t23 23z" fill="#fbbf24" stroke="#b45309" strokeWidth="2" />
          <path d="M208 160h56" stroke="#b45309" strokeWidth="6" strokeLinecap="round" />
          <circle cx="236" cy="130" r="4" fill="#b45309" />
          <path className="bag-ding" d="M208 124l-8-7M236 116v-11M264 124l8-7" stroke="var(--focus)" strokeWidth="4" strokeLinecap="round" />
        </g>
      );
    case 'finish':
      return (
        <g className="bag-hearts" fill="#f43f5e">
          <path d="M88 86c-14-10-10-20-3-20 3 0 3 3 3 3s1-3 4-3c7 0 9 10-4 20z" />
          <path d="M234 68c-17-12-12-24-4-24 4 0 4 4 4 4s1-4 5-4c8 0 11 12-5 24z" />
          <path d="M252 112c-11-8-8-16-2-16 2 0 2 2 2 2s1-2 3-2c6 0 7 8-3 16z" />
        </g>
      );
    default:
      return null;
  }
}

function Face({ mood }: { mood: Mood }) {
  const happy = mood === 'finish' || mood === 'ready';
  return (
    <g stroke="#3f2a14" strokeWidth="4" strokeLinecap="round" fill="none">
      {happy ? (
        <path d="M140 114q6-8 12 0M168 114q6-8 12 0" />
      ) : (
        <g className="bag-eyes" fill="#3f2a14" stroke="none">
          <ellipse cx="146" cy="112" rx="4.5" ry="6" />
          <ellipse cx="174" cy="112" rx="4.5" ry="6" />
        </g>
      )}
      {mood === 'stopped' ? <path d="M151 132q9-8 18 0" />
        : mood === 'waiting' ? <path d="M155 128h10" />
        : <path d="M149 124q11 13 22 0" fill={happy || mood === 'travel' ? '#7f1d1d' : 'none'} strokeLinejoin="round" />}
      {mood !== 'stopped' && <g fill="#e8836b" stroke="none" opacity=".6"><circle cx="135" cy="124" r="5" /><circle cx="185" cy="124" r="5" /></g>}
    </g>
  );
}

function Bag({ mood }: { mood: Mood }) {
  return (
    <svg viewBox="0 0 320 190" className="bag-art" data-mood={mood} aria-hidden>
      {mood === 'travel' ? (
        <>
          <g className="bag-skyline" fill="var(--action)" opacity=".16">
            {[-320, 0, 320, 640].map(x => (
              <path key={x} transform={`translate(${x})`}
                d="M0 172v-52h34v-26h40v44h30v-62h36v50h42v-32h38v32h40v-20h34v36h26v30z" />
            ))}
          </g>
          <path className="bag-road" d="M-200 175h800" stroke="var(--muted)" strokeWidth="4" strokeDasharray="24 16" opacity=".55" />
        </>
      ) : (
        <ellipse cx="160" cy="173" rx="92" ry="8" fill="var(--ink)" opacity=".1" />
      )}
      <g className="bag-body">
        {mood === 'ticket' && <Prop mood={mood} />}
        {mood !== 'travel' && (
          <path d="M145 160v11M175 160v11" stroke="#8a5a2b" strokeWidth="7" strokeLinecap="round" />
        )}
        <path d="m120 78 8 6 8-6 8 6 8-6 8 6 8-6 8 6 8-6 8 6 8-6 4 86q0 4-4 4h-80q-4 0-4-4z" fill="#dda968" />
        <path d="m190 84 2-6 8 6v0l4 80q0 4-4 4h-14z" fill="#c48d4b" opacity=".6" />
        <path d="M160 158c-12-8-11-17-5-17 4 0 5 4 5 4s1-4 5-4c6 0 7 9-5 17z" fill="var(--action)" stroke="var(--edge)" />
        <Face mood={mood} />
        {mood === 'kitchen' && (
          <g className="bag-hat">
            <path d="M136 80V62c-17-3-14-25 3-24 5-14 37-14 42 0 17-1 20 21 3 24v18z" fill="#fff" stroke="#d6d3d1" strokeWidth="2" />
            <path d="M136 71h48" stroke="var(--action)" strokeWidth="6" />
          </g>
        )}
        {mood === 'ready' && (
          <g fill="var(--action)" stroke="var(--edge)" strokeWidth="2">
            <path d="M160 76c-10-20-34-20-32-6 1 11 20 11 32 6zM160 76c10-20 34-20 32-6-1 11-20 11-32 6z" />
            <circle cx="160" cy="74" r="6" />
          </g>
        )}
        {mood === 'travel' && (
          <g>
            <path d="M130 82q0-34 30-34t30 34z" fill="var(--action)" stroke="var(--edge)" strokeWidth="2" />
            <path d="M134 82h64" stroke="var(--ink)" strokeWidth="5" strokeLinecap="round" />
          </g>
        )}
        {mood === 'finish' && (
          <g>
            <path d="m160 34 20 46h-40z" fill="var(--action)" stroke="var(--edge)" strokeWidth="2" />
            <circle cx="160" cy="34" r="7" fill="#fbbf24" />
          </g>
        )}
        {mood === 'travel' && (
          <g>
            <path d="M196 128l20-6" stroke="#8a5a2b" strokeWidth="7" strokeLinecap="round" />
            <path d="M104 150h84q14 0 20-14l8-20 14 40q2 6-6 6H112q-16 0-8-12z" fill="var(--action)" stroke="var(--edge)" strokeWidth="2" />
            <path d="M205 114h20" stroke="var(--ink)" strokeWidth="5" strokeLinecap="round" />
            <circle cx="229" cy="132" r="5" fill="#fde047" />
          </g>
        )}
        {mood !== 'travel' && mood !== 'stopped' && (
          <g stroke="#8a5a2b" strokeWidth="7" strokeLinecap="round" fill="none">
            <path className="bag-wave" d={mood === 'finish' || mood === 'confirmed' ? 'M118 124q-16-6-18-24' : 'M118 128q-14 2-16 14'} />
            <path d={mood === 'kitchen' ? 'M202 128q4 4 8 4' : mood === 'confirmed' ? 'M202 124q12-8 14-26' : mood === 'finish' ? 'M202 124q16-6 18-24' : 'M202 128q12 2 14 13'} />
          </g>
        )}
      </g>
      {mood === 'travel' && [124, 210].map(x => (
        <g key={x} className="bag-wheel">
          <circle cx={x} cy="164" r="12" fill="#292524" />
          <circle cx={x} cy="164" r="5" fill="#e7e5e4" />
          <path d={`M${x} 155v18M${x - 9} 164h18`} stroke="#a8a29e" strokeWidth="2" />
        </g>
      ))}
      {mood !== 'ticket' && <Prop mood={mood} />}
    </svg>
  );
}

export default function OrderTracker({ status, dispatchType, message, failed, justPlaced, brand, dark }: Props) {
  const progress = getOrderProgress(status, dispatchType);
  const { scene, step, steps } = progress;
  const stopped = isStoppedOrder(status);
  const mood: Mood = stopped ? 'stopped' : scene ?? 'waiting';
  const title = stopped ? `Order ${progress.title.toLowerCase()}`
    : status ? progress.title
    : failed ? 'We can’t reach your order' : 'Finding your order…';
  const note = stopped ? 'If this is a surprise, please contact the restaurant.' : progress.note;

  const [party, setParty] = useState(0);
  const lastStep = useRef<number | null>(null);
  useEffect(() => {
    if (step < 0) return;
    const previous = lastStep.current;
    lastStep.current = step;
    if (previous === null ? justPlaced || scene === 'finish' : step > previous) setParty(count => count + 1);
  }, [step, scene, justPlaced]);

  // The drawing stays as the stand-in wherever 3D cannot run.
  const [three, setThree] = useState(canUse3D);
  // What already played in 3D, so the drawing does not repeat it when it takes over.
  const [played, setPlayed] = useState({ party: 0, fed: 0 });
  const threeNow = useRef(three);
  threeNow.current = three;
  const [fed, setFed] = useState(0);
  const [snackLine, setSnackLine] = useState<string | null>(null);
  useEffect(() => {
    if (!fed) return;
    // In 3D the snack takes a moment to land.
    const bite = window.setTimeout(() => setSnackLine(snackLines[(fed - 1) % snackLines.length]), threeNow.current ? 680 : 0);
    const timer = window.setTimeout(() => setSnackLine(null), threeNow.current ? 2900 : 2200);
    return () => { window.clearTimeout(bite); window.clearTimeout(timer); };
  }, [fed]);
  // A new stage or note matters more than the snack chatter.
  useEffect(() => setSnackLine(null), [mood, message]);

  const playful = scene !== null && !stopped;
  const thinking = playful && message === undefined && !failed;
  const line = snackLine ?? (playful && message ? message : bagLines[mood]);

  return (
    <section className="tracker">
      <div className="tracker-stage" data-mood={mood}>
        <div className="tracker-speech"><div className="tracker-bubble" aria-live="polite">
          {thinking && !snackLine ? (
            <span className="tracker-dots" role="img" aria-label="The bag is thinking"><i /><i /><i /></span>
          ) : (
            <p key={line}>
              <span className="sr-only">{line}</span>
              <span aria-hidden>
                {line.split(' ').map((word, index) => (
                  <Fragment key={index}>
                    <span className="tracker-word" style={{ animationDelay: `${index * 45}ms` }}>{word}</span>{' '}
                  </Fragment>
                ))}
              </span>
            </p>
          )}
        </div></div>
        <button type="button" className="tracker-bag" data-three={three || undefined} disabled={!playful} aria-label="Feed the bag a snack"
          onClick={() => setFed(count => count + 1)}>
          {three ? (
            <BagStage mood={mood} brand={brand} dark={dark} fed={fed} party={party} onFail={shown => {
              if (shown) setPlayed({ party, fed });
              setThree(false);
            }}>
              <Bag mood={mood} />
            </BagStage>
          ) : (
            <span key={`${mood}-${fed}`} className={fed > played.fed ? 'tracker-gulp' : 'tracker-arrive'}><Bag mood={mood} /></span>
          )}
          {!three && fed > played.fed && (
            <span key={fed} className="tracker-snack" data-side={fed % 2 ? 'left' : 'right'} aria-hidden>
              {snacks[(fed - 1) % snacks.length]}
            </span>
          )}
        </button>
        {playful && !fed && <span className="tracker-hint" aria-hidden data-three={three || undefined}>{three ? 'Tap to feed me' : 'Tap me, I’m hungry'}</span>}
        {!three && party > played.party && !stopped && (
          <div key={party} className="tracker-confetti" aria-hidden>
            {Array.from({ length: 22 }, (_, index) => (
              <i key={index} style={{
                left: `${(index * 37) % 100}%`,
                animationDelay: `${(index * 53) % 380}ms`,
                '--drift': `${((index * 29) % 70) - 35}px`,
              } as CSSProperties} />
            ))}
          </div>
        )}
      </div>

      {steps.length > 0 && (
        <ol className="tracker-trail" aria-label="Order progress"
          style={{ '--steps': steps.length, '--done': step / (steps.length - 1) } as CSSProperties}>
          {steps.map((name, index) => {
            const Icon = stepIcons[name] ?? Heart;
            return (
              <li key={name} data-done={index <= step || undefined} aria-current={index === step ? 'step' : undefined}>
                <Icon size={index === step ? 20 : 16} aria-hidden />
                <span className="sr-only">{name}{index < step ? ', done' : ''}</span>
              </li>
            );
          })}
        </ol>
      )}

      <div role="status" className="tracker-copy">
        <h3 className="order-heading" key={title}>{title}</h3>
        {note && <p className="order-muted">{note}</p>}
      </div>
    </section>
  );
}
