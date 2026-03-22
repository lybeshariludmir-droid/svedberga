import React, { useMemo, useState } from 'react'

function todayIsoDate() {
  return new Date().toISOString().slice(0, 10)
}

export default function WorkSchedules({ readOnly = false }) {
  const [workers, setWorkers] = useState([
    { id: 1, name: 'Erik Svensson', role: 'Team Lead', phone: '070-111 11 11', zone: 'North', available: true, skills: ['maintenance', 'inspection'] },
    { id: 2, name: 'Lisa Bergstrom', role: 'Technician', phone: '070-222 22 22', zone: 'Central', available: true, skills: ['maintenance'] },
    { id: 3, name: 'Per Andersson', role: 'Assistant', phone: '070-333 33 33', zone: 'South', available: false, skills: ['delivery'] },
    { id: 4, name: 'Inga Lindgren', role: 'Specialist', phone: '070-444 44 44', zone: 'North', available: true, skills: ['installation', 'maintenance'] }
  ])

  const [jobs, setJobs] = useState([
    { id: 101, title: 'Garden Maintenance - Anders', date: todayIsoDate(), startTime: '08:30', status: 'planned', priority: 'high', zone: 'North', requiredSkill: 'maintenance', assignedWorkerId: 1 },
    { id: 102, title: 'Inspection - Maria', date: todayIsoDate(), startTime: '10:30', status: 'pending', priority: 'medium', zone: 'Central', requiredSkill: 'inspection', assignedWorkerId: null },
    { id: 103, title: 'Install Lighting - Johan', date: todayIsoDate(), startTime: '13:00', status: 'in-progress', priority: 'high', zone: 'North', requiredSkill: 'installation', assignedWorkerId: 4 }
  ])

  const [selectedDate, setSelectedDate] = useState(todayIsoDate())
  const [onlyUnassigned, setOnlyUnassigned] = useState(false)

  const jobsForDate = useMemo(() => {
    return jobs.filter((job) => {
      if (job.date !== selectedDate) return false
      if (onlyUnassigned && job.assignedWorkerId) return false
      return true
    })
  }, [jobs, selectedDate, onlyUnassigned])

  const activeWorkers = useMemo(() => workers.filter((w) => w.available).length, [workers])
  const unassignedCount = useMemo(() => jobsForDate.filter((j) => !j.assignedWorkerId).length, [jobsForDate])

  function toggleWorkerAvailability(workerId) {
    if (readOnly) return
    setWorkers((prev) => prev.map((w) => (w.id === workerId ? { ...w, available: !w.available } : w)))
  }

  function updateJob(jobId, field, value) {
    if (readOnly) return
    setJobs((prev) => prev.map((j) => (j.id === jobId ? { ...j, [field]: value } : j)))
  }

  function autoAssign(jobId) {
    if (readOnly) return
    const job = jobs.find((j) => j.id === jobId)
    if (!job) return

    const candidate = workers.find((w) => w.available && w.zone === job.zone && w.skills.includes(job.requiredSkill))
      || workers.find((w) => w.available && w.skills.includes(job.requiredSkill))
      || workers.find((w) => w.available)

    if (!candidate) return

    setJobs((prev) => prev.map((j) => {
      if (j.id !== jobId) return j
      return {
        ...j,
        assignedWorkerId: candidate.id,
        status: j.status === 'pending' ? 'planned' : j.status
      }
    }))
  }

  return (
    <div className="work-schedules">
      <h2>Worker Schedules & Assignments</h2>
      {readOnly && (
        <div style={{ marginBottom: 8, fontSize: 12, color: '#7a5c1a', background: '#fff5da', border: '1px solid #f0d492', borderRadius: 6, padding: '6px 8px' }}>
          Read-only mode: write actions are locked for your account.
        </div>
      )}

      <div style={{ display: 'flex', gap: 12, marginBottom: 12, flexWrap: 'wrap' }}>
        <label>
          Date
          <input type="date" value={selectedDate} onChange={(e) => setSelectedDate(e.target.value)} style={{ marginLeft: 8 }} />
        </label>
        <label>
          <input type="checkbox" checked={onlyUnassigned} onChange={(e) => setOnlyUnassigned(e.target.checked)} />
          {' '}Only unassigned
        </label>
        <div>Active workers: <strong>{activeWorkers}</strong></div>
        <div>Unassigned jobs: <strong>{unassignedCount}</strong></div>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 16 }}>
        <section>
          <h3>Workers</h3>
          <div className="workers-grid">
            {workers.map((worker) => (
              <div
                key={worker.id}
                style={{
                  border: '1px solid #ddd',
                  borderRadius: 6,
                  padding: 12,
                  background: worker.available ? '#f5fff8' : '#f8f8f8'
                }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8 }}>
                  <strong>{worker.name}</strong>
                  <button className="secondary" onClick={() => toggleWorkerAvailability(worker.id)}>
                    {worker.available ? 'Available' : 'Unavailable'}
                  </button>
                </div>
                <div style={{ fontSize: 12, color: '#666' }}>{worker.role} • {worker.zone}</div>
                <div style={{ fontSize: 12, color: '#666', marginTop: 4 }}>{worker.phone}</div>
                <div style={{ fontSize: 12, marginTop: 6 }}>Skills: {worker.skills.join(', ')}</div>
              </div>
            ))}
          </div>
        </section>

        <section>
          <h3>Assignments</h3>
          <div className="tasks-list">
            {jobsForDate.map((job) => {
              const assigned = workers.find((w) => w.id === job.assignedWorkerId)
              return (
                <div
                  key={job.id}
                  style={{
                    border: '1px solid #ddd',
                    borderLeft: job.priority === 'high' ? '4px solid #f44336' : '4px solid #ff9800',
                    borderRadius: 6,
                    padding: 12,
                    background: '#fff'
                  }}
                >
                  <strong>{job.title}</strong>
                  <div style={{ fontSize: 12, color: '#666', marginTop: 4 }}>
                    {job.startTime} • {job.zone} • Skill: {job.requiredSkill}
                  </div>
                  <div style={{ fontSize: 12, marginTop: 4 }}>
                    Assigned: {assigned ? assigned.name : 'Not assigned'}
                  </div>

                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr auto', gap: 8, marginTop: 8 }}>
                    <select
                      value={job.assignedWorkerId || ''}
                      disabled={readOnly}
                      onChange={(e) => updateJob(job.id, 'assignedWorkerId', e.target.value ? Number(e.target.value) : null)}
                    >
                      <option value="">Assign worker...</option>
                      {workers.filter((w) => w.available).map((w) => (
                        <option key={w.id} value={w.id}>{w.name}</option>
                      ))}
                    </select>

                    <select value={job.status} disabled={readOnly} onChange={(e) => updateJob(job.id, 'status', e.target.value)}>
                      <option value="pending">Pending</option>
                      <option value="planned">Planned</option>
                      <option value="in-progress">In progress</option>
                      <option value="done">Done</option>
                    </select>

                    <button className="secondary" disabled={readOnly} onClick={() => autoAssign(job.id)}>
                      Auto assign
                    </button>
                  </div>
                </div>
              )
            })}
            {jobsForDate.length === 0 ? <div>No jobs for selected date.</div> : null}
          </div>
        </section>
      </div>
    </div>
  )
}
