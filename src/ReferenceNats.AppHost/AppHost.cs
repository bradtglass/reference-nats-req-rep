var builder = DistributedApplication.CreateBuilder(args);

var nats = builder.AddNats("nats");

for (int i = 0; i < 3; i++)
{
    builder.AddDockerfile($"replyer-{i}", "../../src/Replyer")
        .WithReference(nats)
        .WithEnvironment("NATS_URL", nats.GetEndpoint("tcp"))
        .WithOtlpExporter();
}

var requester = builder.AddProject<Projects.Requester>("requester")
    .WithReference(nats)
    .WithEnvironment("NATS_URL", nats.GetEndpoint("tcp"));

var monitor = builder.AddViteApp("monitor", "../../src/monitor")
    .WithReference(requester)
    .WithHttpEndpoint(env: "PORT")
    .WithExternalHttpEndpoints()
    .PublishAsDockerFile();

builder.Build().Run();
