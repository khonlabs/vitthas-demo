# 0003 รับ OTLP เอง ไม่บังคับใช้ Collector

สถานะ: ใช้อยู่ (2026-12-25)

## บริบท

แผนเดิมมี OpenTelemetry Collector อยู่หน้า ClickHouse แต่ tail sampling ของ Collector ทิ้ง trace ก่อนที่เราจะได้นับ และผู้ใช้ต้องดูแลไฟล์ตั้งค่าอีกหนึ่งชุด

## ตัดสินใจ

`ingest` รับ OTLP/HTTP ทั้ง protobuf และ JSON ที่ `/v1/traces` เอง ประกอบ trace และตัดสิน sampling เอง type ของ protobuf สร้างจากไฟล์ `.proto` ทางการของ OpenTelemetry

## ผลที่ตามมา

- แอปใช้ OpenTelemetry SDK มาตรฐานต่อเข้ามาได้ด้วยตัวแปรแวดล้อมไม่กี่ตัว ทุกภาษา
- ผู้ที่มี Collector อยู่แล้วชี้ `otlphttp` exporter มาได้ทันที
- ยังไม่รองรับ OTLP/gRPC (port 4317) SDK ส่วนใหญ่เลือก HTTP ได้
- Tail-based Sampling เป็น Deep Tech ที่อยู่ในโค้ดของเราเอง อธิบายและวัดผลในเล่มได้
