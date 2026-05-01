import asyncio
import json
import logging
import os
import random
import signal
import sys
import time

from nats.aio.client import Client as NATS
from nats.aio.msg import Msg

from opentelemetry import metrics
from opentelemetry.sdk.metrics import MeterProvider
from opentelemetry.sdk.metrics.export import PeriodicExportingMetricReader
from opentelemetry.exporter.otlp.proto.grpc.metric_exporter import OTLPMetricExporter
from opentelemetry.sdk.resources import Resource

# Basic logging setup
logging.basicConfig(level=logging.INFO, format='%(asctime)s - %(levelname)s - %(message)s')
logger = logging.getLogger(__name__)

# Constants
MAX_CONCURRENT_REQUESTS = 1000
NATS_URL = os.getenv("NATS_URI")
if not NATS_URL:
    logger.error("NATS_URI environment variable is missing.")
    sys.exit(1)

# Metrics setup
resource = Resource(attributes={"service.name": "replyer"})
# Attempt to read OTLP endpoint from env (Aspire automatically provides this)
otlp_endpoint = os.getenv("OTEL_EXPORTER_OTLP_ENDPOINT")

exporter = OTLPMetricExporter(
    endpoint=otlp_endpoint, 
    insecure=otlp_endpoint and otlp_endpoint.startswith("http://")
) if otlp_endpoint else None
reader = PeriodicExportingMetricReader(exporter) if exporter else None
provider = MeterProvider(resource=resource, metric_readers=[reader] if reader else [])
metrics.set_meter_provider(provider)

meter = metrics.get_meter("python.replyer")

handled_counter = meter.create_counter(
    "python_handled_total",
    description="Total number of successfully handled requests",
)
rejected_counter = meter.create_counter(
    "python_busy_rejected_total",
    description="Total number of requests rejected with 503 due to busy state",
)

# Shared state for metrics
active_tasks = 0

def get_pressure(options):
    global active_tasks
    yield metrics.Observation(active_tasks)

def get_slots(options):
    global active_tasks
    yield metrics.Observation(max(0, MAX_CONCURRENT_REQUESTS - active_tasks))

meter.create_observable_gauge(
    "python_pressure",
    callbacks=[get_pressure],
    description="Number of currently active requests",
)

meter.create_observable_gauge(
    "python_slots",
    callbacks=[get_slots],
    description="Available capacity for new requests",
)

async def main():
    global active_tasks

    nc = NATS()

    async def disconnected_cb():
        logger.warning("Disconnected from NATS!")

    async def reconnected_cb():
        logger.info(f"Reconnected to NATS at {nc.connected_url.netloc}")

    async def error_cb(e):
        logger.error(f"NATS error: {e}")

    try:
        await nc.connect(
            servers=[NATS_URL],
            disconnected_cb=disconnected_cb,
            reconnected_cb=reconnected_cb,
            error_cb=error_cb,
        )
        logger.info(f"Connected to NATS server: {NATS_URL}")
    except Exception as e:
        logger.error(f"Failed to connect to NATS: {e}")
        sys.exit(1)

    semaphore = asyncio.Semaphore(MAX_CONCURRENT_REQUESTS)

    async def process_message(msg: Msg):
        global active_tasks
        start_time = time.time()
        
        # Simulate work
        sleep_duration = random.uniform(1.0, 3.0)
        await asyncio.sleep(sleep_duration)
        
        # Build response
        payload = {
            "data": "simulated_data_" + str(random.randint(1000, 9999)),
            "duration": time.time() - start_time
        }
        
        await msg.respond(json.dumps(payload).encode('utf-8'))
        handled_counter.add(1)
        active_tasks -= 1

    async def message_handler(msg: Msg):
        global active_tasks
        
        # Try to acquire semaphore immediately. If it fails, we are at capacity.
        if semaphore.locked():
            # Capacity exceeded
            rejected_counter.add(1)
            # Respond with NATS 503 header per spec V3
            await msg.respond(b"", headers={"status": "503", "description": "Service Unavailable"})
            return

        await semaphore.acquire()
        active_tasks += 1
        
        # Process asynchronously so handler can return immediately and accept more messages
        # We must manually release the semaphore when the processing task finishes.
        task = asyncio.create_task(process_message(msg))
        task.add_done_callback(lambda t: semaphore.release())

    # Subscribe with queue group for scale-out
    sub = await nc.subscribe("tests.run", queue="replyer_queue", cb=message_handler)
    logger.info("Subscribed to tests.run with queue group replyer_queue")

    async def crash_handler(msg: Msg):
        # Simulate crash (do not reply, just hold until NATS cleans up)
        pass

    sub_crash = await nc.subscribe("tests.crash", queue="replyer_queue", cb=crash_handler)
    logger.info("Subscribed to tests.crash with queue group replyer_queue")

    # Keep running until cancelled
    stop_event = asyncio.Event()

    def signal_handler():
        stop_event.set()

    loop = asyncio.get_running_loop()
    for sig in (signal.SIGINT, signal.SIGTERM):
        loop.add_signal_handler(sig, signal_handler)

    await stop_event.wait()
    logger.info("Shutting down...")

    # Cleanup
    await sub.unsubscribe()
    await nc.drain()
    if provider:
        provider.shutdown()

if __name__ == '__main__':
    try:
        asyncio.run(main())
    except KeyboardInterrupt:
        pass
