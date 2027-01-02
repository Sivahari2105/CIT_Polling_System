import 'server-only'
import { db, fetchAll } from './db'
import type { ClassRow, ClassStudent, Student } from '@/types'

export const STUDENT_COLUMNS =
  'reg_no, name, email, department, section, year, gender, h_d, mobile_number, leetcode_contest_id'

// Class mappings participate in authorization. Look them up on each request.
export const allClasses = () =>
  fetchAll<ClassRow>((from, to) =>
    db().from('classes').select('id, department, section, year').order('section').order('year').order('id').range(from, to)
  )

const inClass = (student: Student, item: ClassRow) =>
  student.department === item.department &&
  student.section === item.section &&
  (student.year === item.year || student.year === null || item.year === null)

export const classesOf = async (student: Student) => (await allClasses()).filter((item) => inClass(student, item))

export async function studentsIn(classes: ClassRow[]): Promise<ClassStudent[]> {
  const departments = Array.from(new Set(classes.map((item) => item.department)))
  const sections = Array.from(new Set(classes.flatMap((item) => item.section ?? [])))
  if (departments.length === 0 || sections.length === 0) return []
  const students = await fetchAll<Student>((from, to) =>
    db()
      .from('students')
      .select(STUDENT_COLUMNS)
      .in('department', departments)
      .in('section', sections)
      .order('reg_no')
      .range(from, to)
  )
  return students.flatMap((student) => {
    const match = classes.find((item) => inClass(student, item))
    return match ? [{ ...student, class_id: match.id }] : []
  })
}
