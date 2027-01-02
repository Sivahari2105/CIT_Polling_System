export type Sheet = { name: string; rows: Record<string, string | number>[] }

export async function workbookBytes(sheets: Sheet[]) {
  const { default: ExcelJS } = await import('exceljs/dist/exceljs.min.js')
  const workbook = new ExcelJS.Workbook()
  for (const { name, rows } of sheets) {
    const sheet = workbook.addWorksheet(name)
    const columns = Object.keys(rows[0] ?? {})
    if (!columns.length) continue
    sheet.addRow(columns)
    // Only strings and numbers. ExcelJS requires an explicit object to create a formula.
    for (const row of rows) sheet.addRow(columns.map(key => row[key]))
  }
  return workbook.xlsx.writeBuffer()
}
