# NATS Request-Reply Reference Architecture

A reference implementation demonstrating a resilient request-reply messaging pattern using NATS, orchestrated by .NET Aspire.

## Architecture

- **Requester**: ASP.NET Core API. Handles incoming HTTP requests and translates them into NATS request-reply messages. Implements resilience using Polly (WaitAndRetry with jitter) to handle `503 Service Unavailable` signals from overloaded replyers.
- **Replyer**: Python microservice. Uses queue groups for scale-out load balancing. Implements strict concurrency limits (max 1000 active tasks per instance) via semaphores, failing fast with a `503` NATS header when capacity is exceeded to provide backpressure.
- **Monitor**: React SPA. Real-time dashboard receiving test results via SignalR to track success, fail-fast, timeout, and retry metrics under various load conditions.
- **Orchestration**: .NET Aspire. Manages the NATS container, Python worker nodes, the ASP.NET API, the React UI, and OpenTelemetry metrics (e.g., `python_pressure`, `python_slots`).

## Prerequisites

- .NET 9.0 SDK (or later)
- Python 3.11+
- Node.js & npm
- Docker Desktop / Podman (for NATS container via Aspire)

## Running the Project

1. Start the .NET Aspire orchestration:
   ```bash
   dotnet run --project src/ReferenceNats.AppHost
   ```
2. Open the Aspire Dashboard URL displayed in your terminal. From there, you can navigate to:
   - The React **Monitor** UI to execute load tests.
   - The **Telemetry / Metrics** views to monitor active processing pressure and available capacity for the Python replyers.

## Testing Scenarios

Use the Monitor UI to simulate different traffic patterns:
- **Normal Load**: Simulates standard traffic, easily handled by the Python workers.
- **High / Extreme Load**: Floods the system. Python workers hit capacity limits and respond with `503`. The C# Requester gracefully catches these and applies exponential backoff and retry strategies.
- **No Replyers (Fail Fast)**: Tests behavior when zero Python workers are available.
- **Replyer Crash (Timeout)**: Tests timeout behavior when a worker receives a message but stops responding.

## Specifications

The development protocol and strict invariants for this repository are defined in `SPEC.md`.
