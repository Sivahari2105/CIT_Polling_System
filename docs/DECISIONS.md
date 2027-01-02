# PollFlow decisions

## R1 · Concurrent writes
The old check and write could interleave. Each RPC now holds the same row lock through validation and write. Ordered group locks avoid opposite lock order. A label check also catches stale browser tabs, which locking alone cannot fix. Very popular polls serialize writers and may queue. The unique pair still permits changing an answer. Deploy the SQL before the server and drain old writers.
