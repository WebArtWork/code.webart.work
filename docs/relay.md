# Remote launch (relay) through Firestore

One Google account, several devices. A device that runs the agent ("host") shares it; the other devices
write prompts and read the answers. Firestore `onSnapshot` is the only transport. The agent token never
leaves the host.

## Data

All under `agentApps/{appId}/users/{uid}/devices/{deviceId}`:

| Path | Fields |
| --- | --- |
| `devices/{deviceId}` | `name`, `platform`, `agentName`, `allowRemoteApprovals`, `lastSeen` (server time, heartbeat each 30 s; online while younger than 90 s) |
| `.../commands/{id}` | `type` (`message`, `approval`, `cancel`, `createSession`), `status` (`pending`, `running`, `done`, `error`), `sessionId`, `text`, `callId`, `decision`, `error`, `resultSessionId`, `createdAt`, `expireAt` |
| `.../sessions/{sessionId}` | `title`, `updatedAt`, `expireAt` |
| `.../sessions/{sessionId}/log/{entryId}` | `n` (order), `kind` (`user`, `event`), `type`, `text`, `json`, `expireAt` |

Only the four command types are carried out by the host, whatever else is written. Approvals are
answered at the host by default; `allowRemoteApprovals` (off by default) lets other devices answer them.

The trust boundary is the same Google account: anyone signed in as the user can send prompts to a shared
host. Keep remote approvals off unless that is acceptable.

## Rules to add (repository `webart.work`, `firestore.rules`)

Not deployed yet. Without them the relay shows "Could not read your devices".

```
match /agentApps/{appId}/users/{uid}/devices/{deviceId} {
  function owner() { return request.auth != null && request.auth.uid == uid; }
  function only(keys) { return request.resource.data.keys().hasOnly(keys); }

  allow read, delete: if owner();
  allow create, update: if owner() && only(['name', 'platform', 'agentName', 'allowRemoteApprovals', 'lastSeen'])
    && request.resource.data.name is string && request.resource.data.name.size() <= 80
    && request.resource.data.allowRemoteApprovals is bool;

  match /commands/{id} {
    allow read, delete: if owner();
    allow create: if owner() && request.resource.data.status == 'pending'
      && only(['type', 'status', 'sessionId', 'text', 'callId', 'decision', 'createdAt', 'expireAt'])
      && request.resource.data.type in ['message', 'approval', 'cancel', 'createSession']
      && (!('text' in request.resource.data) || request.resource.data.text.size() <= 8000);
    allow update: if owner()
      && request.resource.data.diff(resource.data).affectedKeys().hasOnly(['status', 'error', 'resultSessionId']);
  }

  match /sessions/{sessionId} {
    allow read, delete: if owner();
    allow create, update: if owner() && only(['title', 'updatedAt', 'expireAt']);

    match /log/{entryId} {
      allow read, delete: if owner();
      allow create: if owner() && only(['n', 'kind', 'type', 'text', 'json', 'expireAt'])
        && request.resource.data.kind in ['user', 'event'];
    }
  }
}
```

Also set a Firestore TTL policy on the field `expireAt` for the collection groups `commands`, `sessions`
and `log`, so documents disappear after 7 days.

The queries need no composite index: `commands` filters on `status` only, `sessions` orders by
`updatedAt`, `log` orders by `n`.

## Code

`src/app/feature/relay/`: `relay.model.ts` (types, validation, log to transcript), `relay.bridge.ts`
(host side, tested with `relay.memory-store.ts`), `relay.api.ts` (the Firestore store),
`relay.host.service.ts` (this device as host), `relay.remote.service.ts` (the other devices). Screens:
`/remote` and `/remote/:deviceId/:sessionId`.
