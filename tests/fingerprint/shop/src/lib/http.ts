export class HttpError extends Error {
  override name = 'HttpError'
  constructor(readonly status: number) {
    super(`Request failed with status code ${status}`)
  }
}

/** ตัวเรียก HTTP กลางที่ทุก client ใช้ร่วมกัน */
export async function request<T>(url: string): Promise<T> {
  const response = await fetch(url)
  if (!response.ok) throw new HttpError(response.status)
  return response.json() as Promise<T>
}
