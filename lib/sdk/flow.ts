// Small typed workflow engine (T40): the patterns of LangGraph, Mastra and Google ADK, with no extra package.
// Nodes, conditional edges, retries, checkpoints you can save as JSON, human interrupts with resume, time travel,
// and sequential / parallel / loop helpers. Pure TypeScript, safe on the Vercel free tier.

export const END = '__end__';

export interface NodeOut<S> {
  /** Changes to merge into the state. */
  set?: Partial<S>;
  /** Name of the next node (or END). Overrides the edges. */
  next?: string;
  /** Pause here and wait for a person. The run can be resumed later with `resume`. */
  interrupt?: string;
}
export type NodeFn<S> = (state: S) => NodeOut<S> | void | Promise<NodeOut<S> | void>;

export interface TrailEntry<S> {
  node: string;
  next: string;
  state: S;
}
export interface Checkpoint<S> {
  graph: string;
  status: 'running' | 'interrupted' | 'done' | 'failed';
  /** The node that runs next. */
  node: string;
  state: S;
  step: number;
  trail: TrailEntry<S>[];
  interrupt?: string;
  error?: string;
}
export interface RunOptions {
  maxSteps?: number;
  /** Extra tries for a node that throws (default 0). */
  retries?: number;
  sleep?: (ms: number) => Promise<void>;
  /** Called after every node so the caller can save the checkpoint. */
  onCheckpoint?: (cp: Checkpoint<never>) => void | Promise<void>;
}

const clone = <T>(v: T): T => structuredClone(v);

export class Graph<S extends object> {
  private nodes = new Map<string, NodeFn<S>>();
  private edges = new Map<string, string>();
  private branches = new Map<string, (s: S) => string>();
  private start: string | null = null;
  constructor(readonly name: string) {}

  addNode(name: string, fn: NodeFn<S>): this {
    if (name === END) throw new Error('"' + END + '" is reserved');
    if (this.nodes.has(name)) throw new Error('Node already exists: ' + name);
    this.nodes.set(name, fn);
    if (this.start === null) this.start = name;
    return this;
  }
  setStart(name: string): this {
    this.start = name;
    return this;
  }
  addEdge(from: string, to: string): this {
    this.edges.set(from, to);
    return this;
  }
  /** The function picks the next node from the state (branching and loops). */
  addBranch(from: string, pick: (s: S) => string): this {
    this.branches.set(from, pick);
    return this;
  }

  /** Checks the wiring: every target must exist. Throws a plain message. */
  validate(): void {
    if (this.start === null || !this.nodes.has(this.start)) throw new Error('Graph "' + this.name + '" has no start node');
    for (const [a, b] of this.edges) {
      if (!this.nodes.has(a)) throw new Error('Edge from unknown node: ' + a);
      if (b !== END && !this.nodes.has(b)) throw new Error('Edge to unknown node: ' + b);
    }
    for (const a of this.branches.keys()) if (!this.nodes.has(a)) throw new Error('Branch from unknown node: ' + a);
  }

  private nextOf(node: string, out: NodeOut<S> | void, state: S): string {
    if (out && out.next) return out.next;
    const pick = this.branches.get(node);
    if (pick) return pick(state);
    return this.edges.get(node) ?? END;
  }

  async run(initial: S, opts: RunOptions = {}): Promise<Checkpoint<S>> {
    this.validate();
    return this.execute({ graph: this.name, status: 'running', node: this.start as string, state: clone(initial), step: 0, trail: [] }, opts);
  }

  /** Continue an interrupted run. `patch` is what the person decided (merged into the state). */
  async resume(cp: Checkpoint<S>, patch: Partial<S> = {}, opts: RunOptions = {}): Promise<Checkpoint<S>> {
    if (cp.status !== 'interrupted') throw new Error('Only an interrupted run can be resumed (status is ' + cp.status + ')');
    this.validate();
    return this.execute({ ...clone(cp), status: 'running', interrupt: undefined, state: { ...clone(cp.state), ...patch } }, opts);
  }

  /** Time travel: go back to the state after trail[index] and run again from there. */
  async rewind(cp: Checkpoint<S>, index: number, patch: Partial<S> = {}, opts: RunOptions = {}): Promise<Checkpoint<S>> {
    const t = cp.trail[index];
    if (!t) throw new Error('No step ' + index + ' in this run');
    this.validate();
    return this.execute(
      { graph: cp.graph, status: 'running', node: t.next, state: { ...clone(t.state), ...patch }, step: index + 1, trail: clone(cp.trail.slice(0, index + 1)) },
      opts,
    );
  }

  private async execute(cp: Checkpoint<S>, opts: RunOptions): Promise<Checkpoint<S>> {
    const maxSteps = opts.maxSteps ?? 50;
    const sleep = opts.sleep ?? ((ms: number) => new Promise<void>((r) => setTimeout(r, ms)));
    const save = async () => {
      if (opts.onCheckpoint) await opts.onCheckpoint(clone(cp) as unknown as Checkpoint<never>);
    };
    while (cp.node !== END) {
      if (cp.step >= maxSteps) {
        cp.status = 'failed';
        cp.error = 'Step limit reached (' + maxSteps + '). The graph may loop forever.';
        await save();
        return cp;
      }
      const fn = this.nodes.get(cp.node);
      if (!fn) {
        cp.status = 'failed';
        cp.error = 'Unknown node: ' + cp.node;
        await save();
        return cp;
      }
      let out: NodeOut<S> | void = undefined;
      let lastErr: unknown = null;
      const tries = 1 + Math.max(0, opts.retries ?? 0);
      let ok = false;
      for (let i = 0; i < tries && !ok; i++) {
        try {
          out = await fn(clone(cp.state));
          ok = true;
        } catch (e) {
          lastErr = e;
          if (i < tries - 1) await sleep(Math.min(2000, 200 * 2 ** i));
        }
      }
      if (!ok) {
        cp.status = 'failed';
        cp.error = 'Node "' + cp.node + '" failed: ' + (lastErr instanceof Error ? lastErr.message : String(lastErr)).slice(0, 300);
        await save();
        return cp;
      }
      const node = cp.node;
      if (out && out.set) cp.state = { ...cp.state, ...out.set };
      const next = this.nextOf(node, out, cp.state);
      cp.trail.push({ node, next, state: clone(cp.state) });
      cp.step += 1;
      cp.node = next;
      if (out && out.interrupt) {
        cp.status = 'interrupted';
        cp.interrupt = out.interrupt;
        await save();
        return cp;
      }
      await save();
    }
    cp.status = 'done';
    await save();
    return cp;
  }
}

// ---- Google ADK style combinators: build one node out of several --------------------------------------------

const merge = <S extends object>(state: S, outs: (NodeOut<S> | void)[]): Partial<S> => {
  let acc: Partial<S> = {};
  for (const o of outs) if (o && o.set) acc = { ...acc, ...o.set };
  void state;
  return acc;
};

/** Run the steps one after another; each sees what the one before it set. */
export function sequence<S extends object>(...fns: NodeFn<S>[]): NodeFn<S> {
  return async (state) => {
    let cur = state;
    let acc: Partial<S> = {};
    for (const fn of fns) {
      const o = await fn(clone(cur));
      if (o && o.set) {
        acc = { ...acc, ...o.set };
        cur = { ...cur, ...o.set };
      }
      if (o && (o.interrupt || o.next)) return { set: acc, next: o.next, interrupt: o.interrupt };
    }
    return { set: acc };
  };
}

/** Run the steps at the same time; their changes are merged in the order given (later ones win). */
export function parallel<S extends object>(...fns: NodeFn<S>[]): NodeFn<S> {
  return async (state) => {
    const outs = await Promise.all(fns.map((fn) => fn(clone(state))));
    return { set: merge(state, outs) };
  };
}

/** Repeat a step until `until` is true or `max` rounds have run. */
export function loop<S extends object>(fn: NodeFn<S>, until: (s: S) => boolean, max = 5): NodeFn<S> {
  return async (state) => {
    let cur = state;
    let acc: Partial<S> = {};
    for (let i = 0; i < max && !until(cur); i++) {
      const o = await fn(clone(cur));
      if (o && o.set) {
        acc = { ...acc, ...o.set };
        cur = { ...cur, ...o.set };
      }
    }
    return { set: acc };
  };
}
