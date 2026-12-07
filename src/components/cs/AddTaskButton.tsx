import { getCsuiteSnapshot } from '@/lib/csuite'
import { AddTaskForm } from './AddTask'

// Server wrapper: reads the epics so the form can offer them. Shows nothing until a plan has been published.
export async function AddTaskButton() {
  const r = await getCsuiteSnapshot()
  if (r.state !== 'ok' || !(r.snapshot.epics ?? []).length) return null
  return <AddTaskForm epics={(r.snapshot.epics ?? []).map(e => ({ num: e.num, id: e.id, title: e.title }))} />
}
