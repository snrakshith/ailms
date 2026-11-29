# MongoDB and object data contract

Use MongoDB Atlas dedicated replica set, majority write concern, transactions with snapshot read concern where applicable, majority read for ambiguous commit resolution. Explicit migrations; schema validation and Zod both enforced. All collection indexes below created via migration, Mongoose autoIndex off in production. TTL deletion asynchronous; application checks expiry itself. Use BSON dates, numeric int64 counters or safe JS integers bounded explicitly. IDs UUID strings. No source contents in Mongo.

| Collection | Required fields | Indexes / invariant |
|---|---|---|
| users | `_id, issuer, subject, status, createdAt, updatedAt, email?` | unique `(issuer,subject)`; identity not email |
| sessions | `_id, tokenHash, ownerId, csrfHash, issuedAt, expiresAt, revokedAt?` | unique tokenHash; ownerId; TTL expiresAt |
| templates | `_id, slug, version, status, imageDigest, manifestKey, profileId, commands, ports, exclusions` | unique `(slug,version)`; published status index; immutable published fields |
| sandboxes | `_id,ownerId,name,nameNormalized,templateId,region,cell,state,desired,stateVersion,generation,headRevision,manifestKey?,runtime?,createdAt,updatedAt,deletedAt?` | `(ownerId,updatedAt:-1,_id:-1)`; `(ownerId,nameNormalized,_id)`; `(ownerId,state,updatedAt)`; `(cell,state,updatedAt)`; sparse unique `runtime.taskArn` when present (unset, never null) |
| operations | `_id,ownerId,sandboxId,kind,generation,status,phase,leaseEpoch,leaseUntil?,attempts,errorCode?,createdAt,updatedAt,result?` | `(sandboxId,createdAt)`; `(status,leaseUntil)`; `(ownerId,_id)` |
| launchIntents | `_id,sandboxId,generation,clientToken,requestHash,encryptedBootstrap,expiresAt,taskArn?,status` | unique `(sandboxId,generation)` and clientToken; TTL only after finalized and retention window |
| outbox | `_id,operationId,status,leaseUntil,nextAttemptAt,createdAt,sentAt?` | unique operationId; `(status,nextAttemptAt,leaseUntil)` |
| idempotency | `_id,ownerId,scope,keyHash,requestHash,resourceId,operationId?,result,expiresAt` | unique `(ownerId,scope,keyHash)`; TTL expiresAt (24h minimum) |
| quotaOwners | `_id=ownerId,projectCount,activeCount,version,limits` | primary key; counters nonnegative |
| dailyUsage | `_id,ownerId,dayUTC,reservedSeconds,usedSeconds,vcpuSeconds,memoryGiBSeconds` | unique `(ownerId,dayUTC)` |
| reservations | `_id,ownerId,sandboxId,generation,dayUTC,seconds,status,deadlineAt,releasedAt?,actualSeconds?` | unique `(sandboxId,generation)`; `(ownerId,status)`; `(status,deadlineAt)` |
| revisions | `_id,sandboxId,revision,generation,commitId,manifestKey,manifestHash,logicalBytes,entries,createdAt` | unique `(sandboxId,revision)` and `(sandboxId,commitId)` |
| commits | `_id,sandboxId,generation,commitId,baseRevision,status,stagingBytes,expiresAt,result?` | unique `(sandboxId,generation,commitId)`; `(status,expiresAt)`; no TTL until staging cleanup and replay window |
| workspaceLeases | `_id,sandboxId,kind,revision?,generation?,expiresAt,epoch` | `(sandboxId,expiresAt)`; TTL only after cleanup |
| previewRoutes | `_id,routeHost,ownerId,sandboxId,generation,port,status,expiresAt` | unique routeHost and `(sandboxId,generation,port)`; routeHost never reused; remove only after generation retired |
| grants | `_id,tokenHash,kind,ownerId,sessionId,sandboxId,generation,port?,host?,expiresAt,consumedAt?,revokedAt?` | unique tokenHash; `(sandboxId,generation)`; `(sessionId,revokedAt)`; TTL expiresAt |
| exports | `_id,ownerId,sandboxId,revision,objectKey?,status,expiresAt,operationId` | `(ownerId,status)`; `(sandboxId,revision)`; cleanup before TTL |
| auditEvents | `_id,actorId,actorType,action,resourceId,outcome,requestId,createdAt,metadata` | `(resourceId,createdAt)`; `(actorId,createdAt)`; retention controlled; archive to immutable restricted bucket |

Sample sandbox metadata:
```json
{"_id":"sb-uuid","ownerId":"user-uuid","name":"my-react-app","nameNormalized":"my-react-app","templateId":"react-ts@1","region":"ap-south-1","cell":"cell-001","state":"RUNNING","desired":"RUNNING","stateVersion":5,"generation":1,"headRevision":3,"manifestKey":"workspaces/sb-uuid/manifests/3-commit.json","runtime":{"reservationId":"res-uuid","taskArn":"arn:aws:ecs:region:account:task/cluster/id","phase":"READY","deadlineAt":"2026-11-29T06:00:00Z"}}
```

Sample manifest (hash abbreviated solely for readability, real contract is 64 hex chars):
```json
{"schemaVersion":1,"sandboxId":"sb-uuid","revision":3,"entries":[{"path":"src","type":"directory"},{"path":"src/index.ts","type":"file","size":27,"sha256":"<64 hex>","mode":420}]}
```

## Object buckets
- Templates: versioned, signed immutable manifest + blobs, writable only release role.
- Workspaces: `workspaces/{sandboxId}/blobs/{sha256}`, `manifests/{revision}-{commitId}.json`; encrypted, versioned; no cross-sandbox dedup; object tags not authorization.
- Exports: `exports/{sandboxId}/{exportId}.zip`, short lifecycle, encrypted; access via API.
- Audit and backup: separate accounts, KMS and retention; immutable security audit where required, no raw source in logs. Replica deletion and backup expiry controlled by privacy policy.

## Migration strategy
Expand schema and indexes first (test index build on production-like volume), deploy dual-compatible readers, backfill bounded batches with checkpoint and metrics, switch writes, verify, remove old fields after rollback window. Do not roll back to code incompatible with new mandatory fields. Migration role separate from app; backups before destructive change. For retention jobs, verify delete candidates with current authoritative revision/lease fence. Record migration version in collection and deployment manifest.
