# Request to find the version from the code

What the project owner wrote on 26 December 2026, about apps on a host that does not tell them which commit they run:

> ให้ SDK สร้างเลขเวอร์ชันจากโค้ดของแอปเองตอนเริ่มทำงาน โค้ดเปลี่ยนเมื่อไร Vitthas ก็เห็นเป็น deploy ใหม่ โดยไม่ต้องแก้ Dockerfile และไม่ต้องเปลี่ยนเลขใน env ทุกรอบ ถ้าหา commit เจอก็ใช้ commit ก่อนเหมือนเดิม

In English: the SDK makes the version from the code of the app when it starts. When the code changes, Vitthas sees a new deploy, without a change in the Dockerfile and without a new number in the environment every time. If a commit can be found, it still comes first. [ADR 0025](../wiki/decisions/0025-version-from-the-code.md) has the details.
