using Microsoft.AspNetCore.SignalR;
using NATS.Client.Core;
using Polly;
using Polly.Contrib.WaitAndRetry;
using System.Text.Json;

var builder = WebApplication.CreateBuilder(args);

builder.AddServiceDefaults();

// Add SignalR
builder.Services.AddSignalR();

// V1: Limit active in-flight calls to 5000
builder.Services.AddSingleton(new SemaphoreSlim(5000, 5000));

// NATS configuration
var natsUrl = builder.Configuration["NATS_URI"] ?? throw new InvalidOperationException("NATS_URI environment variable is missing.");
builder.Services.AddSingleton<INatsConnection>(sp => 
{
    // V7: Request timeout
    var opts = NatsOpts.Default with { Url = natsUrl, RequestTimeout = TimeSpan.FromSeconds(5) };
    return new NatsConnection(opts);
});

// V4: 503 header -> WaitAndRetry + jitter (contrib) <= 8 retries
var delay = Backoff.DecorrelatedJitterBackoffV2(medianFirstRetryDelay: TimeSpan.FromMilliseconds(500), retryCount: 8);
var retryPolicy = Policy<NatsMsg<byte[]>>
    .HandleResult(msg => msg.Headers != null && msg.Headers.TryGetValue("status", out var status) && status == "503")
    .WaitAndRetryAsync(delay, onRetry: (outcome, timespan, retryAttempt, context) =>
    {
        if (context.TryGetValue("OnRetry", out var onRetryObj) && onRetryObj is Action onRetry)
        {
            onRetry();
        }
    });

builder.Services.AddSingleton<IAsyncPolicy<NatsMsg<byte[]>>>(retryPolicy);

var app = builder.Build();

app.MapDefaultEndpoints();

app.MapHub<TestHub>("/hubs/tests");

app.MapPost("/api/tests/run", async (TestRequest req, IHubContext<TestHub> hubContext, INatsConnection nats, SemaphoreSlim semaphore, IAsyncPolicy<NatsMsg<byte[]>> policy) =>
{
    var runId = Guid.NewGuid().ToString();
    
    // Fire and forget the test execution to return 200 immediately
    _ = Task.Run(async () =>
    {
        await hubContext.Clients.All.SendAsync("TestStarted", new { RunId = runId, Type = req.Type });
        
        var tasks = new List<Task>();
        int requestCount = req.Type switch
        {
            "Normal" => 50,
            "High" => 2000,
            "Extreme" => 10000,
            "Crash" => 1,
            "NoReplyers" => 1,
            _ => 1
        };

        int successCount = 0;
        int failFastCount = 0;
        int timeoutCount = 0;
        int retryExhaustedCount = 0;
        int retriesDoneCount = 0;

        for (int i = 0; i < requestCount; i++)
        {
            var taskId = i;
            tasks.Add(Task.Run(async () =>
            {
                // V1: Enforce concurrency limit
                await semaphore.WaitAsync();
                try
                {
                    var context = new Context();
                    context["OnRetry"] = new Action(() => Interlocked.Increment(ref retriesDoneCount));

                    // Execute request with Polly retry policy
                    var reply = await policy.ExecuteAsync(async (ctx) =>
                    {
                        var subject = req.Type switch
                        {
                            "NoReplyers" => "tests.no_replyers",
                            "Crash" => "tests.crash",
                            _ => "tests.run"
                        };
                        return await nats.RequestAsync<byte[], byte[]>(subject, []);
                    }, context);

                    if (reply.Headers != null && reply.Headers.TryGetValue("status", out var status) && status == "503")
                    {
                        Interlocked.Increment(ref retryExhaustedCount);
                    }
                    else
                    {
                        Interlocked.Increment(ref successCount);
                    }
                }
                catch (NatsNoRespondersException)
                {
                    // V6: Fail fast
                    Interlocked.Increment(ref failFastCount);
                }
                catch (OperationCanceledException)
                {
                    // V7: Timeout
                    Interlocked.Increment(ref timeoutCount);
                }
                catch (Exception ex)
                {
                    Console.WriteLine($"Exception in task: {ex.GetType().Name} - {ex.Message}");
                    Interlocked.Increment(ref timeoutCount);
                }
                finally
                {
                    semaphore.Release();
                }
            }));
        }

        await Task.WhenAll(tasks);

        bool isValid = (successCount + failFastCount + timeoutCount + retryExhaustedCount) == requestCount;

        await hubContext.Clients.All.SendAsync("TestCompleted", new
        {
            RunId = runId,
            Type = req.Type,
            TotalEvents = requestCount,
            Success = successCount,
            FailFast = failFastCount,
            Timeout = timeoutCount,
            RetryExhausted = retryExhaustedCount,
            RetriesDone = retriesDoneCount,
            IsValid = isValid
        });
    });

    return Results.Ok(new { RunId = runId });
});

app.Run();

public record TestRequest(string Type);
public class TestHub : Hub { }
