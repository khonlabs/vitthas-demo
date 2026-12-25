-- Remembers the tokens of recent batches. Sending a batch again after a lost connection adds no duplicate rows, not even in materialized views.
ALTER TABLE requests MODIFY SETTING non_replicated_deduplication_window = 1000;
ALTER TABLE spans MODIFY SETTING non_replicated_deduplication_window = 1000;
ALTER TABLE exceptions MODIFY SETTING non_replicated_deduplication_window = 1000;
ALTER TABLE request_stats_1m MODIFY SETTING non_replicated_deduplication_window = 1000;
ALTER TABLE service_versions MODIFY SETTING non_replicated_deduplication_window = 1000;
