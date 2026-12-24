'use client'

import { useEffect, useMemo, useState } from 'react'
import { Download, RefreshCw } from 'lucide-react'
import toast from 'react-hot-toast'
import Table from './Table'
import { Modal } from '@/components/ui'
import { api, errorMessage, startPolling, useApi } from '@/lib/api'
import { exportLeetCode } from '@/lib/export'
import { formatDateTime } from '@/lib/format'
import type { ClassStudent, LeetCodeRow } from '@/types'

/** Pause between two batches. The server also spaces out the requests within a batch. */
const BATCH_PAUSE_MS = 2_000

interface Props {
  title: string
  /** Null for every class the person looks after. */
  classId: number | null
  students: ClassStudent[]
  onClose: () => void
}

function statusOf({ queued, stats, error }: LeetCodeRow) {
  if (queued) return { text: error ? `Will retry: ${error}` : 'Waiting', style: 'text-amber-400' }
  if (error) return { text: error, style: 'text-red-400' }
  return stats ? { text: 'Success', style: 'text-green-400' } : { text: 'Not fetched', style: 'text-slate-400' }
}

export default function LeetCodeDialog({ title, classId, students, onClose }: Props) {
  const { data, error, refresh } = useApi<LeetCodeRow[]>(`/api/leetcode${classId ? `?classId=${classId}` : ''}`)
  const [isStarting, setIsStarting] = useState(false)
  const [workError, setWorkError] = useState<string | null>(null)
  const [query, setQuery] = useState('')

  const rows = useMemo(() => {
    const byRegNo = new Map(students.map((student) => [student.reg_no, student]))
    return (data ?? []).flatMap((row) => {
      const student = byRegNo.get(row.reg_no)
      return student ? [{ ...row, student }] : []
    })
  }, [data, students])
  const hasQueue = rows.some((row) => row.queued)

  // While this window is open it asks the server to work through the queue, even in a hidden tab.
  useEffect(() => {
    if (!hasQueue) return
    const work = async () => {
      try {
        await api('/api/leetcode/work', 'POST')
        setWorkError(null)
      } catch (error) {
        setWorkError(errorMessage(error))
        throw error
      }
      await refresh()
    }
    return startPolling(work, BATCH_PAUSE_MS, { whileHidden: true })
  }, [hasQueue, refresh])

  const start = async () => {
    setIsStarting(true)
    try {
      const { queued } = await api<{ queued: number }>('/api/leetcode', 'POST', { classId })
      if (queued === 0) toast.success('Everything was fetched within the last hour')
      await refresh()
    } catch (error) {
      toast.error(errorMessage(error))
    } finally {
      setIsStarting(false)
    }
  }

  const isFetching = isStarting || hasQueue
  const fetched = rows.flatMap(({ student, stats, fetched_at }) => (stats ? [{ student, stats, fetchedAt: fetched_at }] : []))
  const finished = rows.filter((row) => !row.queued && (row.stats || row.error)).length
  const failed = rows.filter((row) => !row.queued && row.error).length
  const search = query.trim().toLowerCase()
  const visible = rows.filter(({ student }) =>
    [student.name, student.reg_no, student.leetcode_contest_id].some((value) => value?.toLowerCase().includes(search))
  )
  const progress = rows.length ? Math.round((finished / rows.length) * 100) : 0
  const problem = error ?? workError

  return (
    <Modal title={`LeetCode Data – ${title}`} onClose={onClose} size="max-w-7xl">
      <div className="space-y-4">
        <div className="flex flex-wrap items-center gap-3">
          <button onClick={start} disabled={isFetching || !data || students.length === 0} className="btn-primary flex items-center space-x-2 disabled:opacity-50">
            <RefreshCw className={`w-4 h-4 ${isFetching ? 'animate-spin' : ''}`} />
            <span>{isFetching ? `Fetching... ${progress}%` : 'Start Fetching'}</span>
          </button>
          <button
            onClick={() => exportLeetCode(`LeetCode Data ${title}`, fetched).catch(() => toast.error('Could not create the Excel file'))}
            disabled={isFetching || fetched.length === 0}
            className="btn-accent flex items-center space-x-2 disabled:opacity-50"
          >
            <Download className="w-4 h-4" />
            <span>Download Excel</span>
          </button>
          <input
            type="search"
            aria-label="Search students"
            placeholder="Search by name, registration number or username"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            className="input-field max-w-sm"
          />
          <span className="text-sm text-slate-400">
            {students.length} students • {fetched.length} fetched • {failed} failed
          </span>
        </div>
        {problem && (
          <p role="alert" className="text-sm text-red-300">
            {problem}
          </p>
        )}
        <p className="text-sm text-slate-400">
          Results are saved and reused for an hour. If you close this window, open it again to carry on.
        </p>
        <div className="w-full bg-slate-700 rounded-full h-2">
          <div className="bg-gradient-to-r from-primary-500 to-accent-500 h-2 rounded-full transition-all" style={{ width: `${progress}%` }} />
        </div>
        <Table
          rows={visible}
          rowKey={({ student }) => student.reg_no}
          headerStyle="from-violet-600/90 via-purple-600/90 to-fuchsia-600/90"
          empty={data ? 'No students found' : 'Loading...'}
          columns={[
            { header: 'Student', cell: ({ student }) => `${student.name} (${student.reg_no})`, className: 'text-white' },
            { header: 'LeetCode', cell: ({ student }) => student.leetcode_contest_id || 'N/A', className: 'font-mono text-slate-300' },
            { header: 'Total', cell: ({ stats }) => stats?.totalSolved ?? '–' },
            { header: 'Easy', cell: ({ stats }) => stats?.easySolved ?? '–', className: 'text-green-400' },
            { header: 'Medium', cell: ({ stats }) => stats?.mediumSolved ?? '–', className: 'text-yellow-400' },
            { header: 'Hard', cell: ({ stats }) => stats?.hardSolved ?? '–', className: 'text-red-400' },
            { header: 'Rating', cell: ({ stats }) => stats?.rating || '–' },
            { header: 'Contests', cell: ({ stats }) => stats?.attendedContests ?? '–' },
            {
              header: 'Status',
              cell: (row) => <span className={statusOf(row).style}>{statusOf(row).text}</span>,
            },
            { header: 'Fetched', cell: ({ fetched_at }) => (fetched_at ? formatDateTime(fetched_at) : '–') },
          ]}
        />
      </div>
    </Modal>
  )
}
