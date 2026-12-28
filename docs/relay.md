# Remote launch (relay) through Firestore

One Google account, several devices. A device that runs the agent ("host") shares it; the other devices
write prompts and read the answers. Firestore `onSnapshot` is the only transport. The agent token never
leaves the host.

## Data

All under `agentApps/{appId}/users/{uid}/devices/{deviceId}`:

| Path | Fields |
| --- | --- |
| `devices/{deviceId}` | `name`, `platform`, `agentName`, `allowRemoteApprovals`, `lastSeen` (server time, heartbeat each 30 s; online while younger than 90 s); optional `machineId` (the computer behind several agents) and `usage` (the account's limits as JSON, `parseUsage` in `feature/device/`), both written by `@wawjs/waw-code-device` |
| `.../commands/{id}` | `type` (`message`, `approval`, `cancel`, `createSession`), `status` (`pending`, `running`, `done`, `error`), `sessionId`, `text`, `callId`, `decision`, `error`, `resultSessionId`, `createdAt`, `expireAt` |
| `.../sessions/{sessionId}` | `title`, `updatedAt`, `expireAt` |
| `.../sessions/{sessionId}/log/{entryId}` | `n` (order), `kind` (`user`, `event`), `type`, `text`, `json`, `expireAt` |

Only the four command types are carried out by the host, whatever else is written. Approvals are
answered at the host by default; `allowRemoteApprovals` (off by default) lets other devices answer them.

The trust boundary is the same Google account: anyone signed in as the user can send prompts to a shared
host. Keep remote approvals off unless that is acceptable.

## Rules (repository `webart.work`, `firestore.rules`)

Deployed to the `webart-work` project on 2026-12-07 (WebArtWork/webart.work PR 6). The rules there are the
source of truth; they allow only the fields in the table above, only for the signed-in Google account that
owns the document (anonymous accounts are refused), and only the four command types. A new field needs a
rule change first. Without the rules the relay shows "Could not read your devices".

Also set a Firestore TTL policy on the field `expireAt` for the collection groups `commands`, `sessions`
and `log`, so documents disappear after 7 days.

The queries need no composite index: `commands` filters on `status` only, `sessions` orders by
`updatedAt`, `log` orders by `n`.

## Code

`src/app/feature/relay/`: `relay.model.ts` (types, validation, log to transcript), `relay.bridge.ts`
(host side, tested with `relay.memory-store.ts`), `relay.api.ts` (the Firestore store),
`relay.host.service.ts` (this device as host; it stays off while the background device offers the same agent), `relay.remote.service.ts` (the other devices). Screens:
the sharing switches on the Devices tab (desktop app), `/remote/:deviceId/:sessionId`, and in a project `/project/:id/remote/:deviceId/:sessionId`. A session on a device
with `allowRemoteApprovals` has Approve and Deny buttons.

## Code reviews on a linked device

A review is a `createSession` command and one `message` command with the diff. It needs a device that
announces `maxPrompt` (70,000); an older one is told to update. A device with
`maxPrompt` also carries out an `approval` command that denies, with remote approvals off, so a review
refuses everything the agent asks for. Allowing still needs the setting on the device.

## Models shared with an organization

A member can share the local models of a computer with `@wawjs/waw-code-device` (`waw-code-device share`, or
**Share models** on the organization's page). It uses the same documents in another place:
`agentApps/{app}/orgs/{orgId}/devices/{uid}_{deviceId}` with `commands` and `sessions/{id}/log` below it.

- The device document has `shareModels: true` and in `agents` the models that are ready. The computer updates both the
  list and `updatedAt` as a heartbeat. Names of Codex, Claude and Grok accounts never go there.
- Every command and session carries the `uid` of its member. The rules let a member read and write only their own, and
  only `createSession` (with `model`), `message` (at most 24,000 characters) and `cancel`. There are no approvals,
  because a shared model has no tools.
- In the app a shared model has one id, `org~{orgId}~{documentId}~{model}` (`relay.shared.ts`), and
  `firestoreRelayStore()` sends such ids to the organization's documents. `RelayRemoteService.machines()` are the own
  devices, `shared()` those of other members, `all()` both.
- Its sessions have one address for all its models (`sessionHome()`), so they stay when a model is removed.
- The owner of the computer can read these sessions. The page of such a session says so.
