export interface SheetData {
  name: string
  rows: Record<string, string | number>[]
}

async function makeWorkbook(sheets: SheetData[]) {
  const XLSX = await import('xlsx')
  const workbook = XLSX.utils.book_new()
  for (const sheet of sheets) {
    const rows = sheet.rows.length ? sheet.rows : [{ 'Нет данных': '' }]
    const worksheet = XLSX.utils.json_to_sheet(rows)
    const keys = Object.keys(rows[0] ?? {})
    worksheet['!cols'] = keys.map((key) => ({ wch: Math.min(42, Math.max(12, key.length + 2)) }))
    const safeName = sheet.name.replace(/[\\/?*[\]:]/g, ' ').slice(0, 31) || 'Лист'
    XLSX.utils.book_append_sheet(workbook, worksheet, safeName)
  }
  return { XLSX, workbook }
}

/** Формирует Excel-файл в памяти — например, чтобы отправить его через «Поделиться». */
export async function buildSheetsFile(sheets: SheetData[], filename: string): Promise<File> {
  const { XLSX, workbook } = await makeWorkbook(sheets)
  const data = XLSX.write(workbook, { bookType: 'xlsx', type: 'array' }) as ArrayBuffer
  return new File([data], filename, {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  })
}

/**
 * Формирует и скачивает Excel-файл.
 * Библиотека xlsx подгружается лениво, чтобы не утяжелять первый запуск.
 */
export async function exportSheets(sheets: SheetData[], filename: string): Promise<void> {
  const { XLSX, workbook } = await makeWorkbook(sheets)
  XLSX.writeFile(workbook, filename)
}
