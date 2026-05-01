var builder = DistributedApplication.CreateBuilder(args);

var nats = builder.AddNats("nats");

var replyer = builder.AddDockerfile("replyer", "../../src/Replyer")
    .WithReference(nats)
    .WithEnvironment("NATS_URL", nats.GetEndpoint("tcp"))
    .WithOtlpExporter()
    .WithReplicas(3);

var requester = builder.AddProject<Projects.Requester>("requester")
    .WithReference(nats)
    .WithEnvironment("NATS_URL", nats.GetEndpoint("tcp"));

var monitor = builder.AddNpmApp("monitor", "../../src/monitor")
    .WithReference(requester)
    .WithHttpEndpoint(env: "PORT")
    .WithExternalHttpEndpoints()
    .PublishAsDockerFile();

builder.Build().Run();
