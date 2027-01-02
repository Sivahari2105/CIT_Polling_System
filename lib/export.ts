import { formatDateTime, percent } from './format'
import { countOptions } from './poll-rules'
import type { ClassStudent, LeetCodeResult, PollResults, StaffPoll } from '@/types'

import { workbookBytes, type Sheet } from './workbook'

async function saveWorkbook(title: string, sheets: Sheet[]) {
  const bytes = await workbookBytes(sheets)
  const safeTitle = title.replace(/[<>:"/\\|?*]/g, '-').replace(/\s+/g, '_').slice(0, 100)
  const date = new Date().toLocaleDateString('en-GB').replace(/\//g, '_')
  const link = document.createElement('a')
  link.href = URL.createObjectURL(new Blob([new Uint8Array(bytes)]))
  link.download = `${safeTitle}_${date}.xlsx`
  link.click()
  setTimeout(() => URL.revokeObjectURL(link.href), 30000)
}

const studentColumns = (student: ClassStudent) => ({
  'Registration Number': student.reg_no,
  'Student Name': student.name,
  'Mobile Number': student.mobile_number ?? 'N/A',
  'H/D': student.h_d ?? 'N/A',
  Gender: student.gender ?? 'N/A',
  Email: student.email,
  Department: student.department,
  Section: student.section,
  Year: student.year ?? 'N/A',
})

export const exportStudents = (title: string, students: ClassStudent[]) =>
  saveWorkbook(title, [
    {
      name: 'Students',
      rows: students.map((student) => ({
        ...studentColumns(student),
        'LeetCode ID': student.leetcode_contest_id ?? 'N/A',
      })),
    },
  ])

export function exportPollResults(poll: StaffPoll, { students, responses }: PollResults) {
  const byRegNo = new Map(responses.map((response) => [response.student_reg_no, response]))
  const counts = countOptions(poll.options, responses)
  return saveWorkbook(poll.title, [
    {
      name: 'Responded',
      rows: students.flatMap((student) => {
        const response = byRegNo.get(student.reg_no)
        if (!response) return []
        return [
          {
            ...studentColumns(student),
            Response: response.response ?? '',
            'Responded At': formatDateTime(response.responded_at),
          },
        ]
      }),
    },
    {
      name: 'Not Responded',
      rows: students.filter((student) => !byRegNo.has(student.reg_no)).map(studentColumns),
    },
    {
      name: 'Summary',
      rows: [
        { Item: 'Poll', Value: poll.title },
        { Item: 'Created by', Value: poll.staff_name },
        { Item: 'Total students', Value: students.length },
        { Item: 'Responded', Value: responses.length },
        { Item: 'Not responded', Value: students.length - responses.length },
        { Item: 'Response rate (%)', Value: percent(responses.length, students.length) },
        ...poll.options.map((option, index) => ({ Item: `Chose "${option}"`, Value: counts[index] })),
      ],
    },
  ])
}

export const exportLeetCode = (title: string, rows: { student: ClassStudent; stats: LeetCodeResult; fetchedAt: string | null }[]) =>
  saveWorkbook(title, [
    {
      name: 'LeetCode Data',
      rows: rows.map(({ student, stats, fetchedAt }, index) => ({
        'S.No': index + 1,
        'Registration No': student.reg_no,
        Name: student.name,
        Department: student.department,
        Section: student.section,
        'LeetCode Username': stats.username,
        'Real Name': stats.realName,
        'Total Solved': stats.totalSolved,
        'Easy Solved': stats.easySolved,
        'Medium Solved': stats.mediumSolved,
        'Hard Solved': stats.hardSolved,
        'Easy Percentage': stats.easyPercentage,
        'Medium Percentage': stats.mediumPercentage,
        'Hard Percentage': stats.hardPercentage,
        'Contest Rating': stats.rating,
        'Global Ranking': stats.globalRanking,
        'Attended Contests': stats.attendedContests,
        'Top Percentage': stats.topPercentage,
        Badge: stats.badge,
        'Contest Badge': stats.contestBadge,
        'Fetched At': formatDateTime(fetchedAt),
      })),
    },
  ])
