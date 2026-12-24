import 'server-only'
import { STUDENT_COLUMNS, allClasses } from './classes'
import { db, unwrap } from './db'
import type { ClassRow, Role, StaffRole, Student } from '@/types'

export interface StudentActor {
  role: 'student'
  id: string
  name: string
  student: Student
}

export interface StaffActor {
  role: StaffRole
  id: string
  name: string
  staffId: number
  department: string
  /** The classes this person may see and poll. */
  classes: ClassRow[]
}

export type Actor = StudentActor | StaffActor

/** The database keeps emails trimmed and in lowercase, so an exact match can use the index. */
async function findByEmail<T>(table: 'students' | 'staffs', columns: string, email: string) {
  return unwrap(await db().from(table).select(columns).eq('email', email).maybeSingle()) as T | null
}

type StaffRow = {
  id: number
  name: string
  email: string
  designation: string
  department: string | null
  section: string | null
  class_id: number | null
}

async function staffClasses(staff: StaffRow, role: StaffRole): Promise<ClassRow[]> {
  const classes = await allClasses()
  if (role === 'hod') return classes.filter((item) => item.department === staff.department)
  if (staff.class_id) return classes.filter((item) => item.id === staff.class_id)
  if (!staff.department || !staff.section) return []
  return classes.filter((item) => item.department === staff.department && item.section === staff.section)
}

/** Looks a person up by email. Students win if an email is in both tables. */
export async function findActor(rawEmail: string | null | undefined): Promise<Actor | null> {
  const email = rawEmail?.trim().toLowerCase()
  if (!email) return null

  const student = await findByEmail<Student>('students', STUDENT_COLUMNS, email)
  if (student) return { role: 'student', id: student.reg_no, name: student.name, student }

  const staff = await findByEmail<StaffRow>('staffs', 'id, name, email, designation, department, section, class_id', email)
  if (!staff) return null
  const role: StaffRole = staff.designation === 'HOD' ? 'hod' : 'faculty'
  return {
    role,
    id: String(staff.id),
    name: staff.name,
    staffId: staff.id,
    department: staff.department ?? '',
    classes: await staffClasses(staff, role),
  }
}

export const dashboardPath = (role: Role) => `/${role}/dashboard`
