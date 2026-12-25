-- จำ token ของชุดที่เขียนล่าสุด ส่งชุดเดิมซ้ำหลังการเชื่อมต่อขาดแล้วแถวไม่ซ้ำ รวมถึงใน materialized view
ALTER TABLE requests MODIFY SETTING non_replicated_deduplication_window = 1000;
ALTER TABLE spans MODIFY SETTING non_replicated_deduplication_window = 1000;
ALTER TABLE exceptions MODIFY SETTING non_replicated_deduplication_window = 1000;
ALTER TABLE request_stats_1m MODIFY SETTING non_replicated_deduplication_window = 1000;
ALTER TABLE service_versions MODIFY SETTING non_replicated_deduplication_window = 1000;
