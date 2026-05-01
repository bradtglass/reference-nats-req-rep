# SPEC

## §G
Create NATS req/reply reference arch. Requester = ASP.NET Core. Replyer = Python. Monitor = React UI. Orchestrate = Aspire.

## §C
- Python replyer scale out via queue groups.
- Aspire orchestrate `aspire run`.
- Telemetry → Aspire OTEL dashboard.

## §I
api: POST /api/tests/run → 200 {runId}
api: GET /api/tests/runs/{runId} → 200 {status, results}
api: SignalR /hubs/tests → real-time test updates
nats: req req.subject → rep {data, duration}
metric: python_pressure → gauge (active tasks)
metric: python_slots → gauge (available capacity)
metric: python_handled_total → counter
metric: python_busy_rejected_total → counter

## §V
V1: ASP.NET active in-flight calls to Python ≤ 5000.
V2: Python active processing ≤ 1000.
V3: Python active > 1000 → immediate NATS 503 header.
V4: 503 header → ASP.NET Polly WaitAndRetry + jitter (contrib) ≤ 8 retries.
V5: Python response time ∈ [1s, 3s] (random).
V6: NATS no replyers → ASP.NET fail fast.
V7: Python reply timeout → ASP.NET request timeout.
V8: Python success → response has payload (random data, duration).
V9: Test case "Normal load" → verify success.
V10: Test case "High load" → trigger busy, verify Polly retry.
V11: Test case "No replyers" → verify fail fast.
V12: Test case "Replyer crash" → verify request timeout.
V13: ∀ http launch profile → ASPIRE_ALLOW_UNSECURED_TRANSPORT = true
V14: Monitor test results must validate: Success + FailFast + Timeout + RetryExhausted == TotalEvents.

## §T
id|status|task|cites
T1|x|setup aspire orchestration|.|
T2|x|create python replyer base|V5,V8
T3|x|implement python concurrency limit (1000) & busy signal|V2,V3
T4|x|implement python NATS queue group scale out|C1
T5|x|implement python metrics|I.metric
T6|x|create asp.net requester base|.|
T7|x|implement asp.net concurrency limit (5000)|V1
T8|x|implement asp.net Polly backoff/retry|V4
T9|x|implement asp.net fail fast on no replyers|V6
T10|x|implement asp.net request timeout|V7
T11|x|create react ui monitor|.|
T12|x|implement asp.net api for test runs|I.api
T13|x|implement test case: normal load|V9
T14|x|implement test case: high load (trigger retry)|V10
T15|x|implement test case: no replyers (fail fast)|V11
T16|x|implement test case: replyer crash (timeout)|V12
T17|x|implement test case: extreme load (trigger heavy retries)|V10,V14

## §B
id|date|cause|fix
B1|2026-05-01|Aspire 13 requires `Aspire.Hosting.JavaScript` and `AddViteApp` instead of `NodeJs`/`AddNpmApp`|Migrated to `Aspire.Hosting.JavaScript`
B2|2026-05-01|C# DI infers concrete `AsyncRetryPolicy` when calling `AddSingleton(policy)`|Explicitly typed `AddSingleton<IAsyncPolicy<NatsMsg<byte[]>>>(policy)`
B3|2026-05-01|Aspire passes NATS_URL as `tcp://` which breaks `nats-py`|String replace `tcp://` with `nats://` in Python
B4|2026-05-01|Aspire OTEL passes `http://` endpoint which breaks python gRPC cert verification|Set `insecure=True` when endpoint scheme is `http://`
B5|2026-05-01|Aspire AppHost blocks http profile without explicit transport flag|V13
B6|2026-05-01|Monitor dashboard lacks clarity on total expected events and retries done, making it hard to validate test expectations|V14
B7|2026-05-01|Crash test used `tests.run` → succeed. Python didn't simulate crash|Use `tests.crash` & Python sleep handler
B8|2026-05-02|`python_slots` OTel callback shadowed global `active_tasks` variable|Use `state` dictionary for cross-scope mutation
B9|2026-05-02|Monitor UI clunky, overlaps, bad colors|Redesign with modern aesthetics (glassmorphism, gradients, animations)
