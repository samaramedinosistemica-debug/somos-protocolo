/** Monotonic generations also invalidate A → B → A and disconnected requests. */
export class WalletRequests {
  private generation = 0;
  invalidate(): void { this.generation += 1; }
  begin(): () => boolean {
    const generation = ++this.generation;
    return () => generation === this.generation;
  }
}
