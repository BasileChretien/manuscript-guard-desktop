/** What a screen reads, and is told of when it changes. */
export class Store<State extends object> {
  #state: State;
  readonly #told = new Set<() => void>();

  constructor(state: State) {
    this.#state = state;
  }

  get state(): State {
    return this.#state;
  }

  /** Calls `told` at each change, until the function it gives back is called. */
  readonly subscribe = (told: () => void): (() => void) => {
    this.#told.add(told);
    return () => this.#told.delete(told);
  };

  protected become(change: Partial<State>): void {
    this.#state = { ...this.#state, ...change };
    for (const told of this.#told) told();
  }
}
