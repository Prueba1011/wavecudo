// Park-Miller minimal standard generator (multiplier 16807, modulus 2^31 - 1). The only source of randomness in the model.
export class ParkMiller {
  private state: number;

  constructor(seed: number) {
    this.state = seed % 2_147_483_647;
    if (this.state <= 0) this.state += 2_147_483_646;
  }

  /** Next integer in [1, 2^31 - 2]. */
  nextInt(): number {
    this.state = (this.state * 16807) % 2_147_483_647;
    return this.state;
  }

  /** Next float in (0, 1). */
  next(): number {
    return this.nextInt() / 2_147_483_647;
  }

  /** Next integer in [0, n). */
  below(n: number): number {
    return Math.floor(this.next() * n);
  }
}
