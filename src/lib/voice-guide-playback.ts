/**
 * Shared playback ownership for the ONE app-wide Audio element behind the
 * VoiceGuide player. Pure logic, zero DOM — node-env testable.
 *
 * Bug class it closes (multi-instance state drift): every VoiceGuide used to
 * keep a local `playing` flag while all instances drive the same Audio
 * element. Consequences:
 *   1. Starting guide B left guide A's button in the "playing" visual state,
 *      and pressing A then STOPPED B's audio (A believed it was playing).
 *   2. ANY instance's unmount cleanup paused the shared audio even when
 *      another instance's clip was playing — e.g. closing a dialog cut off
 *      the page-header guide mid-play (project-detail has 3+ instances).
 *
 * Contract: exactly one component instance (a token) owns playback at a
 * time. Every ownership change broadcasts the full playback state to
 * subscribers so all mounted buttons stay in sync AND the global caption
 * bar (VoiceGuideCaptionBar, decision #21) can show the playing clip's
 * transcript; stop/cleanup is scoped — a non-owning instance can never
 * interrupt playback it does not own.
 */

export interface PlaybackState {
  /** Ownership token — one per VoiceGuide component instance. */
  token: string;
  /** Clip id whose audio is playing — drives the global caption bar. */
  clip: string;
}

class VoiceGuidePlayback {
  private owner: PlaybackState | null = null;
  private listeners = new Set<(state: PlaybackState | null) => void>();

  /** Current playback state (token + clip), or null when nothing plays. */
  get current(): PlaybackState | null {
    return this.owner;
  }

  /** true iff the given token currently owns playback. */
  isPlaying(token: string): boolean {
    return this.owner?.token === token;
  }

  /**
   * Scope check for cleanup paths: only the owning token may pause the
   * shared audio element. A non-owning instance's unmount must NOT touch it.
   */
  canStop(token: string): boolean {
    return this.owner?.token === token;
  }

  /** Claim ownership (the caller starts playing `clip`). Broadcasts. */
  start(token: string, clip: string): void {
    this.owner = { token, clip };
    this.emit();
  }

  /** Release ownership if — and only if — `token` owns it. No-op otherwise. */
  stop(token: string): void {
    if (this.owner?.token !== token) return;
    this.owner = null;
    this.emit();
  }

  /** Release ownership regardless of the owner (audio element failure). */
  reset(): void {
    if (this.owner === null) return;
    this.owner = null;
    this.emit();
  }

  /**
   * Subscribe to playback-state changes. Returns an unsubscribe function.
   * A throwing listener is isolated so one bad subscriber can never break
   * the playback state machine.
   */
  subscribe(listener: (state: PlaybackState | null) => void): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  private emit(): void {
    for (const listener of [...this.listeners]) {
      try {
        listener(this.owner);
      } catch {
        // Isolated: a subscriber failure must not desync shared state.
      }
    }
  }
}

/** App-wide singleton — mirrors the single shared Audio element. */
export const voiceGuidePlayback = new VoiceGuidePlayback();
