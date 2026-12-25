# 0003 Receive OTLP directly, without requiring a Collector

Status: accepted (2026-12-25)

## Context

The original plan put the OpenTelemetry Collector in front of ClickHouse. But the Collector's tail sampling drops traces before we can count them, and users would have another config file to look after.

## Decision

`ingest` receives OTLP/HTTP itself, both protobuf and JSON, at `/v1/traces`. It assembles traces and decides sampling. The protobuf types are generated from OpenTelemetry's official `.proto` files.

## Consequences

- Apps in any language can connect with a standard OpenTelemetry SDK and a few environment variables.
- People who already run a Collector can point its `otlphttp` exporter here right away.
- OTLP/gRPC (port 4317) is not supported yet. Most SDKs can use HTTP.
- Tail-based Sampling is a Deep Tech part in our own code, so the thesis can explain and measure it.
