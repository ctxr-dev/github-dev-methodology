## Purpose

The request scheduler is the generic pacer and rate-limit store that every GitHub call goes through, so that parallel processes sharing one token stay inside GitHub's rate limits and a rate limit never stalls a hook.

## ADDED Requirements

### Requirement: Scheduler: the generic layer holds only the pacer and the store

`core/request/*` SHALL hold only the generic pacer and the store and no GitHub word; the `gh` call, the version header and the response classifier SHALL live in the GitHub transport, and a test SHALL fail when `core` imports a provider or a client.

**Decisions**: D034, D079

#### Scenario: Core request files stay generic

- **GIVEN** the files of `core/request/*`
- **WHEN** the import test runs
- **THEN** no file imports from `providers` or `clients`

### Requirement: Scheduler: one rate-limit store per host and login

The scheduler SHALL keep one `ratelimit.sqlite` per host and login, journal mode DELETE, with the table `pace(k,v)`, so that every process that uses one token shares one budget; it SHALL require a Node whose bundled SQLite has the WAL-reset fix (Node 22.22.3 or newer). Opening a file left in another journal mode SHALL switch it to DELETE, and a file that cannot be switched SHALL be refused as busy.

**Decisions**: D034, D079, D082, D1237

#### Scenario: Two logins on one host use two stores

- **GIVEN** two logins on `github.com`
- **WHEN** each login makes a call
- **THEN** each login has its own `ratelimit.sqlite` and neither sees the other's gates

#### Scenario: Four processes share one budget

- **GIVEN** four processes that use one login
- **WHEN** all four write at the same time
- **THEN** together they stay inside the write pacer's allowance

#### Scenario: A file left in WAL is switched

- **GIVEN** a `ratelimit.sqlite` whose journal mode is WAL
- **WHEN** the store is opened
- **THEN** its journal mode is DELETE, its rows are kept and no `-wal` or `-shm` file is left

### Requirement: Scheduler: the login read that names the store is not scheduled

The read of the `gh` login (`gh api user`) SHALL be the one GitHub read outside the scheduler, because the store path is made from host and login and the scheduler cannot exist before the login is known; the read SHALL run once per process, and every request after it SHALL go through the scheduler. A process that starts while a secondary gate is closed sends this one read inside the gate.

**Decisions**: D079, D892

#### Scenario: A late process sends the login read inside a closed gate

- **GIVEN** a secondary gate that is two minutes ahead in the store of the login
- **WHEN** a process that has not yet read its login makes its first call
- **THEN** the login read is sent at once, and the call itself is sent only after the gate opens

#### Scenario: The login is read once

- **GIVEN** a process that has read its login
- **WHEN** it makes more calls
- **THEN** no further login read is sent

### Requirement: Scheduler: gates are set on 403 and 429 and clipped on read

A 403 or 429 response SHALL set a gate in the store, and a secondary-limit gate SHALL block every call of that host and login; a gate read from the store SHALL be clipped to at most now plus 15 minutes for a secondary limit and now plus 65 minutes for a primary limit.

**Decisions**: D079

#### Scenario: A secondary limit blocks all calls

- **GIVEN** a 429 secondary-limit response was classified
- **WHEN** any other call of that host and login is made
- **THEN** it waits on the gate and does not reach GitHub

#### Scenario: A far gate is clipped

- **GIVEN** the store holds a secondary gate one day ahead
- **WHEN** the gate is read
- **THEN** it is treated as at most 15 minutes ahead

### Requirement: Scheduler: sleeps are short and a hook never waits long

The scheduler SHALL sleep in slices of at most 60 seconds, and a hook-path caller SHALL pass `maxWaitMs` of at most 30 seconds and SHALL fail rather than sleep a gate out.

**Decisions**: D079

#### Scenario: A hook is not held by a gate

- **GIVEN** a gate that is five minutes away
- **WHEN** a hook-path call is made with `maxWaitMs` of 30 seconds
- **THEN** it returns the rate-limit failure within 30 seconds

### Requirement: Scheduler: writes are paced

The write pacer SHALL admit a burst of 40 writes and then one write every 8 seconds, and two writes SHALL never be closer than 1 second; with `--fast` for one run the spacing SHALL be a flat 1 second, unless a secondary limit was answered in the last 30 minutes: then it SHALL double per strike, up to 8 seconds. A write that would be granted more than 256 seconds ahead SHALL be refused, never given a slot another write holds.

**Decisions**: D079, D1235, D1239

#### Scenario: The burst ends at 40

- **GIVEN** an empty pacer with no minimum spacing
- **WHEN** 41 writes are requested at once
- **THEN** 40 pass at once and the 41st waits 8 seconds

#### Scenario: Writes are one second apart

- **GIVEN** an empty pacer at its default spacing
- **WHEN** 3 writes are requested at once
- **THEN** they are granted 1 second apart

#### Scenario: Fast spaces writes by one second

- **GIVEN** a run started with `--fast`
- **WHEN** writes are requested after the burst
- **THEN** they are spaced by 1 second

#### Scenario: A strike keeps the spacing under fast

- **GIVEN** a run started with `--fast` and a secondary limit answered 5 minutes ago
- **WHEN** writes are requested
- **THEN** they are spaced by 2 seconds, and by 1 second once 30 minutes have passed since that answer

#### Scenario: A full queue refuses instead of sharing a slot

- **GIVEN** 150 writes requested at one instant
- **WHEN** the pacer grants slots
- **THEN** the granted slots are at least 1 second apart and at most 256 seconds ahead, and the rest are refused

### Requirement: Scheduler: at most three attempts and no write retry on server or transport errors

A call SHALL be attempted at most 3 times, and a write SHALL never be retried after a 5xx response or a transport error.

**Decisions**: D079

#### Scenario: A write that met a 502 is not repeated

- **GIVEN** a write that received a 502
- **WHEN** the scheduler decides
- **THEN** the write is not sent again and the failure is returned

#### Scenario: A read is attempted three times

- **GIVEN** a read that always receives a 502
- **WHEN** it runs
- **THEN** it is attempted 3 times and then fails

### Requirement: Scheduler: an unavailable store stops writes only

The scheduler SHALL tell a busy store from a corrupt one; with the store unavailable, reads SHALL continue and writes SHALL exit 7, `doctor` SHALL say that the file is damaged, and `calmer cleanup --only state` SHALL rename it aside after a preview.

**Decisions**: D080

#### Scenario: A corrupt store

- **GIVEN** `ratelimit.sqlite` is corrupt
- **WHEN** a read and a write are requested
- **THEN** the read runs and the write exits 7

#### Scenario: A busy store is not damage

- **GIVEN** another process holds the store
- **WHEN** a call is made
- **THEN** `doctor` does not report the file as damaged

### Requirement: Scheduler: polling shares the budget

A poll loop SHALL read one GraphQL snapshot per pull request every 60 seconds plus or minus 15 percent, through the scheduler.

**Decisions**: D079

#### Scenario: The poll interval varies

- **GIVEN** a watch over one pull request
- **WHEN** it polls repeatedly
- **THEN** every interval is between 51 and 69 seconds and each poll is one GraphQL snapshot
