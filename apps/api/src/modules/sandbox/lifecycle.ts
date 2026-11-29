/** Lifecycle policy for the private-cloud sandbox control plane. */
export type SandboxState =
  'CREATING' | 'STOPPED' | 'STARTING' | 'RUNNING' | 'STOPPING' | 'ERROR' | 'DELETING' | 'DELETED';

export type SandboxLifecycle = {
  state: SandboxState;
  desired: 'RUNNING' | 'STOPPED' | 'DELETED';
  generation: number;
  stateVersion: number;
  headRevision: number;
  hasUnresolvedTask: boolean;
};

export type LifecycleEvent =
  | 'SEED_COMMITTED'
  | 'SEED_FAILED'
  | 'RETRY_SEED'
  | 'START_REQUESTED'
  | 'RUNTIME_READY'
  | 'STOP_REQUESTED'
  | 'RUNTIME_STOPPED'
  | 'RUNTIME_FAILED'
  | 'DELETE_REQUESTED'
  | 'PURGE_COMPLETED';

export function transitionSandbox(
  current: SandboxLifecycle,
  event: LifecycleEvent,
): SandboxLifecycle {
  const next = { ...current };
  switch (event) {
    case 'SEED_COMMITTED':
      if (current.state !== 'CREATING') break;
      next.state = 'STOPPED';
      next.headRevision = 1;
      return updated(next);
    case 'SEED_FAILED':
      if (current.state !== 'CREATING') break;
      next.state = 'ERROR';
      return updated(next);
    case 'RETRY_SEED':
      if (current.state !== 'ERROR' || current.headRevision !== 0 || current.hasUnresolvedTask)
        break;
      next.state = 'CREATING';
      return updated(next);
    case 'START_REQUESTED':
      if (
        !['STOPPED', 'ERROR'].includes(current.state) ||
        current.headRevision < 1 ||
        current.hasUnresolvedTask ||
        current.generation >= Number.MAX_SAFE_INTEGER
      )
        break;
      next.state = 'STARTING';
      next.desired = 'RUNNING';
      next.generation += 1;
      next.hasUnresolvedTask = true;
      return updated(next);
    case 'RUNTIME_READY':
      if (current.state !== 'STARTING' || current.desired !== 'RUNNING') break;
      next.state = 'RUNNING';
      return updated(next);
    case 'STOP_REQUESTED':
      if (!['STARTING', 'RUNNING'].includes(current.state)) break;
      next.state = 'STOPPING';
      next.desired = 'STOPPED';
      return updated(next);
    case 'RUNTIME_STOPPED':
      if (current.state !== 'STOPPING') break;
      next.state = 'STOPPED';
      next.hasUnresolvedTask = false;
      return updated(next);
    case 'RUNTIME_FAILED':
      if (!['STARTING', 'RUNNING'].includes(current.state)) break;
      next.state = 'ERROR';
      next.desired = 'STOPPED';
      next.hasUnresolvedTask = false;
      return updated(next);
    case 'DELETE_REQUESTED':
      if (['DELETING', 'DELETED'].includes(current.state)) break;
      next.state = 'DELETING';
      next.desired = 'DELETED';
      return updated(next);
    case 'PURGE_COMPLETED':
      if (current.state !== 'DELETING' || current.hasUnresolvedTask) break;
      next.state = 'DELETED';
      return updated(next);
  }
  throw new Error(`Invalid sandbox transition: ${current.state} -> ${event}`);
}

function updated(state: SandboxLifecycle): SandboxLifecycle {
  if (state.stateVersion >= Number.MAX_SAFE_INTEGER)
    throw new Error('Sandbox state version exhausted');
  state.stateVersion += 1;
  return state;
}
