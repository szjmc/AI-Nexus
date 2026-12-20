"""Serial HTTP baseline against a local instance. /search makes no writes."""
import os
import statistics
import time
import httpx

def measure(count=50):
    key = os.environ["KEY_1"]
    with httpx.Client(base_url="http://127.0.0.1:8100",
                      headers={"Authorization": "Bearer " + key},trust_env=False) as client:
        client.get("/health").raise_for_status()
        elapsed = []
        for i in range(count):
            start = time.perf_counter_ns()
            response = client.post("/search",json={"question":["差旅","发票","XYZ"][i%3]})
            response.raise_for_status()
            elapsed.append((time.perf_counter_ns()-start)/1e6)
        print(f"POST /search serial n={count} p50={statistics.median(elapsed):.2f}ms "
              f"p95={sorted(elapsed)[int(count*.95)]:.2f}ms")

if __name__ == "__main__":
    measure()

