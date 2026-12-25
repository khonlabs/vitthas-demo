# 0008 No object storage yet

Status: accepted (2026-12-25)

## Context

The project owner chose RustFS if object storage is needed. We checked that RustFS has a stable release (1.1.0) and uses the S3 API.

## Decision

It is not in Docker Compose yet, because no data is stored as files. All traces are in ClickHouse, which compresses them better.

## When to add it

- To receive source maps, for translating stack traces of bundled code.
- To back up data to another machine, or to move old ClickHouse partitions somewhere cheaper.

When that happens, use Bun's built-in S3 client (`Bun.S3Client`), with no new dependency.
