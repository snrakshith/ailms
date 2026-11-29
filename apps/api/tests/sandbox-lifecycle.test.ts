import { describe, expect, it } from 'vitest';
import { transitionSandbox, type SandboxLifecycle } from '../src/modules/sandbox/lifecycle.js';

const initial: SandboxLifecycle = {
  state: 'CREATING',
  desired: 'STOPPED',
  generation: 0,
  stateVersion: 0,
  headRevision: 0,
  hasUnresolvedTask: false,
};

describe('private-cloud sandbox lifecycle', () => {
  it('seeds, starts, stops and increments the generation on restart', () => {
    const stopped = transitionSandbox(initial, 'SEED_COMMITTED');
    const starting = transitionSandbox(stopped, 'START_REQUESTED');
    const running = transitionSandbox(starting, 'RUNTIME_READY');
    const stopping = transitionSandbox(running, 'STOP_REQUESTED');
    const restarted = transitionSandbox(
      transitionSandbox(stopping, 'RUNTIME_STOPPED'),
      'START_REQUESTED',
    );
    expect(restarted).toMatchObject({
      state: 'STARTING',
      generation: 2,
      stateVersion: 6,
      headRevision: 1,
    });
  });
  it('prevents a late runtime readiness event from reversing deletion', () => {
    const starting = transitionSandbox(
      transitionSandbox(initial, 'SEED_COMMITTED'),
      'START_REQUESTED',
    );
    const deleting = transitionSandbox(starting, 'DELETE_REQUESTED');
    expect(() => transitionSandbox(deleting, 'RUNTIME_READY')).toThrow();
    expect(() => transitionSandbox(deleting, 'PURGE_COMPLETED')).toThrow();
  });
  it('rejects starts with an unresolved task or no durable revision', () => {
    expect(() =>
      transitionSandbox(
        { ...initial, state: 'ERROR', hasUnresolvedTask: true, headRevision: 1 },
        'START_REQUESTED',
      ),
    ).toThrow();
    expect(() => transitionSandbox({ ...initial, state: 'STOPPED' }, 'START_REQUESTED')).toThrow();
  });
});
