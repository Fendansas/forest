export interface SheetData {
  name: string
  rows: Record<string, string | number>[]
}

/**
 * Формирует и скачивает Excel-файл.
 * Библиотека xlsx подгружается лениво, чтобы не утяжелять первый запуск.
 */
export async function exportSheets(sheets: SheetData[], filename: string): Promise<void> {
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
  XLSX.writeFile(workbook, filename)
}
